import type { Clock, Logger, UnitOfWork } from "@/shared/application";
import type { CustomFieldValues } from "@/shared/domain/customFields";
import { BOOK_STALLED_DAYS, type StageMilestone } from "@/shared/domain/stageMilestones";
import { PAY_FORM_KEY } from "@/shared/domain/expenses";
import { bookKind, progressOf } from "@/lib/content/kinds";
import { checkDealPrice, repricedForPlan, Deal, Funnel, orderMilestones, SalesError, type AiMove, type AssigneeChangeReason, type DealPrice, type DealRepository, type FunnelRepository, type NoteKind, type RejectionKind } from "../domain";
import type { DealSource } from "@/shared/domain/dealSources";
import { heldMoney, noAgreedPlans, noDealInvoices, type AgreedPlans, type BookProgress, type ClientDirectory, type DealInvoicesPort, type DealMoney, type OrderOrigin, type PaidFunnelPort, type SalesSettings, type StaffRouter, noPaidFunnel } from "./ports";

/** Почему сделку нельзя удалить: по ней приняты деньги или есть счёт из чата, по которому клиент заплатил или ещё может заплатить. */
type DeleteBlocker = { code: "dealHasPayments" } | { code: "dealHasInvoice"; label: string; reason: "open" | "paid" | "kaspi" };

const blockerError = (b: DeleteBlocker) => {
  if (b.code === "dealHasPayments") return new SalesError("dealHasPayments", "По сделке приняты деньги — её нельзя удалить. Переведите её в «Проиграна» или слейте с другой сделкой: платежи и чеки перейдут туда.");
  const text = {
    open: `У сделки есть счёт ${b.label} — отмените его или объедините сделки`,
    paid: `У сделки есть оплаченный счёт ${b.label} — её нельзя удалить. Переведите её в «Проиграна» или объедините сделки: счёт перейдёт туда.`,
    kaspi: `По счёту ${b.label} ещё может прийти оплата Kaspi — удалить сделку можно после сверки. Переведите её в «Проиграна» или объедините сделки.`,
  }[b.reason];
  return new SalesError("dealHasInvoice", text);
};

/** То же коротко — для ленты заявки, которую не удалили, а закрыли «отказом». */
const blockerNote = (b: DeleteBlocker) =>
  b.code === "dealHasPayments" ? "по ней приняты деньги" : { open: `счёт ${b.label} ждёт оплаты (отменяется)`, paid: `оплачен счёт ${b.label}`, kaspi: `по счёту ${b.label} ещё может прийти оплата Kaspi` }[b.reason];

export interface NewDeal {
  title: string;
  source: DealSource;
  clientId?: string | null;
  contactName?: string;
  contactPhone?: string | null;
  contactEmail?: string | null;
  amount?: number;
  assigneeId?: string | null;
  createdById?: string | null;
  orderId?: string | null;
  stageId?: string;
  /** Заявка с нового контакта: попадёт в «Неразобранное» (если оно включено в настройках). */
  unsorted?: boolean;
  pipelineId?: string;
  customFields?: CustomFieldValues;
  /** Откуда пришёл (UTM-метки, реферер, код ссылки). Для клиента с сайта берётся из его профиля, если не передано. */
  utm?: object | null;
  /**
   * Сделку заводит сотрудник с формы: сумма сделки «вручную» — цена продажи, она проверяется лимитом скидки (null — без
   * лимита). Не передан — внутренний вызов, цену уже проверили (копии пакета, онбординг, счёт из чата).
   */
  maxDiscountPercent?: number | null;
  /**
   * Тариф договорённости из формы «Новая сделка»: бюджет сравнивается с его прайсом (без тарифа сделка «вручную» — с самым
   * дорогим), тариф сохраняется в сделку, как из блока «Оплата».
   */
  agreedPlan?: string | null;
  /** Сделку создало правило автоматизации — для его статистики. */
  automationId?: string | null;
}

/** Снимок сделки для вызывающего кода (страницы, чаты, телефония). */
export type DealView = ReturnType<Deal["snapshot"]>;

export class DealsService {
  constructor(
    private readonly deals: DealRepository,
    private readonly funnels: FunnelRepository,
    private readonly clients: ClientDirectory,
    private readonly settings: SalesSettings,
    private readonly router: StaffRouter,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    /** Счета из чата по сделке (контекст «Заказы»): слияние переносит их, удаление — учитывает. */
    private readonly invoices: DealInvoicesPort = noDealInvoices,
    /** Тариф договорённости сделки: с его прайсом сравнивается цена (лимит скидки). */
    private readonly agreedPlans: AgreedPlans = noAgreedPlans,
  ) {}

  private async load(dealId: string) {
    const deal = await this.deals.findById(dealId);
    if (!deal) throw new SalesError("dealNotFound");
    return deal;
  }

  /** Сделка видна снаружи только после фиксации: реакции (автоматизации) уже отработали. */
  private async fresh(deal: Deal): Promise<DealView> {
    return ((await this.deals.findById(deal.id)) ?? deal).snapshot();
  }

