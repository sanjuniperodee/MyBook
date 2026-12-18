import { externalPayId } from "../domain/orderpay";
import { fromTiyn, myBooksPayForm, myBooksStage } from "../domain/mapping";
import { e164 } from "../domain/records";
import { verifySauda, SAUDA_HEADERS } from "../domain/signature";
import { dataNumber, dataString, isEcho, parseWebhook, saudaWins, type SaudaWebhook } from "../domain/webhook";
import { allPages, type SaudaApi, type SaudaContact, type SaudaDeal, type SaudaRecords } from "./api";
import type { AsSauda, BridgeLogger, BridgeSettings, InboundLog, LinkStore, MyBooksRecords, MyBooksWriter, SaudaEntity, SettingsReader } from "./ports";

/** Итог задачи, закрытой в Sauda без текста (лента сделки MyBooks — сотрудникам). */
export const TASK_DONE_IN_SAUDA = "Выполнена в Sauda";

export interface InboundResult {
  status: number;
  body: { ok: boolean; outcome: string };
}

type Outcome = string;

const reply = (status: number, outcome: string): InboundResult => ({ status, body: { ok: status < 300, outcome } });

const RECORDS: Partial<Record<SaudaEntity, SaudaRecords>> = { contact: "contacts", deal: "deals", task: "tasks", payment: "payments", order: "orders" };

/** Заметка MyBooks о деньгах, пришедших из Sauda (без личных данных: только номер операции Sauda). */
const paymentNote = (paymentId: string) => `Из Sauda, платёж ${paymentId.slice(0, 8)}`;

/**
 * Приёмник вебхуков Sauda → MyBooks (POST /api/v1/integrations/sauda/webhook).
 *
 * Порядок: подпись HMAC и окно времени → повтор по id события → эхо (событие от ключа самого моста) → применение.
 * События Sauda «тонкие» (только id), поэтому запись перечитывается по API и применяется её текущее состояние: поздняя
 * доставка старого события ничего не откатывает. Конфликт этапа, суммы и ответственного: побеждает более поздняя правка
 * (updatedAt Sauda против updated_at MyBooks). Деньги не сливаются: платёж, рождённый в MyBooks, из Sauda не принимается.
 */
