import { createHash } from "node:crypto";
import { isExternalPayRef } from "../domain/orderpay";
import { contactBody, dealCreateBody, dealPatch, e164, orderCustom, orderItems, paymentBody, sameItems, taskBody, type DealSnapshot, type OrderSnapshot } from "../domain/records";
import { saudaOrderStatusCode, saudaStage, toTiyn } from "../domain/mapping";
import { isVersionConflict, SaudaApiError, type SaudaApi, type SaudaOrderStatus, type SaudaRecords } from "./api";
import type { BridgeLogger, BridgeSettings, LinkStore, MyBooksRecords, OutboundItem, SaudaEntity, SettingsReader } from "./ports";

const VERSION_TRIES = 3;
const STATUS_CACHE_MS = 5 * 60_000;
/** Столько помним товар, который Sauda не приняла в заказ (выключен или удалён в каталоге), — потом пробуем снова. */
const REJECTED_PRODUCT_MS = 60 * 60_000;
/** Паузы перед повтором платежа, пока Sauda считает контрольную сумму только что загруженного чека. */
export const RECEIPT_DIGEST_WAITS_MS = [1_000, 2_000, 4_000];

type OrderLine = ReturnType<typeof orderItems>[number];

const RECORDS: Partial<Record<SaudaEntity, SaudaRecords>> = { contact: "contacts", deal: "deals", task: "tasks", order: "orders", payment: "payments" };

/** Контекст одной отправки: настройки, ключи идемпотентности от события outbox, время правки в MyBooks. */
interface Ctx {
  s: BridgeSettings;
  /** Idempotency-Key шага: событие outbox + шаг (повтор отправки — те же ключи, Sauda не создаст дубль). */
  idem: (step: string) => string;
  /** Когда запись изменилась в MyBooks (событие outbox): правило «побеждает более поздняя правка». */
  changedAt: Date;
}

export type PushResult = "sent" | "unchanged" | "skipped";

/**
 * MyBooks → Sauda: отправить состояние одной записи. Пара ищется в кэше (sauda_links), затем по внешнему id
 * (`GET /{records}/by-external/{source}/{id}`), иначе запись создаётся и привязывается (`PUT …/external-refs/{source}`).
 * Правка — с If-Match (версия Sauda), на 409 — перечитать и повторить. Поле, которое в Sauda правили позже, чем в
 * MyBooks, не перезаписывается (побеждает более поздняя правка). Деньги не сливаются: платёж, родившийся в Sauda,
 * обратно не отправляется.
 */
export class SaudaPusher {
  #statuses: { at: number; list: SaudaOrderStatus[] } | null = null;
  /** Товары Sauda, отвергнутые в заказе (product.not_found): id → когда. Такие строки уходят без товара. */
  readonly #rejectedProducts = new Map<string, number>();