  /**
   * Новая сделка. Без ответственного: постоянный клиент — к своему менеджеру (если тот работает), иначе — по кругу
   * (в рабочее время, под блокировкой круга: одновременные заявки расходятся). Никого нет — раздаст планировщик.
   */
  async create(input: NewDeal): Promise<DealView> {
    const funnel = await this.funnels.load();
    // Куда падает новая заявка этого источника — по настройке воронки (этап должен быть «в работе» в основной воронке).
    const entryId = !input.stageId && !input.pipelineId ? await this.settings.entryStageId(input.source) : null;
    const entry = entryId ? funnel.stage(entryId) : null;
    const stage = input.stageId ? funnel.stage(input.stageId) : entry && entry.kind === "open" && entry.pipelineId === funnel.defaultPipelineId ? entry : funnel.firstOfKind("open", input.pipelineId ?? funnel.defaultPipelineId);
    if (!stage) throw new SalesError(input.stageId ? "stageNotFound" : "noOpenStage");
    // Сделка «вручную» или с тарифом договорённости и суммой — уже договорённость (клиент купит по этой цене): лимит скидки до создания.
    const plan = input.agreedPlan ?? null;
    if (input.maxDiscountPercent !== undefined) checkDealPrice(plan, input.source, input.amount ?? 0, input.maxDiscountPercent);
    let clientId = input.clientId ?? null;
    if (!clientId && input.contactPhone) clientId = await this.clients.findByPhone(input.contactPhone);
    const profile = clientId ? await this.clients.profile(clientId) : null;
    // Повторный клиент (deals-24): покупки до этой сделки — одним запросом при создании.
    const repeatCount = clientId ? await this.clients.purchases(clientId) : 0;
    const unsorted = !!input.unsorted && !clientId && (await this.settings.unsortedEnabled());
    const { id, number } = await this.deals.nextIdentity();
    const deal = await this.uow.run(async () => {
      let assigneeId = input.assigneeId ?? null;
      let routed = false;
      if (!assigneeId && profile?.managerId && (await this.router.isActive(profile.managerId))) assigneeId = profile.managerId;
      if (!assigneeId && (await this.router.isWorkTime())) {
        await this.router.lock();
        assigneeId = await this.router.next([]);
        routed = !!assigneeId;
      }
      const deal = Deal.open(
        id,
        number,
        {
          title: input.title,
          stageId: stage.id,
          source: input.source,
          clientId,
          contactName: input.contactName ?? "",
          contactPhone: input.contactPhone ?? null,
          contactEmail: input.contactEmail ?? null,
          amount: input.amount ?? 0,
          assigneeId,
          routed,
          createdById: input.createdById ?? null,
          orderId: input.orderId ?? null,
          unsorted,
          customFields: input.customFields ?? {},
          utm: (input.utm as Record<string, string> | null | undefined) ?? profile?.utm ?? null,
          automationId: input.automationId ?? null,
          repeatCount,
        },
        stage,
        this.clock.now(),
      );
      if (routed) deal.note("Ответственный назначен по кругу", null);
      await this.deals.add(deal);
      if (plan) await this.agreedPlans.set(deal.id, plan);
      this.uow.track(deal);
      return deal;
    });
    return this.fresh(deal);
  }

  async move(dealId: string, stageId: string, actorId: string | null, lostReason?: string | null, ai?: AiMove): Promise<DealView | null> {
    const funnel = await this.funnels.load();
    const stage = funnel.stage(stageId);
    const deal = await this.deals.findById(dealId);
    if (!deal || !stage) return deal?.snapshot() ?? null;
    if (!deal.moveTo(stage, actorId, this.clock.now(), lostReason, ai, funnel.stage(deal.stageId)?.kind)) return deal.snapshot();
    await this.uow.run(async () => {
      await this.deals.save(deal);
      this.uow.track(deal);
    });
    return this.fresh(deal);
  }

  /** Оплаченную сделку забирает отдел сервиса; продавец запоминается (Deal.handToService). reason — после оплаты «paid», кнопкой «manual». */
  async handToService(dealId: string, agentId: string, actorId: string | null = null, reason: AssigneeChangeReason = "paid") {
    const deal = await this.load(dealId);
    deal.handToService(agentId, this.clock.now(), reason, actorId);
    await this.uow.run(async () => {
      await this.deals.save(deal);
      if (deal.clientId) await this.clients.adoptManager(deal.clientId, agentId);
      this.uow.track(deal);
    });
    return deal.snapshot();
  }

  async assign(dealId: string, assigneeId: string | null, opts: { actorId?: string | null; reason?: AssigneeChangeReason } = {}) {
    const deal = await this.load(dealId);
    deal.assign(assigneeId, this.clock.now(), opts.reason ?? "manual", opts.actorId ?? null);
    await this.uow.run(async () => {
      await this.deals.save(deal);
      if (deal.clientId && assigneeId) await this.clients.adoptManager(deal.clientId, assigneeId);
      this.uow.track(deal);
    });
    return deal.snapshot();
  }

  /**
   * Вернуть сделку продавцу: отдел сервиса больше не ведёт клиента (кнопка «Вернуть продавцу» или отмена заказа).
   * Продавец (sellerId) не стирается — продажа остаётся за ним в отчётах. null — возвращать некому: продавца нет
   * или он уже ведёт сделку.
   */
  async returnToSeller(dealId: string, actorId: string | null, reason: AssigneeChangeReason = "manual"): Promise<DealView | null> {
    const deal = await this.load(dealId);
    const seller = deal.sellerId;
    if (!seller || seller === deal.assigneeId) return null;
    deal.assign(seller, this.clock.now(), reason, actorId);
    deal.note("Сделка возвращена продавцу", actorId);
    await this.uow.run(async () => {
      await this.deals.save(deal);
      // Клиент — снова за продавцом: отдел сервиса отменил ведение (иначе клиент остался бы «закреплён» за сервисом).
      if (deal.clientId) await this.clients.adoptManager(deal.clientId, seller);
      this.uow.track(deal);
    });
    return deal.snapshot();
  }