export class SaudaInbound {
  constructor(
    private readonly api: SaudaApi,
    private readonly links: LinkStore,
    private readonly log: InboundLog,
    private readonly records: Pick<MyBooksRecords, "contact" | "deal" | "task" | "payment" | "paymentByRef" | "newestTask" | "openDeals">,
    private readonly writer: MyBooksWriter,
    private readonly asSauda: AsSauda,
    private readonly settings: SettingsReader,
    private readonly logger: BridgeLogger,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async handle(raw: string, header: (name: string) => string | null): Promise<InboundResult> {
    const s = await this.settings();
    const verdict = verifySauda(s.webhookSecret, header(SAUDA_HEADERS.timestamp), header(SAUDA_HEADERS.signature), raw, this.now().getTime());
    if (verdict !== "ok") {
      this.logger.warn("вебхук Sauda отклонён", { verdict });
      return reply(401, verdict);
    }
    // Мост выключен — подписанное событие принимаем без применения (иначе Sauda копила бы повторы).
    if (!s.enabled) return reply(200, "disabled");
    const w = parseWebhook(raw);
    if (!w) return reply(400, "bad_payload");
    if (!(await this.log.claim(w.id, w.type))) return reply(200, "duplicate");
    if (isEcho(w, s.apiKeyId)) {
      await this.log.finish(w.id, "echo");
      return reply(200, "echo");
    }
    try {
      const outcome = await this.apply(w, s);
      await this.log.finish(w.id, outcome);
      return reply(200, outcome);
    } catch (err) {
      // Отметку снимаем: Sauda повторит доставку, и событие обработается заново.
      await this.log.release(w.id).catch(() => {});
      this.logger.error("вебхук Sauda не применён", err, { eventId: w.id, type: w.type });
      return reply(500, "failed");
    }
  }

  async apply(w: SaudaWebhook, s: BridgeSettings): Promise<Outcome> {
    switch (w.type) {
      case "contact.updated":
        return this.contactUpdated(dataString(w, "contactId"));
      case "deal.created":
      case "deal.updated":
      case "deal.stage_changed":
      case "deal.assigned":
      case "deal.won":
      case "deal.lost":
      case "deal.primary_contact_changed":
        return this.deal(dataString(w, "dealId"), s);
      case "task.created":
      case "task.updated":
      case "task.completed":
      case "task.reassigned":
        return this.task(dataString(w, "taskId"), dataString(w, "dealId"), s);
      case "payment.received":
        return this.paymentReceived(w, s);
      case "payment.voided":
        return this.paymentVoided(dataString(w, "paymentId"));
      case "refund.succeeded":
        return this.refund(w);
      default:
        // Заказы ведёт MyBooks (производство, доставка), заметки Sauda по ключу не читаются — остальное только журналом.
        return "ignored";
    }
  }

  // ─── клиенты ─────────────────────────────────────────────────────────────

  /** Правка контакта: в MyBooks переносится имя связанного клиента (телефон — логин клиента, его меняет только MyBooks). */
  private async contactUpdated(contactId: string | null): Promise<Outcome> {
    if (!contactId) return "bad_payload";
    const link = await this.links.bySauda("contact", contactId);
    if (!link) return "unlinked";
    const [c, mine] = await Promise.all([this.api.getContact(contactId), this.records.contact(link.mybooksId)]);
    if (!c || !mine) return "missing";
    if (!saudaWins(new Date(c.updatedAt), mine.updatedAt)) return "mybooks_newer";
    const name = c.name.trim();
    if (!name || name === mine.name) return "unchanged";
    await this.asSauda(() => this.writer.renameClient(mine.id, name));
    await this.links.save({ ...link, originVersion: c.version });
    return "applied";
  }

  /** Клиент MyBooks контакта Sauda: по паре или ровно один клиент с этим номером (тогда пара записывается). */
  async clientFor(contact: SaudaContact | null): Promise<string | null> {
    if (!contact) return null;
    const link = await this.links.bySauda("contact", contact.id);
    if (link) return link.mybooksId;
    const phone = primaryPhone(contact);
    if (!phone) return null;
    const found = await this.writer.clientsByPhone(phone);
    if (found.length !== 1) return null;
    await this.pair("contact", found[0].id, contact.id, contact.version);
    return found[0].id;
  }

  // ─── сделки ──────────────────────────────────────────────────────────────

  /** Сделка Sauda → MyBooks: новая — зеркало в MyBooks, известная — этап, сумма, ответственный и название по правилу «позже — побеждает». */
  /** Выдача доступа по тегу сделки (ставит фасад: provision сам пользуется входящим потоком — без цикла в конструкторах). */
  provisionByTag: ((d: SaudaDeal) => Promise<Outcome>) | null = null;
  /** Первая оплата в Sauda по сделке без клиента MyBooks — кабинет выдаётся сам (ставит фасад, как provisionByTag). */
  provisionByPayment: ((saudaDealId: string) => Promise<Outcome>) | null = null;

  async deal(dealId: string | null, s: BridgeSettings): Promise<Outcome> {
    if (!dealId) return "bad_payload";
    const d = await this.api.getDeal(dealId);
    if (!d) return "missing";
    if (s.mapping.pipelineId && d.pipelineId !== s.mapping.pipelineId) return "other_pipeline";
    const outcome = await this.syncDeal(d, s);
    // Тег не меняет версию сделки — проверяем его после синхронизации, даже если она отбросила событие как старое.
    const tag = s.mapping.provisionTagId;
    if (tag && this.provisionByTag && d.tagIds?.includes(tag)) return `${outcome}+${await this.provisionByTag(d)}`;
    return outcome;
  }

  private async syncDeal(d: SaudaDeal, s: BridgeSettings): Promise<Outcome> {
    const link = await this.links.bySauda("deal", d.id);
    if (!link) {
      // Заявку из чата MyBooks заводит сам по тому же сообщению и при отправке свяжет с этой — зеркало дало бы дубль.
      if (d.createdByKind === "channel") return (await this.linkOpenDeal(d, s)) ? "linked" : "awaits_mybooks";
      return (await this.mirrorDeal(d, s)) ? "created" : "skipped";
    }
    if (link.originVersion !== null && d.version <= link.originVersion) return "stale";
    const mine = await this.records.deal(link.mybooksId);
    if (!mine) return "missing";
    if (!saudaWins(new Date(d.updatedAt), mine.updatedAt)) return "mybooks_newer";
    const stage = myBooksStage(s.mapping, d.stageId);
    const assignee = s.members.user(d.ownerMemberId);
    const amount = fromTiyn(d.amount);
    let changed = false;
    await this.asSauda(async () => {
      const patch: { title?: string; amount?: number } = {};
      if (d.title && d.title !== mine.title) patch.title = d.title;
      if (amount !== mine.amount) patch.amount = amount;
      if (Object.keys(patch).length) {
        await this.writer.editDeal(mine.id, patch);
        changed = true;
      }
      if (stage && stage !== mine.stageId) {
        await this.writer.moveDeal(mine.id, stage, d.lostReasonId ? "Закрыта в Sauda" : null);
        changed = true;
      }
      // Участник Sauda без пары в MyBooks — ответственного не трогаем (иначе сделка осталась бы без ответственного).
      if (d.ownerMemberId && assignee && assignee !== mine.assigneeId) {
        await this.writer.assignDeal(mine.id, assignee);
        changed = true;
      }
    });
    await this.links.save({ ...link, originVersion: d.version });
    return changed ? "applied" : "unchanged";
  }

  /** Связать сделку Sauda с открытой несвязанной сделкой MyBooks того же человека; нет такой — null. */
  private async linkOpenDeal(d: SaudaDeal, s: BridgeSettings): Promise<string | null> {
    const contactId = primaryContactId(d);
    const contact = contactId ? await this.api.getContact(contactId) : null;
    const same = await this.openDealOf(contact ? primaryPhone(contact) : null, null, s);
    if (same) await this.pair("deal", same, d.id, d.version);
    return same;
  }

  /** Открытая сделка MyBooks этого номера или клиента, ещё не связанная с Sauda (ни у моста, ни внешним id в Sauda). */
  private async openDealOf(phone: string | null, clientId: string | null, s: BridgeSettings): Promise<string | null> {
    if (!phone && !clientId) return null;
    for (const id of await this.records.openDeals(phone, clientId)) {
      if (await this.links.get("deal", id)) continue;
      if (await this.api.findByExternal("deals", s.source, id)) continue;
      return id;
    }
    return null;
  }

  /** Зеркало сделки Sauda в MyBooks (сделка родилась в Sauda). id сделки MyBooks записывается и в Sauda как внешний id. */
  async mirrorDeal(d: SaudaDeal, s: BridgeSettings): Promise<string | null> {
    const contactId = primaryContactId(d);
    const contact = contactId ? await this.api.getContact(contactId) : null;
    const clientId = await this.clientFor(contact);
    // Тот же чат MyBooks уже завёл сделкой сам — связываем её, а не заводим вторую.
    const same = await this.openDealOf(contact ? primaryPhone(contact) : null, clientId, s);
    if (same) {
      await this.pair("deal", same, d.id, d.version);
      return same;
    }
    const plan = stringField(d.custom, s.mapping.dealFields.plan);
    const created = await this.asSauda(() =>
      this.writer.createDeal({
        title: d.title || "Сделка из Sauda",
        stageId: myBooksStage(s.mapping, d.stageId),
        amount: fromTiyn(d.amount),
        clientId,
        contactName: contact?.name ?? "",
        contactPhone: contact ? primaryPhone(contact) : null,
        assigneeId: s.members.user(d.ownerMemberId),
        agreedPlan: plan && this.writer.isPlan(plan) ? plan : null,
      }),
    );
    await this.pair("deal", created.id, d.id, d.version);
    return created.id;
  }

  // ─── задачи ──────────────────────────────────────────────────────────────

  /**
   * Задача Sauda → MyBooks: новая задача сделки — задача MyBooks у зеркала сделки; выполнена в Sauda — выполнена и в
   * MyBooks. Ключом задачу Sauda по id не прочитать (нет GET /tasks/{id}) — ищем её в задачах сделки.
   */
  private async task(taskId: string | null, hintDealId: string | null, s: BridgeSettings): Promise<Outcome> {
    if (!taskId) return "bad_payload";
    const link = await this.links.bySauda("task", taskId);
    let dealId = hintDealId;
    if (!dealId && link) {
      const mine = await this.records.task(link.mybooksId);
      const dealLink = mine?.dealId ? await this.links.get("deal", mine.dealId) : null;
      dealId = dealLink?.saudaId ?? null;
    }
    if (!dealId) return "no_deal";
    const tasks = await allPages((cursor) => this.api.listTasks({ dealId, limit: 100, cursor }), 20);
    const t = tasks.find((x) => x.id === taskId);
    if (!t) return "missing";
    if (link) {
      if (link.originVersion !== null && t.version <= link.originVersion) return "stale";
      const mine = await this.records.task(link.mybooksId);
      if (!mine) return "missing";
      if (t.status !== "open" && !mine.doneAt) {
        await this.asSauda(() => this.writer.completeTask(mine.id, t.result?.trim() || TASK_DONE_IN_SAUDA));
        await this.links.save({ ...link, originVersion: t.version });
        return "applied";
      }
      await this.links.save({ ...link, originVersion: t.version });
      return "unchanged";
    }
    if (t.status !== "open") return "skipped";
    const dealLink = await this.links.bySauda("deal", dealId);
    if (!dealLink) return "unlinked";
    const deal = await this.records.deal(dealLink.mybooksId);
    const title = t.title.slice(0, 200);
    const created = await this.asSauda(async () => {
      await this.writer.createTask({ title, dealId: dealLink.mybooksId, clientId: deal?.clientId ?? null, dueAt: t.dueAt ? new Date(t.dueAt) : null, assigneeId: s.members.user(t.assigneeMemberId) });
      return this.records.newestTask(dealLink.mybooksId, title);
    });
    if (!created) return "not_created";
    await this.pair("task", created.id, t.id, t.version);
    return "created";
  }

  // ─── деньги ──────────────────────────────────────────────────────────────

  /**
   * Платёж Sauda → MyBooks. Оплата заказа счётом Sauda — подтверждение попытки на странице MyBooks (заказ оплачен тем же
   * путём, что Kaspi). Платёж по сделке — платёж MyBooks у зеркала сделки (ключ — id платежа Sauda). Платёж, родившийся
   * в MyBooks (есть пара с origin mybooks), обратно не записывается.
   */
  private async paymentReceived(w: SaudaWebhook, s: BridgeSettings): Promise<Outcome> {
    const paymentId = dataString(w, "paymentId");
    if (!paymentId) return "bad_payload";
    const known = await this.links.bySauda("payment", paymentId);
    if (known) return known.origin === "mybooks" ? "mybooks_born" : "duplicate";
    const amount = fromTiyn(dataNumber(w, "amount") ?? 0);
    if (amount <= 0) return "bad_payload";
    const invoiceId = dataString(w, "invoiceId");
    const orderId = dataString(w, "orderId");
    if (invoiceId) {
      // Счёт выставлен со страницы оплаты MyBooks (заказ, счёт из чата, сертификат, пакет) — покупку подтверждает тот же
      // путь, что ответ Kaspi; деньги в сделку MyBooks отдельно не пишем (счёт из чата запишет их сам, один раз).
      const externalId = externalPayId(invoiceId);
      const result = await this.asSauda(() => this.writer.orderPaid(externalId));
      if (result !== "unknown") {
        const row = await this.records.paymentByRef(externalId);
        if (row) await this.pair("payment", row.id, paymentId, null);
        return "order_paid";
      }
    }
    // Счёт на заказ MyBooks, выставленный не со страницы MyBooks, — оплату заказа отмечает сотрудник, в сделку не пишем.
    if (orderId && (await this.links.bySauda("order", orderId))) return "order_invoice_unknown";
    const dealId = dataString(w, "dealId");
    let dealLink = dealId ? await this.links.bySauda("deal", dealId) : null;
    if (!dealLink && dealId) {
      // Заявка из чата ещё без пары (её не зеркалим заранее) — деньги не теряем: пара сейчас, затем платёж.
      const d = await this.api.getDeal(dealId);
      if (d && (!s.mapping.pipelineId || d.pipelineId === s.mapping.pipelineId)) {
        await this.mirrorDeal(d, s);
        dealLink = await this.links.bySauda("deal", dealId);
      }
    }
    if (!dealId || !dealLink) return "unlinked";
    const deal = await this.records.deal(dealLink.mybooksId);
    if (!deal) return "missing";
    const payForm = myBooksPayForm(s.mapping, dataString(w, "payForm"));
    const created = await this.asSauda(() =>
      this.writer.recordDealPayment({ dealId: deal.id, clientId: deal.clientId, amount, paidAt: w.occurredAt, payForm, note: paymentNote(paymentId), key: `sauda:${paymentId}` }),
    );
    await this.pair("payment", created.id, paymentId, null);
    if (!deal.clientId && this.provisionByPayment) return `recorded+${await this.provisionByPayment(dealId)}`;
    return "recorded";
  }

  /** Платёж отменён в Sauda: платёж, пришедший из Sauda, убирается из денег MyBooks. */
  private async paymentVoided(paymentId: string | null): Promise<Outcome> {
    if (!paymentId) return "bad_payload";
    const link = await this.links.bySauda("payment", paymentId);
    if (!link) return "unlinked";
    if (link.origin === "mybooks") return "mybooks_born";
    await this.asSauda(() => this.writer.removeDealPayment(link.mybooksId));
    return "removed";
  }

  /** Возврат, проведённый в Sauda по платежу сделки, пришедшему из Sauda, — возврат в MyBooks. */
  private async refund(w: SaudaWebhook): Promise<Outcome> {
    const refundId = dataString(w, "refundId");
    const paymentId = dataString(w, "paymentId");
    const amount = fromTiyn(dataNumber(w, "amount") ?? 0);
    if (!refundId || !paymentId || amount <= 0) return "bad_payload";
    const pay = await this.links.bySauda("payment", paymentId);
    if (!pay) return "unlinked";
    if (pay.origin === "mybooks") return "mybooks_born";
    const paid = await this.records.payment(pay.mybooksId);
    if (!paid?.dealId) return "not_deal_payment";
    const deal = await this.records.deal(paid.dealId);
    if (!deal) return "missing";
    await this.asSauda(() => this.writer.recordDealRefund({ dealId: deal.id, clientId: deal.clientId, amount, paidAt: w.occurredAt, note: `Возврат из Sauda ${refundId.slice(0, 8)}`, key: `sauda:refund:${refundId}` }));
    return "refunded";
  }

  // ─── общее ───────────────────────────────────────────────────────────────

  /** Пара записей (origin sauda) и внешний id MyBooks в Sauda — по соглашению README (source mybooks, id MyBooks строкой). */
  private async pair(entity: SaudaEntity, mybooksId: string, saudaId: string, version: number | null) {
    await this.links.save({ entity, mybooksId, saudaId, origin: "sauda", originVersion: version });
    const records = RECORDS[entity];
    if (!records) return;
    const s = await this.settings();
    await this.api.linkExternal(records, saudaId, s.source, mybooksId, `mybooks:link:${entity}:${mybooksId}`).catch((err) => this.logger.warn("внешний id в Sauda не записан", { entity, saudaId, error: String(err) }));
  }
}

export function primaryContactId(d: SaudaDeal): string | null {
  const list = d.contacts ?? [];
  const primary = list.find((c) => c.isPrimary) ?? list[0];
  return primary?.contactId ?? primary?.id ?? null;
}

export function primaryPhone(c: SaudaContact): string | null {
  const p = c.phones.find((x) => x.isPrimary) ?? c.phones[0];
  return p && !p.masked ? e164(p.value) : null;
}

export function stringField(custom: Record<string, unknown> | undefined, key: string | undefined): string | null {
  if (!custom || !key) return null;
  const v = custom[key];
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

export function numberField(custom: Record<string, unknown> | undefined, key: string | undefined): number | null {
  if (!custom || !key) return null;
  const v = custom[key];
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}