  constructor(
    private readonly api: SaudaApi,
    private readonly links: LinkStore,
    private readonly records: MyBooksRecords,
    private readonly settings: SettingsReader,
    private readonly logger: BridgeLogger,
    private readonly now: () => Date = () => new Date(),
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  async push(item: OutboundItem): Promise<PushResult> {
    const s = await this.settings();
    if (!s.enabled) return "skipped";
    const ctx: Ctx = { s, idem: (step) => `mybooks:${item.eventId}:${step}`, changedAt: item.changedAt };
    switch (item.entity) {
      case "contact":
        return (await this.contact(item.mybooksId, ctx)) ? "sent" : "skipped";
      case "deal":
        return (await this.deal(item.mybooksId, ctx)) ? "sent" : "skipped";
      case "note":
        return this.note(item.mybooksId, ctx);
      case "task":
        return this.task(item.mybooksId, ctx);
      case "payment":
        return item.op === "delete" ? this.voidDeleted(item.mybooksId, ctx) : this.payment(item.mybooksId, ctx);
      case "order":
        return (await this.order(item.mybooksId, ctx)) ? "sent" : "skipped";
    }
  }

  /** Заказ в Sauda для сценария 2 (оплата из кабинета): id заказа Sauda, при необходимости — создать. */
  async ensureOrder(orderId: string, eventKey: string): Promise<string | null> {
    const s = await this.settings();
    return this.order(orderId, { s, idem: (step) => `mybooks:${eventKey}:${step}`, changedAt: this.now() });
  }

  /** Сделка в Sauda по id сделки MyBooks (создать, если нет). */
  async ensureDeal(dealId: string, eventKey: string): Promise<string | null> {
    const s = await this.settings();
    return this.deal(dealId, { s, idem: (step) => `mybooks:${eventKey}:${step}`, changedAt: this.now() });
  }

  /**
   * Продажа без заказа MyBooks (сертификат, пакет): счёт Sauda выставляется только на сделку или заказ, поэтому на
   * покупателя заводится заказ Sauda с одной позицией (название и цена, без каталога) в статусе «ждёт оплаты». Пара —
   * внешним id `ref` в Sauda; повтор находит тот же заказ. Покупателя без аккаунта ищем по номеру, иначе заводим.
   */
  async ensureSale(sale: { ref: string; title: string; amount: number; buyer: { userId: string | null; phone: string | null; name: string } }): Promise<string | null> {
    const s = await this.settings();
    const ctx: Ctx = { s, idem: (step) => `mybooks:sale:${sale.ref}:${step}`, changedAt: this.now() };
    const found = await this.api.findByExternal("orders", s.source, sale.ref);
    if (found) return found;
    // Покупатель-клиент — его контакт; иначе (сотрудник, сертификат без входа) — по номеру покупки или аккаунта.
    const account = sale.buyer.userId && !sale.buyer.phone ? await this.records.account(sale.buyer.userId) : null;
    const contactId =
      (sale.buyer.userId ? await this.contact(sale.buyer.userId, ctx) : null) ??
      (await this.phoneContact(sale.buyer.phone ?? account?.phone ?? null, sale.buyer.name || account?.name || "", ctx, "contact.create"));
    if (!contactId) return null;
    const created = await this.api.createOrder(
      {
        contactId,
        items: [{ name: sale.title, price: toTiyn(sale.amount), quantity: 1 }],
        statusId: await this.statusId(saudaOrderStatusCode(s.mapping, "pending_payment")),
        comment: sale.title,
        source: "api",
      },
      ctx.idem("order.create"),
    );
    await this.api.linkExternal("orders", created.id, s.source, sale.ref, ctx.idem("order.link"));
    return created.id;
  }

  /**
   * Счёт на заказ Sauda оплачен: заказ из статуса «ждёт оплаты» — в «оплачен» (коды из сопоставления). Заказы MyBooks
   * потом приводит к своему статусу обычная отправка; продажам без заказа MyBooks статус ставится только здесь.
   */
  async markOrderPaid(saudaOrderId: string): Promise<void> {
    const s = await this.settings();
    const cur = await this.api.getOrder(saudaOrderId);
    if (!cur) return;
    const [pending, paid] = await Promise.all([this.statusId(saudaOrderStatusCode(s.mapping, "pending_payment")), this.statusId(saudaOrderStatusCode(s.mapping, "paid"))]);
    if (cur.statusId === pending && pending !== paid) await this.api.setOrderStatus(saudaOrderId, paid, `mybooks:order:${saudaOrderId}:paid`);
  }

  // ─── пары ────────────────────────────────────────────────────────────────

  /** Уже связанная запись: кэш, затем внешний id в Sauda (её могла связать выгрузка или прошлый проход). */
  private async linked(entity: SaudaEntity, mybooksId: string, ctx: Ctx): Promise<string | null> {
    const cached = await this.links.get(entity, mybooksId);
    if (cached) return cached.saudaId;
    const records = RECORDS[entity];
    if (!records) return null;
    const found = await this.api.findByExternal(records, ctx.s.source, mybooksId);
    if (found) await this.links.save({ entity, mybooksId, saudaId: found, origin: "mybooks", originVersion: null });
    return found;
  }

  private async link(entity: SaudaEntity, mybooksId: string, saudaId: string, ctx: Ctx, version: number | null) {
    const records = RECORDS[entity];
    if (records) await this.api.linkExternal(records, saudaId, ctx.s.source, mybooksId, ctx.idem(`${entity}.link`));
    await this.links.save({ entity, mybooksId, saudaId, origin: "mybooks", originVersion: version });
  }

  /** Прочитать → изменить → при 409 common.version_conflict перечитать и повторить (до трёх раз). */
  private async withVersion<T extends { version: number }>(read: () => Promise<T | null>, write: (cur: T) => Promise<unknown> | null): Promise<boolean> {
    for (let i = 0; ; i++) {
      const cur = await read();
      if (!cur) throw new SaudaApiError(404, "bridge.linked_missing", "связанная запись Sauda не найдена");
      const op = write(cur);
      if (!op) return false;
      try {
        await op;
        return true;
      } catch (e) {
        if (isVersionConflict(e) && i < VERSION_TRIES - 1) continue;
        throw e;
      }
    }
  }

  /** Правка MyBooks позже правки Sauda — MyBooks побеждает (равенство — тоже). */
  private mybooksNewer(ctx: Ctx, saudaUpdatedAt: string) {
    return ctx.changedAt.getTime() >= new Date(saudaUpdatedAt).getTime();
  }

  // ─── контакты ────────────────────────────────────────────────────────────

  private async contact(userId: string, ctx: Ctx): Promise<string | null> {
    const c = await this.records.contact(userId);
    if (!c) return null;
    const body = contactBody(c, ctx.s.members);
    let saudaId = await this.linked("contact", userId, ctx);
    if (!saudaId) {
      // Аккаунт удалён — новые личные данные в Sauda не заводим.
      if (c.deleted) return null;
      saudaId = await this.contactByPhone(body.phones[0]?.phone ?? null);
      if (saudaId) {
        try {
          await this.link("contact", userId, saudaId, ctx, null);
          return saudaId;
        } catch (e) {
          // Найденный по номеру контакт уже связан с другим клиентом MyBooks (тот же человек под вторым логином).
          // Второй контакт с этим номером Sauda не заведёт (contact.phone_taken) — сделки этого клиента идут на найденный,
          // без пары: правки второго логина не переписывают имя и номера первого.
          if (!(SaudaApiError.is(e) && e.code === "external_ref.conflict")) throw e;
          return saudaId;
        }
      }
      const created = await this.api.createContact(body, ctx.idem("contact.create"));
      await this.link("contact", userId, created.id, ctx, created.version);
      return created.id;
    }
    if (c.deleted) return saudaId;
    const id = saudaId;
    await this.withVersion(
      () => this.api.getContact(id),
      (cur) => {
        if (!this.mybooksNewer(ctx, cur.updatedAt)) return null;
        const patch: Record<string, unknown> = {};
        if (body.name !== cur.name) patch.name = body.name;
        const curPhones = cur.phones.map((p) => e164(p.value)).sort().join(",");
        if (body.phones.length && body.phones.map((p) => p.phone).sort().join(",") !== curPhones) patch.phones = body.phones;
        if (body.emails.join(",") !== [...cur.emails].join(",") && body.emails.length) patch.emails = body.emails;
        if (body.language && body.language !== cur.language) patch.language = body.language;
        if (body.ownerMemberId && body.ownerMemberId !== cur.ownerMemberId) patch.ownerMemberId = body.ownerMemberId;
        return Object.keys(patch).length ? this.api.updateContact(cur.id, cur.version, patch, ctx.idem(`contact.patch.${cur.version}`)) : null;
      },
    );
    return id;
  }

  /** Контакт Sauda с этим номером (пришёл сам из WhatsApp или заведён сотрудником). */
  private async contactByPhone(phone: string | null): Promise<string | null> {
    if (!phone) return null;
    const found = await this.api.searchContacts(phone);
    return found.find((x) => x.phones.some((p) => !p.masked && e164(p.value) === phone))?.id ?? null;
  }

  /** Контакт сделки без клиента MyBooks: по номеру, иначе новый — без внешнего id (у него нет записи в MyBooks). */
  private async dealContact(d: DealSnapshot, ctx: Ctx): Promise<string> {
    if (d.clientId) {
      const id = await this.contact(d.clientId, ctx);
      if (id) return id;
    }
    return (await this.phoneContact(d.contactPhone, d.contactName || `Сделка Д${d.number}`, ctx, "deal.contact.create", true))!;
  }

  /**
   * Контакт по номеру без пары с MyBooks: найденный, иначе новый. Так заводится покупатель, которого нет среди клиентов
   * MyBooks: аккаунт сотрудника (тестовый заказ), сертификат без входа. Без номера — null (или безымянный, если always).
   */
  private async phoneContact(rawPhone: string | null, name: string, ctx: Ctx, step: string, always = false): Promise<string | null> {
    const phone = e164(rawPhone);
    const found = await this.contactByPhone(phone);
    if (found) return found;
    if (!phone && !always) return null;
    const created = await this.api.createContact({ name: name.trim() || phone || "Покупатель", phones: phone ? [{ phone, kind: "mobile", isPrimary: true }] : [] }, ctx.idem(step));
    return created.id;
  }

  // ─── сделки ──────────────────────────────────────────────────────────────

  /**
   * Открытая сделка контакта в Sauda, ещё не связанная с MyBooks, — та же заявка, заведённая Sauda по тому же чату
   * (оба приёмника видят одно сообщение). Связываем её вместо второй сделки. Занятая другим id MyBooks — пропускаем.
   */
  private async openDealOf(contactId: string, dealId: string, ctx: Ctx): Promise<string | null> {
    const { items } = await this.api.listDeals({ contactId, status: "open", pipelineId: ctx.s.mapping.pipelineId || undefined, limit: 10 });
    for (const x of items) {
      if (x.closedAt || (await this.links.bySauda("deal", x.id))) continue;
      try {
        await this.link("deal", dealId, x.id, ctx, null);
        return x.id;
      } catch (e) {
        if (!(SaudaApiError.is(e) && e.code === "external_ref.conflict")) throw e;
      }
    }
    return null;
  }

  private async deal(dealId: string, ctx: Ctx): Promise<string | null> {
    const d = await this.records.deal(dealId);
    if (!d) return null;
    const m = ctx.s.mapping;
    let saudaId = await this.linked("deal", dealId, ctx);
    if (!saudaId) {
      const contactId = await this.dealContact(d, ctx);
      saudaId = await this.openDealOf(contactId, dealId, ctx);
      if (!saudaId) {
        const created = await this.api.createDeal(dealCreateBody(d, m, ctx.s.members, contactId), ctx.idem("deal.create"));
        await this.link("deal", dealId, created.id, ctx, created.version);
        saudaId = created.id;
      }
    }
    const id = saudaId;
    const first = await this.api.getDeal(id);
    if (!first) throw new SaudaApiError(404, "bridge.linked_missing", "связанная сделка Sauda не найдена");
    // Кто правил позже — решаем один раз, по состоянию до наших правок (они сами сдвигают updatedAt в Sauda).
    if (!this.mybooksNewer(ctx, first.updatedAt)) return id;
    await this.withVersion(
      () => this.api.getDeal(id),
      (cur) => {
        const patch = dealPatch(d, m, cur);
        return Object.keys(patch).length ? this.patchDeal(id, cur.version, patch, ctx) : null;
      },
    );
    const stage = saudaStage(m, d.stageId);
    if (stage && stage !== first.stageId) {
      await this.withVersion(
        () => this.api.getDeal(id),
        (cur) =>
          cur.stageId === stage
            ? null
            : this.api.moveDeal(
                id,
                { stageId: stage, version: cur.version, ...(d.lostReason && m.lostReasonId ? { lostReasonId: m.lostReasonId, lostComment: d.lostReason.slice(0, 500) } : {}) },
                ctx.idem(`deal.move.${stage}.${cur.version}`),
              ),
      );
    }
    const owner = ctx.s.members.member(d.assigneeId);
    // Ответственный без пары в Sauda (сотрудник не сопоставлен) — не трогаем; снятый ответственный — снимаем.
    if ((owner || !d.assigneeId) && owner !== first.ownerMemberId) await this.api.assignDeal(id, owner, ctx.idem(`deal.assign.${owner ?? "none"}`));
    return id;
  }

  /**
   * Правка сделки. У сделки с активным заказом Sauda сама считает сумму по заказам (422 deal.amount_locked_by_order) —
   * тогда та же правка без суммы: сумму в Sauda ведёт заказ, а он приходит из MyBooks отдельной записью.
   */
  private async patchDeal(id: string, version: number, patch: ReturnType<typeof dealPatch>, ctx: Ctx): Promise<unknown> {
    try {
      return await this.api.updateDeal(id, version, patch, ctx.idem(`deal.patch.${version}`));
    } catch (e) {
      if (!(SaudaApiError.is(e) && e.code === "deal.amount_locked_by_order") || patch.amount === undefined) throw e;
      const rest = { ...patch };
      delete rest.amount;
      return Object.keys(rest).length ? this.api.updateDeal(id, version, rest, ctx.idem(`deal.patch.${version}.noamount`)) : null;
    }
  }

  // ─── заметки и задачи ────────────────────────────────────────────────────

  private async note(noteId: string, ctx: Ctx): Promise<PushResult> {
    if (await this.links.get("note", noteId)) return "unchanged";
    const n = await this.records.note(noteId);
    if (!n || !n.text.trim()) return "skipped";
    const text = n.text.slice(0, 10_000);
    let saudaId: string | null = null;
    if (n.dealId) {
      const deal = await this.deal(n.dealId, ctx);
      if (deal) saudaId = (await this.api.addDealNote(deal, text, ctx.idem("note.create"))).id;
    } else if (n.clientId) {
      const contact = await this.contact(n.clientId, ctx);
      if (contact) saudaId = (await this.api.addContactNote(contact, text, ctx.idem("note.create"))).id;
    }
    if (!saudaId) return "skipped";
    await this.links.save({ entity: "note", mybooksId: noteId, saudaId, origin: "mybooks", originVersion: null });
    return "sent";
  }

  private async task(taskId: string, ctx: Ctx): Promise<PushResult> {
    const t = await this.records.task(taskId);
    if (!t) return "skipped";
    const dealId = t.dealId ? await this.deal(t.dealId, ctx) : null;
    const contactId = !dealId && t.clientId ? await this.contact(t.clientId, ctx) : null;
    if (!dealId && !contactId) return "skipped";
    const orderId = t.orderId ? await this.linked("order", t.orderId, ctx) : null;
    const body = taskBody(t, { dealId, contactId, orderId }, ctx.s.members, this.now());
    const existing = await this.linked("task", taskId, ctx);
    if (!existing) {
      if (t.archived) return "skipped";
      const created = await this.api.createTask(body, ctx.idem("task.create"));
      await this.link("task", taskId, created.id, ctx, created.version);
      if (t.doneAt) await this.api.completeTask(created.id, t.result, ctx.idem("task.complete"));
      return "sent";
    }
    // Карточки задачи по ключу API Sauda не отдаёт — версия из списка задач сделки или контакта.
    // Нет в списке — задача уже закрыта или удалена в Sauda: открытой её не делаем.
    const read = async () => (await this.api.listTasks({ ...(dealId ? { dealId } : { contactId: contactId! }), limit: 200 })).items.find((x) => x.id === existing) ?? null;
    if (!(await read())) return "unchanged";
    await this.withVersion(read, (cur) => {
      if (!this.mybooksNewer(ctx, cur.updatedAt) || cur.status !== "open") return null;
      const patch: Record<string, unknown> = {};
      if (body.title !== cur.title) patch.title = body.title;
      // Срок, ушедший в прошлое, Sauda не примет — правим только срок в будущем (taskBody сдвигает только просроченную открытую).
      if (body.dueAt && body.dueAt !== (cur.dueAt ? new Date(cur.dueAt).toISOString() : null) && (t.dueAt?.getTime() ?? 0) >= this.now().getTime()) patch.dueAt = body.dueAt;
      if (body.assigneeMemberId && body.assigneeMemberId !== cur.assigneeMemberId) patch.assigneeMemberId = body.assigneeMemberId;
      return Object.keys(patch).length ? this.api.updateTask(existing, cur.version, patch, ctx.idem(`task.patch.${cur.version}`)) : null;
    });
    if (t.doneAt) {
      const cur = await read();
      if (cur?.status === "open") await this.api.completeTask(existing, t.result, ctx.idem("task.complete"));
    }
    return "sent";
  }

  // ─── платежи ─────────────────────────────────────────────────────────────

  private async payment(paymentId: string, ctx: Ctx): Promise<PushResult> {
    const link = await this.links.get("payment", paymentId);
    // У платежа одно место рождения: пришедший из Sauda обратно не отправляется.
    if (link?.origin === "sauda") return "unchanged";
    const p = await this.records.payment(paymentId);
    if (!p) return "skipped";
    // Оплата заказа счётом Sauda (страница MyBooks, попытка ext:…): деньги родились в Sauda, пару пишет приёмник вебхука.
    if (isExternalPayRef(p.externalRef)) return "skipped";
    if (link) {
      if (p.voided) {
        await this.api.voidPayment(link.saudaId, "Платёж отменён в MyBooks", ctx.idem("payment.void"));
        return "sent";
      }
      return "unchanged";
    }
    if (p.voided) return "skipped";
    const target = p.orderId ? await this.order(p.orderId, ctx).then((id) => (id ? { type: "order" as const, id } : null)) : p.dealId ? await this.deal(p.dealId, ctx).then((id) => (id ? { type: "deal" as const, id } : null)) : null;
    if (p.kind === "refund") return this.refund(p.id, p.amount, target, ctx);
    const existing = await this.api.findByExternal("payments", ctx.s.source, paymentId);
    if (existing) {
      await this.links.save({ entity: "payment", mybooksId: paymentId, saudaId: existing, origin: "mybooks", originVersion: null });
      return "unchanged";
    }
    let receiptFileId: string | null = null;
    const receipt = target ? await this.records.receipt(p) : null;
    if (receipt && target) receiptFileId = await this.api.uploadFile({ name: receipt.fileName, mime: receipt.mime, ownerType: target.type, ownerId: target.id }, receipt.data, ctx.idem("payment.receipt"));
    const created = await this.createPayment(paymentBody(p, ctx.s.mapping, target, receiptFileId), receiptFileId, ctx);
    await this.link("payment", paymentId, created.id, ctx, created.version);
    return "sent";
  }

  /**
   * Контрольную сумму загруженного чека Sauda считает фоном после complete; до неё платёж с чеком — 409 file.not_ready.
   * Ждём и повторяем. Ключ — с id чека и номером попытки: отказ 4xx Sauda хранит под ключом (повтор под ним — тот же отказ,
   * с другим телом — 422 key_reused). Дубля нет: отказ платёж не создал, а созданный раньше находится по внешнему id.
   */
  private async createPayment(body: object, fileId: string | null, ctx: Ctx) {
    if (!fileId) return this.api.createManualPayment(body, ctx.idem("payment.create"));
    for (let i = 0; ; i++) {
      try {
        return await this.api.createManualPayment(body, ctx.idem(`payment.create.${fileId}${i ? `.${i}` : ""}`));
      } catch (e) {
        if (!(SaudaApiError.is(e) && e.code === "file.not_ready") || i >= RECEIPT_DIGEST_WAITS_MS.length) throw e;
        await this.sleep(RECEIPT_DIGEST_WAITS_MS[i]!);
      }
    }
  }

  /** Возврат MyBooks → запись возврата в Sauda к платежу той же сделки или заказа, у которого хватает невозвращённого. */
  private async refund(refundId: string, amount: number, target: { type: "deal" | "order"; id: string } | null, ctx: Ctx): Promise<PushResult> {
    if (!target) return "skipped";
    const payments = (await this.api.listPayments({ [target.type === "deal" ? "dealId" : "orderId"]: target.id, limit: 200 })).items;
    const tiyn = toTiyn(amount);
    const source = payments.find((x) => x.status !== "voided" && x.amount - x.refundedAmount >= tiyn);
    if (!source) throw new SaudaApiError(422, "bridge.refund_unmatched", `возврат ${amount} ₸: в Sauda нет платежа этой ${target.type === "deal" ? "сделки" : "заказа"} с такой невозвращённой суммой`);
    const rec = await this.api.createRefundRecord({ paymentId: source.id, amount: tiyn, reasonCode: "refund_external", reason: "Возврат оформлен в MyBooks" }, ctx.idem("payment.refund"));
    await this.links.save({ entity: "payment", mybooksId: refundId, saudaId: rec.id, origin: "mybooks", originVersion: null });
    return "sent";
  }

  /** Платёж удалён в MyBooks — сторно в Sauda (если он туда уходил и родился в MyBooks). */
  private async voidDeleted(paymentId: string, ctx: Ctx): Promise<PushResult> {
    const link = await this.links.get("payment", paymentId);
    if (!link || link.origin === "sauda") return "skipped";
    await this.api.voidPayment(link.saudaId, "Платёж удалён в MyBooks", ctx.idem("payment.void"));
    return "sent";
  }

  // ─── заказы ──────────────────────────────────────────────────────────────

  private async statusId(code: string): Promise<string> {
    const now = Date.now();
    if (!this.#statuses || now - this.#statuses.at > STATUS_CACHE_MS) this.#statuses = { at: now, list: await this.api.listOrderStatuses() };
    const st = this.#statuses.list.find((x) => x.code === code && !x.archivedAt);
    if (!st) throw new SaudaApiError(422, "bridge.order_status_missing", `в организации Sauda нет статуса заказа с кодом «${code}» — заведите его (README моста)`);
    return st.id;
  }

  /** Позиции заказа; товар, который Sauda недавно не приняла, — строкой без товара (название и цена те же). */
  private orderLines(o: OrderSnapshot, m: BridgeSettings["mapping"]): OrderLine[] {
    const now = Date.now();
    for (const [id, at] of this.#rejectedProducts) if (now - at > REJECTED_PRODUCT_MS) this.#rejectedProducts.delete(id);
    return orderItems(o, m).map((i) => (i.productId && this.#rejectedProducts.has(i.productId) ? { ...i, productId: null } : i));
  }

  /**
   * Запись заказа с позициями. Товар из сопоставления выключен или удалён в каталоге Sauda (product.not_found) — те же
   * позиции без товара: заказ и его сумма важнее ссылки на карточку товара. Отвергнутый товар запоминается (orderLines).
   */
  private async withLines<T>(items: OrderLine[], send: (items: OrderLine[], free: boolean) => Promise<T>): Promise<T> {
    try {
      return await send(items, false);
    } catch (e) {
      const ids = items.map((i) => i.productId).filter((x): x is string => !!x);
      if (!(SaudaApiError.is(e) && e.code === "product.not_found") || !ids.length) throw e;
      for (const id of ids) this.#rejectedProducts.set(id, Date.now());
      this.logger.warn("товар из сопоставления не принят Sauda — позиции заказа без товара", { productIds: ids });
      return send(items.map((i) => ({ ...i, productId: null })), true);
    }
  }

  private async order(orderId: string, ctx: Ctx): Promise<string | null> {
    const o = await this.records.order(orderId);
    if (!o) return null;
    const m = ctx.s.mapping;
    const items = this.orderLines(o, m);
    const code = saudaOrderStatusCode(m, o.status);
    let saudaId = await this.linked("order", orderId, ctx);
    if (!saudaId) {
      // Заказ не клиента (аккаунт сотрудника — тестовый заказ) — контакт по номеру заказа: без него заказ не оплатить.
      const contactId = (await this.contact(o.userId, ctx)) ?? (await this.phoneContact(o.contactPhone, o.contactName, ctx, "order.contact.create"));
      if (!contactId) return null;
      const dealId = o.dealId ? await this.deal(o.dealId, ctx) : null;
      const statusId = o.status !== "cancelled" ? await this.statusId(code) : null;
      const created = await this.withLines(items, (lines, free) =>
        this.api.createOrder(
          {
            contactId,
            dealId,
            items: lines,
            ...(statusId ? { statusId } : {}),
            ownerMemberId: ctx.s.members.member(o.assigneeId),
            comment: `Заказ MyBooks №${o.number}`,
            source: "api",
            ...(m.orderCustomFields ? { customFields: orderCustom(o, m) } : {}),
          },
          ctx.idem(free ? "order.create.free" : "order.create"),
        ),
      );
      await this.link("order", orderId, created.id, ctx, created.version);
      saudaId = created.id;
    }
    const id = saudaId;
    await this.syncOrder(id, o, ctx);
    return id;
  }

  private async syncOrder(id: string, o: OrderSnapshot, ctx: Ctx) {
    const m = ctx.s.mapping;
    const items = this.orderLines(o, m);
    await this.withVersion(
      () => this.api.getOrder(id),
      (cur) => {
        const patch: Record<string, unknown> = {};
        // Оплаченный заказ Sauda не даёт менять позиции (422 order.paid_cannot_edit_items): состав после оплаты — в MyBooks.
        const lines = !sameItems(items, cur.items) && (!cur.paymentState || cur.paymentState === "none");
        if (m.orderCustomFields) {
          const custom = orderCustom(o, m);
          if (Object.entries(custom).some(([k, v]) => cur.custom?.[k] !== v)) patch.customFields = custom;
        }
        if (!lines) return Object.keys(patch).length ? this.api.updateOrder(id, cur.version, patch, ctx.idem(`order.patch.${cur.version}`)) : null;
        return this.withLines(items, (its, free) => this.api.updateOrder(id, cur.version, { ...patch, items: its }, ctx.idem(`order.patch.${cur.version}${free ? ".free" : ""}`)));
      },
    );
    const cur = await this.api.getOrder(id);
    if (!cur) return;
    if (o.status === "cancelled") {
      if (cur.statusKind !== "cancelled") await this.api.cancelOrder(id, m.cancelReason, ctx.idem("order.cancel"));
    } else {
      const statusId = await this.statusId(saudaOrderStatusCode(m, o.status));
      if (cur.statusId !== statusId) await this.api.setOrderStatus(id, statusId, ctx.idem(`order.status.${o.status}`));
    }
    if ((o.trackingNumber ?? null) !== (cur.trackingNumber ?? null) && o.trackingNumber) await this.api.setOrderTracking(id, o.trackingNumber, ctx.idem(`order.tracking.${asciiKey(o.trackingNumber)}`));
  }
}

/**
 * Часть ключа идемпотентности из текста пользователя (трек-номер может быть «самовывоз», «курьер Алматы»): заголовок HTTP
 * — только ASCII, иначе fetch падает ещё до запроса (ByteString). Латиница и цифры остаются как есть, прочее — хэш.
 */
export function asciiKey(value: string): string {
  return /^[A-Za-z0-9._-]{1,64}$/.test(value) ? value : `h${createHash("sha256").update(value).digest("hex").slice(0, 24)}`;
}