  /**
   * Слияние дублей: всё из source переносится в target, source удаляется. Деньги не теряются: платежи, чеки и счета из чата
   * переходят в target. Открытый счёт — один на сделку: открыт у обеих — открытый счёт source отменяется; target закрыта
   * или по ней заказ — открытые отменяются (платить по ним уже нельзя). До переноса чего-либо — отказ по mergeRefusal:
   * закрытую source не вливаем (mergeClosed), в закрытую target — только заявку той же покупки, рядом с заказом
   * (mergeIntoClosed, окно — настройка «crm.mergeClosedDays»). Возвращает снимки обеих сделок «до» — для журнала действий.
   */
  async merge(targetId: string, sourceId: string, actorId: string | null) {
    if (targetId === sourceId) throw new SalesError("mergeSelf");
    const [funnel, windowDays] = await Promise.all([this.funnels.load(), this.settings.mergeClosedDays()]);
    const stages = (t: Deal, s: Deal) => ({ targetStage: funnel.stage(t.stageId), sourceStage: funnel.stage(s.stageId), windowDays });
    return this.uow.run(async () => {
      // Отказ — до переноса счетов и блокировок (по прочитанному без блокировки).
      const [early, earlySource] = await Promise.all([this.load(targetId), this.load(sourceId)]);
      early.absorb(earlySource, stages(early, earlySource), actorId);
      const kind = funnel.stage(early.stageId)?.kind;
      // Счета — первыми (порядок блокировок: счета → сделки), затем обе сделки: платёж, пришедший в эту секунду, не пропадёт.
      const { moved, cancelled } = await this.invoices.moveAll({ from: sourceId, to: targetId, closeOpen: !!early.orderId || (!!kind && kind !== "open") });
      await this.deals.lock([targetId, sourceId]);
      // Под блокировкой — заново по свежим данным: источник могли в эту секунду перевести в «Успех» или «Отказ» (тогда отказ,
      // и перенос счетов откатится вместе с транзакцией), а цель — изменить (сохраняем её свежую, не затирая чужую правку).
      const [target, source] = await Promise.all([this.load(targetId), this.load(sourceId)]);
      const before = { target: target.snapshot(), source: source.snapshot() };
      target.absorb(source, stages(target, source), actorId);
      const parts = [moved.length ? `из сделки Д${source.number} перенесены ${moved.join(", ")}` : "", cancelled.length ? `отменены открытые ${cancelled.join(", ")} (сделки объединены)` : ""].filter(Boolean);
      if (parts.length) target.note(`Счета из чата: ${parts.join("; ")}`, actorId);
      await this.deals.mergeInto(target, source);
      await this.deals.save(target);
      return before;
    });
  }

  /** Окно слияния с успешной сделкой заказа, дней (настройка CRM): карточка показывает «Объединить сюда» по тому же правилу. */
  mergeClosedDays() {
    return this.settings.mergeClosedDays();
  }

  note(deal: { id: string; clientId: string | null }, text: string, authorId: string | null, kind: NoteKind = "system") {
    return this.deals.addNote(deal, text, authorId, kind);
  }

  async fillEmptyFields(dealId: string, values: CustomFieldValues) {
    const deal = await this.deals.findById(dealId);
    if (deal?.fillEmptyFields(values)) await this.deals.save(deal);
  }

  /**
   * Правка карточки сделки. Бюджет сделки с тарифом договорённости (или «вручную») — цена, по которой купит клиент: если
   * он или источник меняются, цена проверяется лимитом скидки сотрудника (null — без лимита; сверх — DiscountError, ничего
   * не сохраняется). Возвращает цену против прайса, если она менялась, — для журнала deal.discount; иначе null.
   */
  async edit(dealId: string, patch: Parameters<Deal["edit"]>[0], actorId: string | null, maxDiscountPercent: number | null): Promise<DealPrice | null> {
    const deal = await this.load(dealId);
    const s = deal.snapshot();
    // По сделке заказ — цену уже взяли в заказ, бюджет её не меняет.
    const priced = !s.orderId && (patch.amount !== s.amount || patch.source !== s.source);
    const price = priced ? checkDealPrice(await this.agreedPlans.get(deal.id), patch.source, patch.amount, maxDiscountPercent, await this.copiesOf(deal.id)) : null;
    deal.edit(patch, actorId);
    await this.deals.save(deal);
    return price;
  }

  /**
   * Сменить тариф договорённости (пока по сделке нет заказа): сумма сделки сравнивается с прайсом нового тарифа (без
   * тарифа у сделки «вручную» — с самым дорогим), сверх лимита — DiscountError. amount — новая сумма договорённости вместе
   * с тарифом (клиент перешёл на дорогой тариф и доплатил): проверяется она, бюджет меняется с записью в ленту.
   * null — не сохранено (по сделке заказ).
   */
  async changeAgreedPlan(
    dealId: string,
    plan: string | null,
    maxDiscountPercent: number | null,
    amount?: { value: number; actorId: string | null },
  ): Promise<{ before: string | null; amountBefore: number; price: DealPrice | null } | null> {
    const deal = await this.load(dealId);
    const s = deal.snapshot();
    const before = await this.agreedPlans.get(s.id);
    const price = s.orderId ? null : checkDealPrice(plan, s.source, amount?.value ?? s.amount, maxDiscountPercent, await this.copiesOf(s.id));
    if (!(await this.agreedPlans.set(s.id, plan))) return null;
    if (amount && amount.value !== s.amount) {
      deal.changeAmount(amount.value, amount.actorId);
      await this.deals.save(deal);
    }
    return { before, amountBefore: s.amount, price };
  }

  /** Экземпляров одной книги в договорённости сделки (тираж; по умолчанию 1). */
  private copiesOf(dealId: string): Promise<number> {
    return this.agreedPlans.copies ? this.agreedPlans.copies(dealId) : Promise.resolve(1);
  }

  /**
   * Сменить тираж договорённости — сколько экземпляров одной книги покрывает сумма сделки (пока по сделке нет заказа). Сумма
   * сравнивается с прайсом тиража (первый экземпляр по цене тарифа, остальные — допэкземпляры), сверх лимита — DiscountError.
   * null — не сохранено (по сделке заказ или порта нет).
   */
  async changeAgreedCopies(dealId: string, copies: number, maxDiscountPercent: number | null): Promise<{ before: number; price: DealPrice | null } | null> {
    const deal = (await this.load(dealId)).snapshot();
    if (deal.orderId || !this.agreedPlans.setCopies) return null;
    const before = await this.copiesOf(deal.id);
    const price = checkDealPrice(await this.agreedPlans.get(deal.id), deal.source, deal.amount, maxDiscountPercent, copies);
    if (!(await this.agreedPlans.setCopies(deal.id, copies))) return null;
    return { before, price };
  }

  /**
   * Удалить сделку. Нельзя, если по ней приняты деньги (платежи и чеки удалились бы вместе с ней) или есть счёт из чата,
   * который ждёт оплаты или оплачен (dealHasInvoice, 409 с понятным текстом). Отменённые и истёкшие счета удаляются вместе со сделкой.
   */
  async delete(dealId: string) {
    const blocker = await this.uow.run(() => this.removeIfFree(dealId));
    if (blocker) throw blockerError(blocker);
  }

  /** В транзакции: счета блокируются первыми, затем сделка; что-то держит её — ничего не удаляется (возвращается причина). */
  private async removeIfFree(dealId: string): Promise<DeleteBlocker | null> {
    const invoice = await this.invoices.holdForDelete(dealId);
    if (invoice) return { code: "dealHasInvoice", ...invoice };
    await this.deals.lock([dealId]);
    if (await this.deals.hasMoney(dealId)) return { code: "dealHasPayments" };
    await this.invoices.purgeClosed(dealId);
    await this.deals.delete(dealId);
    return null;
  }

  /**
   * Тариф книги клиента сменили в CRM (апсейл): тариф договорённости — новый, цена сделки сдвигается на разницу прайсов
   * (repricedForPlan) или становится price, если сотрудник указал её сам; в ленте — запись. По сделке уже заказ — ничего не
   * меняем (null): тариф заказа правят в его условиях.
   */
  async changePlanWithPrice(dealId: string, from: string | null, to: string, actorId: string | null, price?: number): Promise<{ before: number; after: number } | null> {
    const deal = await this.load(dealId);
    const s = deal.snapshot();
    if (s.orderId) return null;
    const agreed = (await this.agreedPlans.get(deal.id)) ?? from;
    const after = price !== undefined ? Math.max(0, Math.round(price)) : repricedForPlan(s.amount, agreed, to, await this.copiesOf(deal.id));
    await this.agreedPlans.set(deal.id, to);
    if (after !== s.amount) {
      deal.setAmount(after);
      deal.note(`Тариф ${agreed ?? "не указан"} → ${to}: цена сделки ${s.amount.toLocaleString("ru-RU")} → ${after.toLocaleString("ru-RU")} ₸`, actorId);
      await this.deals.save(deal);
    }
    return { before: s.amount, after };
  }

  /** Договорённость по счёту из чата: цена книги — в сумму сделки (с записью в ленте, если изменилась). */
  async setAgreedTotal(dealId: string, total: number, actorId: string | null) {
    const deal = await this.load(dealId);
    const before = deal.snapshot().amount;
    if (before === total) return;
    deal.setAmount(total);
    deal.note(`Договорённость: цена книги ${before.toLocaleString("ru-RU")} → ${total.toLocaleString("ru-RU")} ₸ (счёт из чата)`, actorId);
    await this.deals.save(deal);
  }

  /**
   * Клиенту завели сделку с договорённостью (предоплата, тариф, цена) — его «пустые» заявки (из чата, звонка, сайта) вливаются
   * в неё: переписка, звонки, задачи и лента переходят, заявка исчезает, и клиент не живёт в двух карточках. Заявки, по
   * которым уже есть заказ, деньги, тариф или сумма, не трогаем — это отдельные покупки. Возвращает номера влитых заявок.
   */
  async absorbRequests(targetId: string, actorId: string | null): Promise<number[]> {
    const target = await this.deals.findById(targetId);
    if (!target) return [];
    const s = target.snapshot();
    const merged: number[] = [];
    for (const r of await this.deals.findRequests({ clientId: s.clientId, phone: s.contactPhone }, targetId)) {
      try {
        await this.merge(targetId, r.id, actorId);
        merged.push(r.number);
      } catch (err) {
        // Нельзя влить (например, цель закрыта) — заявка остаётся как есть, менеджер объединит вручную.
        if (!SalesError.is(err)) throw err;
      }
    }
    return merged;
  }

  /** Клиента завели по номеру — его открытые заявки без клиента привязываются к аккаунту. Возвращает id привязанных. */
  async linkRequests(clientId: string, phone: string): Promise<string[]> {
    const ids: string[] = [];
    for (const d of await this.deals.findUnlinked(phone)) {
      d.linkClient(clientId);
      await this.deals.save(d);
      ids.push(d.id);
    }
    return ids;
  }

  async linkClient(dealId: string, clientId: string | null) {
    const deal = await this.load(dealId);
    deal.linkClient(clientId);
    await this.deals.save(deal);
  }

  async addTag(dealId: string, tag: string) {
    const deal = await this.load(dealId);
    deal.addTag(tag);
    await this.deals.save(deal);
  }

  /** Принять заявку из «Неразобранного»: ответственный — тот, кто принял (если не был назначен). */
  async acceptByStaff(dealId: string, staffId: string) {
    const deal = await this.load(dealId);
    if (!deal.accept(staffId)) return null;
    await this.uow.run(async () => {
      await this.deals.save(deal);
      this.uow.track(deal);
    });
    return deal.snapshot();
  }

  /**
   * Отклонить неразобранную заявку (решение руководителя): сделка удаляется, переписка и звонки остаются. Удалить нельзя —
   * по ней деньги клиента или счёт из чата (те же правила, что у удаления), — заявка закрывается «отказом» с причиной:
   * деньги и счета остаются видны, открытый счёт отменит подписчик события «сделка закрыта». kept — почему не удалена.
   */
  async reject(dealId: string, opts: { kind?: RejectionKind; reason?: string; actorId?: string | null } = {}): Promise<{ deal: DealView; deleted: boolean; kept: string | null }> {
    const deal = await this.load(dealId);
    if (!deal.isUnsorted) throw new SalesError("notUnsorted", "Отклонить можно только неразобранную заявку — закройте сделку как «Отказ»");
    const blocker = await this.uow.run(() => this.removeIfFree(deal.id));
    if (!blocker) return { deal: deal.snapshot(), deleted: true, kept: null };
    const funnel = await this.funnels.load();
    const lost = funnel.firstOfKind("lost", funnel.stage(deal.stageId)?.pipelineId ?? funnel.defaultPipelineId);
    if (!lost) throw blockerError(blocker);
    const kept = blockerNote(blocker);
    deal.closeRejected(lost, opts.kind ?? "reject", opts.reason ?? "", kept, opts.actorId ?? null, this.clock.now());
    await this.uow.run(async () => {
      await this.deals.save(deal);
      this.uow.track(deal);
    });
    return { deal: await this.fresh(deal), deleted: false, kept };
  }

  async requestRejection(dealId: string, kind: RejectionKind, actorId: string, reason: string) {
    const deal = await this.load(dealId);
    if (!deal.isUnsorted) throw new SalesError("notUnsorted", "Отклонить можно только неразобранную заявку — закройте сделку как «Отказ»");
    deal.requestRejection(kind, actorId, reason);
    await this.deals.save(deal);
    return deal.snapshot();
  }

  async declineRejection(dealId: string, actorId: string) {
    const deal = await this.load(dealId);
    if (deal.declineRejection(actorId)) await this.deals.save(deal);
    return deal.snapshot();
  }

  /** Менеджер связался с клиентом (чат, звонок, заметка о контакте) — заявка принята в работу; how — как именно, в ленту. */
  async acceptUnsorted(dealId: string, authorId: string, how?: string) {
    const deal = await this.deals.findById(dealId);
    if (deal?.accept(authorId, how)) await this.deals.save(deal);
  }

  async setUtmIfEmpty(dealId: string, utm: Record<string, string>) {
    const deal = await this.deals.findById(dealId);
    if (deal?.attributeIfUnknown(utm)) await this.deals.save(deal);
  }

  /** Применить значения своих полей (предложения AI, которые выбрал менеджер). */
  /** Имя клиента из переписки вместо заглушки из мессенджера; false — имя уже настоящее. */
  async nameContact(dealId: string, name: string): Promise<boolean> {
    const deal = await this.deals.findById(dealId);
    if (!deal?.nameContact(name)) return false;
    await this.deals.save(deal);
    return true;
  }

  async setFields(dealId: string, values: Record<string, string | number>) {
    const deal = await this.load(dealId);
    for (const [k, v] of Object.entries(values)) deal.setField(k, v);
    await this.deals.save(deal);
  }

  async setField(dealId: string, key: string, value: string | number | boolean | null) {
    const deal = await this.deals.findById(dealId);
    if (!deal) return;
    deal.setField(key, value);
    await this.deals.save(deal);
  }

  /**
   * Форма оплаты сделки по принятому платежу: ставится, только если у сделки её ещё нет (выбранную вручную не трогаем);
   * Kaspi Gold уступает рассрочке и Red — сделка, где была рассрочка, в «Реестре продаж» видна рассрочкой.
   */
  async notePayForm(dealId: string, form: string | null | undefined) {
    if (!form) return;
    const deal = await this.deals.findById(dealId);
    if (!deal) return;
    const cur = deal.snapshot().customFields[PAY_FORM_KEY];
    if (cur && !(cur === "Kaspi Gold" && (form === "Kaspi Рассрочка" || form === "Kaspi Red"))) return;
    if (cur === form) return;
    deal.setField(PAY_FORM_KEY, form);
    await this.deals.save(deal);
  }

  async findById(dealId: string) {
    return (await this.deals.findById(dealId))?.snapshot() ?? null;
  }

  /** Сделки по списку id — одним запросом; порядок как в ids, ненайденных нет. */
  async findByIds(ids: string[]) {
    const found = new Map((await this.deals.findByIds(ids)).map((d) => [d.id, d.snapshot()]));
    return ids.flatMap((id) => found.get(id) ?? []);
  }

  async findOpen(opts: { clientId?: string | null; phone?: string | null }) {
    return (await this.deals.findOpen(opts))?.snapshot() ?? null;
  }

  /** Сделки, связанные с заказом (обычно одна). */
  async byOrder(orderId: string) {
    return (await this.deals.findByOrder(orderId)).map((d) => d.snapshot());
  }

  findClientByPhone(phone: string | null | undefined) {
    return this.clients.findByPhone(phone);
  }

  async defaultPipelineId() {
    const id = (await this.funnels.load()).defaultPipelineId;
    if (!id) throw new SalesError("noPipeline");
    return id;
  }

  async stage(stageId: string) {
    return (await this.funnels.load()).stage(stageId);
  }

  async stageOfKind(kind: "open" | "won" | "lost", pipelineId?: string) {
    const funnel = await this.funnels.load();
    return funnel.firstOfKind(kind, pipelineId ?? funnel.defaultPipelineId);
  }
}

/** Название сделки по книге: вид книги виден менеджеру в воронке с первого взгляда. */
export function bookDealTitle(book: { title: string; recipientName: string; theme?: string; authorName?: string }): string {
  const kind = bookKind(book.theme ?? "");
  if (kind === "autobiography") return book.authorName?.trim() ? `Автобиография: ${book.authorName.trim()}` : "Автобиография";
  if (kind === "blank") return book.title.trim() ? `Своя книга «${book.title.trim()}»` : "Своя книга";
  return `Книга${book.recipientName ? ` для: ${book.recipientName}` : book.title ? ` «${book.title}»` : ""}`;
}

/**
 * Воронка по действиям клиента на сайте: регистрация, книга, заказ, оплата. Сделка идёт только вперёд;
 * сделку заводим сами, начиная с настройки «с какого действия». Ошибка CRM не ломает сценарий клиента.
 */
export class SiteFunnelService {
  /** Какие вехи книги уже отработали (в памяти процесса — повтор безопасен, движение только вперёд). */
  readonly #reached = new Map<string, Set<StageMilestone>>();

  constructor(
    private readonly deals: DealRepository,
    private readonly funnels: FunnelRepository,
    private readonly clients: ClientDirectory,
    private readonly settings: SalesSettings,
    private readonly books: BookProgress,
    private readonly service: DealsService,
    private readonly logger: Logger,
    /**
     * Деньги клиента по сделке и действует ли по ней договорённость (то же правило, что у agreementForClient): сделка, которая
     * держит деньги клиента, при отмене заказа возвращается в работу, а её сумма — цена договорённости — заказом не переписывается.
     */
    private readonly money: (dealId: string) => Promise<DealMoney> = async () => ({ paid: 0, agreement: false }),
    /** Сертификат или приглашение в промокоде заказа — источник сделки (deals-24). */
    private readonly origin: OrderOrigin = async () => null,
    /** Воронка оплаченных: заказ и книга сделки, выборки для прохода планировщика. */
    private readonly paidFunnel: PaidFunnelPort = noPaidFunnel,
  ) {}

  /** Какие вехи сделка уже прошла на самом деле: оплата, книга (начата, почти готова), заказ по статусу. */
  private async reached(dealId: string): Promise<StageMilestone[]> {
    const f = await this.paidFunnel.facts(dealId);
    const out: StageMilestone[] = ["paid"];
    if (f.bookId) {
      out.push("book_started");
      const p = await this.books.progress(f.bookId);
      if (p && progressOf(bookKind(p.theme), p).ready) out.push("book_ready");
    }
    return [...out, ...orderMilestones(f.orderStatus)];
  }

  /**
   * По сделке пришли деньги — она переходит в воронку оплаченных (этап с вехой «paid») и сразу встаёт туда, где она на самом
   * деле: книга начата или готова, заказ в печати, отправлен… Успешная сделка (заказ оформлен) — только на успешный этап:
   * продажа не «открывается» обратно. Отказ не трогаем. Возвращает, перешла ли.
   */
  async toPaidFunnel(dealId: string): Promise<boolean> {
    try {
      const funnel = await this.funnels.load();
      const deal = await this.deals.findById(dealId);
      const current = deal ? funnel.stage(deal.stageId) : null;
      if (!deal || !current || current.kind === "lost") return false;
      const paid = funnel.paidStage(current.pipelineId);
      if (!paid) return false;
      const target = funnel.furthest(await this.reached(deal.id), paid.pipelineId) ?? paid;
      if (current.kind === "won" && target.kind !== "won") return false;
      await this.service.move(deal.id, target.id, null);
      await this.service.note(deal, `Оплата получена — сделка перешла в воронку оплаченных, этап «${target.name}».`, null);
      // Купившего клиента ведёт отдел сервиса (от предоплаты до получения книги): сделка и клиент — за его сотрудником.
      const agent = await this.paidFunnel.serviceAgent?.();
      if (agent && deal.assigneeId !== agent.id) {
        await this.service.handToService(deal.id, agent.id);
        await this.service.note(deal, `Ответственный — отдел сервиса: ${agent.name}. Продажа остаётся за продавцом.`, null);
      }
      return true;
    } catch (err) {
      this.logger.error("to paid funnel", err);
      return false;
    }
  }

  /** Сотрудник отдела сервиса с наименьшей загрузкой (кнопка «Передать в сервис»): null — активных сотрудников сервиса нет. */
  async serviceAgent(): Promise<{ id: string; name: string } | null> {
    return (await this.paidFunnel.serviceAgent?.()) ?? null;
  }

  /** Статус заказа изменился: сделка заказа — на этап этой вехи своей воронки (только вперёд), ещё не перешедшая — в воронку оплаченных. */
  async orderStatusChanged(orderId: string, status: string) {
    const milestone = orderMilestones(status).at(-1);
    if (!milestone) return;
    const funnel = await this.funnels.load();
    for (const d of await this.deals.findByOrder(orderId)) {
      try {
        const pipelineId = funnel.stage(d.stageId)?.pipelineId ?? null;
        if (funnel.paidStage(pipelineId) && (await this.toPaidFunnel(d.id))) continue;
        const target = funnel.milestoneStage(milestone, pipelineId);
        if (target && funnel.shouldAdvance(d.stageId, target)) await this.service.move(d.id, target.id, null);
      } catch (err) {
        this.logger.error("order status → deal", err);
      }
    }
  }

  /**
   * Проход планировщика по воронкам оплаченных: (1) сделки с деньгами вне них — туда; (2) клиент давно не правит книгу
   * (или так и не начал после оплаты) — на этап «book_stalled»; (3) снова пишет — обратно на этап «book_started».
   */
  async sweepPaid(now = new Date(), limit = 40) {
    const funnel = await this.funnels.load();
    const pipelines = funnel.paidPipelineIds;
    const result = { moved: 0, stalled: 0, revived: 0 };
    if (!pipelines.length) return result;
    for (const id of await this.paidFunnel.paidOutside(pipelines, limit)) if (await this.toPaidFunnel(id)) result.moved++;
    const before = new Date(now.getTime() - BOOK_STALLED_DAYS * 86_400_000);
    for (const pipelineId of pipelines) {
      const stalled = funnel.milestoneStage("book_stalled", pipelineId);
      const writing = funnel.milestoneStage("book_started", pipelineId);
      if (!stalled || stalled.kind !== "open") continue;
      const from = [funnel.milestoneStage("paid", pipelineId), writing].filter((s): s is NonNullable<typeof s> => !!s && s.kind === "open" && s.position < stalled.position);
      for (const id of await this.paidFunnel.stalled(from.map((s) => s.id), before, limit)) {
        const deal = await this.deals.findById(id);
        if (!deal || !(await this.service.move(id, stalled.id, null))) continue;
        await this.service.note(deal, `Клиент не правит книгу ${BOOK_STALLED_DAYS} дней (или так и не начал после оплаты) — свяжитесь с ним, помогите продолжить.`, null);
        result.stalled++;
      }
      if (!writing || writing.kind !== "open") continue;
      for (const id of await this.paidFunnel.revived(stalled.id, limit)) {
        const deal = await this.deals.findById(id);
        if (!deal || !(await this.service.move(id, writing.id, null))) continue;
        await this.service.note(deal, "Клиент снова пишет книгу.", null);
        result.revived++;
      }
    }
    return result;
  }

  /** Сделка держит деньги клиента (договорённость с предоплатой): сколько. */
  private async held(dealId: string) {
    return heldMoney(await this.money(dealId));
  }

  async advance(clientId: string, milestone: StageMilestone, opts: { title?: string; orderId?: string | null; amount?: number; customFields?: CustomFieldValues; dealId?: string | null } = {}): Promise<{ id: string } | null> {
    try {
      const funnel = await this.funnels.load();
      // Заказ по договорённости — к её сделке (даже если её вручную перевели в «успех» до заказа; оформление уже могло
      // привязать к ней этот заказ в своей транзакции), иначе — открытая сделка клиента.
      const agreed = opts.dealId ? await this.deals.findById(opts.dealId) : null;
      // Открытую сделку ищем и по номеру клиента: заявка из WhatsApp или звонок пришли раньше, чем он зарегистрировался.
      const known = await this.clients.profile(clientId);
      let deal = agreed && agreed.clientId === clientId && (!agreed.orderId || agreed.orderId === opts.orderId) ? agreed : await this.deals.findOpen({ clientId, phone: known?.phone });
      if (deal && !deal.clientId) {
        deal.linkClient(clientId);
        await this.deals.save(deal);
      }
      // Книга пошла после заказа, который уже выигран (клиент ввёл договорённость и оплатил): это та же покупка — новую
      // сделку не заводим, поля книги (повод, дата, адресат) ложатся в выигранную. Окно — как у слияния дублей.
      if (!deal && (milestone === "book_started" || milestone === "book_half" || milestone === "book_ready")) {
        const days = await this.settings.mergeClosedDays();
        const won = days > 0 ? await this.deals.findRecentWon(clientId, new Date(Date.now() - days * 86_400_000)) : null;
        if (won) return { id: won.id };
      }
      // Этап-цель ищем в воронке сделки; новая сделка с сайта — в основной воронке.
      const pipelineId = deal ? (funnel.stage(deal.stageId)?.pipelineId ?? null) : funnel.defaultPipelineId;
      const target = funnel.milestoneStage(milestone, pipelineId);
      if (!deal) {
        if (!Funnel.createsDeal(milestone, await this.settings.autoDealFrom())) return null;
        const client = known;
        if (!client) return null;
        const created = await this.service.create({
          title: opts.title ?? `Сайт: ${client.name || client.email.split("@")[0]}`,
          source: "site",
          clientId,
          contactName: client.name,
          contactPhone: client.phone,
          contactEmail: client.email,
          amount: opts.amount ?? 0,
          orderId: opts.orderId ?? null,
          stageId: target?.id,
          customFields: opts.customFields,
        });
        deal = await this.deals.findById(created.id);
        if (!deal) return null;
      } else if (opts.orderId || opts.amount) {
        // Сделка держит деньги клиента — её сумма остаётся ценой договорённости (иначе после отмены заказа договорённость
        // вернулась бы с итогом заказа — с доставкой и допами, и они посчитались бы второй раз).
        deal.attachOrder(opts.orderId ?? null, (await this.held(deal.id)) > 0 ? undefined : opts.amount);
        await this.deals.save(deal);
      }
      if (!target || !funnel.shouldAdvance(deal.stageId, target)) return { id: deal.id };
      return (await this.service.move(deal.id, target.id, null)) ?? { id: deal.id };
    } catch (err) {
      this.logger.error(`advance ${milestone}`, err);
      return null;
    }
  }

  /**
   * Прогресс книги → вехи «половина» и «почти готова» — по progressOf (у своей книги — по словам). Он монотонен:
   * готовая книга — и на половине, поэтому у длинных банков (любимому: 172 вопроса) «половина» не пропадает.
   */
  async bookProgressed(bookId: string, userId: string) {
    const seen = this.#reached.get(bookId) ?? new Set<StageMilestone>();
    if (seen.has("book_ready")) return;
    const p = await this.books.progress(bookId);
    if (!p) return;
    const progress = progressOf(bookKind(p.theme), p);
    if (!seen.has("book_half") && progress.half) {
      seen.add("book_half");
      await this.advance(userId, "book_half");
    }
    if (progress.ready) {
      seen.add("book_ready");
      await this.advance(userId, "book_ready");
    }
    if (this.#reached.size > 5000) this.#reached.clear();
    this.#reached.set(bookId, seen);
  }

  /**
   * Книга начата: сделка идёт по воронке, повод, дата и адресат попадают в её поля. Название сделки — по виду книги
   * (lib/content/kinds): подарок «Книга для: …», автобиография «Автобиография: {рассказчик}», своя книга «Своя книга «…»».
   */
  async bookStarted(userId: string, book: { title: string; recipientName: string; theme?: string; authorName?: string }, fields: CustomFieldValues) {
    const deal = await this.advance(userId, "book_started", { title: bookDealTitle(book), customFields: fields });
    if (deal) await this.service.fillEmptyFields(deal.id, fields);
  }

  async orderCreated(order: { id: string; userId: string; number: number; amount: number; dealId?: string | null }) {
    const deal = await this.advance(order.userId, "order_created", { title: `Заказ №${order.number}`, orderId: order.id, amount: order.amount, dealId: order.dealId });
    if (!deal) return deal;
    // Заказ по сертификату или по приглашению друга — источник сделки «Сертификат» / «Рекомендация» (deals-24).
    try {
      const origin = await this.origin(order.id);
      const d = origin ? await this.deals.findById(deal.id) : null;
      if (origin && d?.markOrigin(origin)) await this.deals.save(d);
    } catch (err) {
      this.logger.error("order origin", err);
    }
    return deal;
  }

  /** Оплата: сумма сделки — по заказу (кроме сделки, которая держит деньги клиента: там — цена договорённости), сделка — на этап «оплачен». Возвращает сделку заказа. */
  async orderPaid(order: { id: string; userId: string; amount: number }) {
    const deals = await this.deals.findByOrder(order.id);
    for (const d of deals) {
      if ((await this.held(d.id)) > 0) continue;
      d.setAmount(order.amount);
      await this.deals.save(d);
    }
    // Веха — у сделки этого заказа. Без неё advance искал бы открытую сделку клиента, а сделка заказа уже закрыта
    // («Заказ оформлен» — успех): не найдя открытой, он заводил новую «Сайт: …» в первом этапе — дубль на каждую оплату.
    const own = deals.find((d) => d.clientId === order.userId) ?? deals[0];
    if (own) await this.advance(order.userId, "order_paid", { dealId: own.id, orderId: order.id });
    // Есть воронка оплаченных — сделка заказа переходит туда сразу, на этап по статусу заказа.
    for (const d of deals) await this.toPaidFunnel(d.id);
    return deals[0]?.id ?? null;
  }

  /**
   * Сумма заказа изменилась (условия, цена оплаченного заказа руководителем, перевод в печатную): сумма сделки — итог
   * заказа (к оплате + предоплата по сделке), как при оформлении, иначе сделка, план и реестр показывают старую цену.
   * В ленту сделки — заметка, откуда новая сумма.
   */
  async orderRepriced(order: { id: string; number: number; total: number; previousTotal: number }) {
    for (const d of await this.deals.findByOrder(order.id)) {
      if (d.amount === order.total) continue;
      d.setAmount(order.total);
      await this.deals.save(d);
      await this.service.note(d, `Сумма заказа №${order.number} изменена: ${order.previousTotal.toLocaleString("ru-RU")} ₸ → ${order.total.toLocaleString("ru-RU")} ₸ — сумма сделки тоже.`, null);
    }
  }

  /**
   * Отмена заказа. Сделка, которая держит деньги клиента (договорённость с предоплатой — ручная или оплаченная по счёту
   * из чата), отвязывается от заказа и возвращается в работу: договорённость снова действует (agreementForClient), по ней
   * можно выставить счёт, а менеджер видит в ленте, что деньги остались и нужно решить — продолжать или вернуть.
   * Остальные — в «отказ»; деньги без договорённости (не указан тариф) — менеджеру в ленту: новый заказ их не учтёт.
   * Сделку с продавцом автоматически возвращаем продавцу: отдел сервиса отменявшийся заказ больше не ведёт.
   */
  async orderCancelled(orderId: string, number?: number) {
    const funnel = await this.funnels.load();
    for (const d of await this.deals.findByOrder(orderId)) {
      const pipelineId = funnel.stage(d.stageId)?.pipelineId ?? null;
      const money = await this.money(d.id);
      const held = heldMoney(money);
      const reopen = held > 0 ? (["book_ready", "book_half", "book_started"] as const).map((m) => funnel.milestoneStage(m, pipelineId)).find(Boolean) ?? funnel.firstOfKind("open", pipelineId) : null;
      if (reopen) {
        d.detachOrder();
        await this.deals.save(d);
        await this.service.move(d.id, reopen.id, null);
        await this.service.note(d, `Заказ${number ? ` №${number}` : ""} отменён. Предоплата ${held.toLocaleString("ru-RU")} ₸ осталась у нас — сделка снова в работе, клиент может оформить новый заказ по договорённости. Если он не продолжает — оформите возврат в блоке «Оплата».`, null);
      } else {
        const lost = funnel.firstOfKind("lost", pipelineId);
        if (lost) await this.service.move(d.id, lost.id, null, "Заказ отменён");
        if (money.paid > 0 && !money.agreement)
          await this.service.note(d, `Заказ${number ? ` №${number}` : ""} отменён. По сделке принято ${money.paid.toLocaleString("ru-RU")} ₸, но договорённость не оформлена (не указан тариф) — новый заказ эти деньги не учтёт. Укажите тариф договорённости и верните сделку в работу или оформите возврат.`, null);
      }
      // Возврат продавцу: кто продал — тот и разгребает отмену (продавец не стирается, продажа в отчётах остаётся за ним).
      await this.service.returnToSeller(d.id, null, "cancel");
    }
  }
}
