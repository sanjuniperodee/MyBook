import type { Clock, Logger, SettingsReader, UnitOfWork, WorkSchedule } from "@/shared/application";
import { readGifts, type AgreementGift } from "@/shared/domain/agreementGifts";
import { DealsService, LeadRoutingService, PaymentIntakeService, PipelinesService, SiteFunnelService, noDealInvoices, type DealInvoicesPort, type PaymentEffects, type RoutingNotifier } from "./application";
import { storeTimeZone } from "@/shared/domain/time";
import { crmSalesSettings, drizzleClients, orderOrigin, roundRobinRouter, sqlBookProgress, sqlPaidFunnel, type SalesSettingKey } from "./infrastructure/adapters";
import { agreementForClient, attachAgreementOrder, dealMoney, dealRefundAfterOrder } from "./infrastructure/agreements";
import { setClientDealsAttribution } from "./infrastructure/attribution";
import { dealAgreedCopies, dealAgreedGifts, dealAgreedPlan, dealBatch, dealBatchMoney, markBatchMembers, setDealAgreedCopies, setDealAgreedGifts, setDealAgreedPlan, setDealBatch } from "./infrastructure/agreedPlan";
import { DealPayments } from "./infrastructure/payments";
import { setDealNote } from "./infrastructure/dealNote";
import { DealAiProposals } from "./infrastructure/aiProposals";
import { DealReceipts } from "./infrastructure/receipts";
import { expectedAmountCandidates, expectedCheckedSince, markExpectedChecked, setExpectedAmount } from "./infrastructure/expectedAmount";
import { DrizzleDealRepository, DrizzleFunnelRepository, DrizzlePipelineRepository, DrizzleSalesQueries, DrizzleSavedViews, drizzlePlans } from "./infrastructure/persistence";

export { aiPricePass, type AiPriceDeps } from "./application/aiPrice";
export { currentMonth, shiftMonth, type PlanProgress, sourceFromChannel, type DealCreated, type DealStageChanged, type DealAssigned, type DealClosed, type SalesEvent } from "./domain";
export type { DealView, NewDeal, DealInvoicesPort } from "./application";
export type { ReceiptRow } from "./infrastructure/receipts";
export type { DealAgreement } from "./infrastructure/agreements";
export type { PaymentRow } from "./infrastructure/payments";
export { MAX_PAYMENT, PaymentError, RECEIPT_MAX_BYTES, ReceiptError, ReceiptUsedError } from "./domain";

/** Удаление аккаунта клиента: стереть персональные данные этого контекста (оркеструет src/server/account-deletion). */
export { salesPrivacy } from "./infrastructure/privacy";

/** Публичный фасад контекста «Продажи»: сделки, воронки, этапы, дубли, воронка по действиям на сайте. */
export class SalesModule {
  readonly deals: DealsService;
  /** Круг: раздача ночных заявок и передача не взятых вовремя (проход планировщика раз в минуту). */
  readonly routing: LeadRoutingService;
  readonly funnel: SiteFunnelService;
  readonly queries = new DrizzleSalesQueries();
  readonly pipelines: PipelinesService;
  readonly savedViews = new DrizzleSavedViews();
  readonly plans = drizzlePlans;
  /** Чеки об оплате по сделкам (файлы и метаданные). */
  readonly receipts = new DealReceipts();
  /** Принятые деньги по сделкам, оформленным вручную (предоплата, доплаты) — источник выручки наряду с заказами. */
  readonly payments = new DealPayments();
  /** Предложения ИИ по сделке (сменить этап, отметить заказ выданным) и отметка разбора переписки ИИ. */
  readonly aiProposals = new DealAiProposals();
  /** Принять платёж или возврат с чеком: деньги, чек, заметка, журнал, письмо клиенту. */
  readonly intake: PaymentIntakeService;
  /** Договорённая цена и предоплата клиента по ручной сделке — их применяет оформление заказа. */
  readonly agreementFor = agreementForClient;
  /** Заказ по договорённости привязывается к её сделке в транзакции оформления (счета из чата сразу видят заказ). */
  readonly attachAgreementOrder = attachAgreementOrder;
  /** Деньги клиента по сделке и действует ли по ней договорённость (то же правило, что у agreementFor). */
  readonly money = dealMoney;
  /** Сколько можно вернуть по сделке с заказом (лишнее сверх учтённого в заказе; у отменённого — всё). null — заказа нет. */
  readonly refundAfterOrder = dealRefundAfterOrder;
  /** Тариф договорённости по сделке: клиент оформляет заказ именно на него. */
  readonly agreedPlan = { set: setDealAgreedPlan, get: dealAgreedPlan, copies: dealAgreedCopies, setCopies: setDealAgreedCopies };
  /** Экземпляров одной книги, которые покрывает сумма договорённости (тираж): сверх них — допэкземпляры по прайсу. */
  readonly agreedCopies = { set: setDealAgreedCopies, get: dealAgreedCopies };
  /** Что по договорённости бесплатно (упаковка, доставка): в заказе по ней они стоят 0 ₸, если клиент их выберет. */
  readonly agreedGifts = { set: setDealAgreedGifts, get: dealAgreedGifts };

  /**
   * Сменить бесплатное по договорённости с записью в ленту сделки (только если изменилось). false — по сделке уже заказ
   * (договорённость закрыта) или сделки нет.
   */
  async changeAgreedGifts(dealId: string, gifts: AgreementGift[], actorId: string | null, via: "invoice" | "deal" = "deal"): Promise<boolean> {
    const before = await dealAgreedGifts(dealId);
    const next = readGifts(gifts);
    if (before.join() === next.join()) return true;
    if (!(await setDealAgreedGifts(dealId, next))) return false;
    const deal = await this.deals.findById(dealId);
    const names = { giftwrap: "подарочная упаковка", delivery: "доставка" } as const;
    const list = (g: AgreementGift[]) => (g.length ? g.map((x) => names[x]).join(", ") : "ничего");
    if (deal) await this.deals.note(deal, `Бесплатно по договорённости: ${list(before)} → ${list(next)}${via === "invoice" ? " (счёт из чата)" : ""}`, actorId, "system");
    return true;
  }
  /** Примечание к сделке (свободный текст в карточке): запись, только если в базе всё ещё прежний текст. */
  readonly dealNote = { set: setDealNote };
  /** Ожидаемая сумма (crm.aiPrice): цена из переписки, пока бюджета нет. */
  readonly expectedAmount = { candidates: expectedAmountCandidates, markChecked: markExpectedChecked, checkedSince: expectedCheckedSince, set: setExpectedAmount };
  /** Пакет книг: клиент оплатил сразу несколько — по сделке на книгу. */
  readonly batch = { set: setDealBatch, of: dealBatch, money: dealBatchMoney };
  /**
   * Сделка, по которой выставлен счёт на несколько книг, становится пакетом: копии сделки (тот же клиент, тариф, цена, этап) —
   * по одной на остальные книги. Деньги остаются в сделке счёта; цена и предоплата делятся между книгами при расчёте договорённости.
   * Сделка уже пакет — ничего не делает.
   */
  async splitIntoBatch(dealId: string, count: number, actorId: string | null): Promise<void> {
    if (count < 2) return;
    const deal = await this.deals.findById(dealId);
    if (!deal || (await dealBatchMoney(dealId)).size) return;
    const plan = await dealAgreedPlan(dealId);
    const gifts = await dealAgreedGifts(dealId);
    const copies = await dealAgreedCopies(dealId);
    const siblings: { id: string }[] = [];
    for (let i = 1; i < count; i++) {
      const copy = await this.deals.create({
        title: deal.title,
        source: "manual",
        clientId: deal.clientId,
        contactName: deal.contactName,
        contactPhone: deal.contactPhone,
        contactEmail: deal.contactEmail,
        amount: deal.amount,
        assigneeId: deal.assigneeId,
        createdById: actorId,
        stageId: deal.stageId,
        customFields: deal.customFields,
        utm: deal.utm,
      });
      if (plan) await setDealAgreedPlan(copy.id, plan);
      if (gifts.length) await setDealAgreedGifts(copy.id, gifts);
      if (copies > 1) await setDealAgreedCopies(copy.id, copies);
      siblings.push({ id: copy.id });
    }
    await markBatchMembers(dealId, crypto.randomUUID(), siblings);
  }

  /** Перенести вручную выбранный канал клиента на его сделки (у которых нет настоящих UTM-меток). */
  readonly setClientAttribution = setClientDealsAttribution;

  /**
   * Настройки CRM и график работы (распределение заявок по кругу) — порты рабочего пространства; счета из чата (слияние,
   * удаление сделки) — порт контекста «Заказы».
   */
  constructor(deps: { uow: UnitOfWork; clock: Clock; logger: Logger; settings: SettingsReader<SalesSettingKey>; schedule: WorkSchedule; paymentEffects: PaymentEffects; notifier: RoutingNotifier; invoices?: DealInvoicesPort }) {
    this.intake = new PaymentIntakeService(this.payments, this.receipts, deps.paymentEffects, deps.uow, deps.logger);
    const repo = new DrizzleDealRepository();
    const funnels = new DrizzleFunnelRepository();
    const settings = crmSalesSettings(deps.settings);
    const router = roundRobinRouter(deps.schedule, storeTimeZone);
    this.deals = new DealsService(repo, funnels, drizzleClients, settings, router, deps.uow, deps.clock, deps.invoices ?? noDealInvoices, this.agreedPlan);
    this.routing = new LeadRoutingService(repo, router, settings, deps.notifier, deps.uow, deps.clock, deps.logger);
    this.pipelines = new PipelinesService(new DrizzlePipelineRepository(), () => this.deals.defaultPipelineId());
    this.funnel = new SiteFunnelService(repo, funnels, drizzleClients, settings, sqlBookProgress, this.deals, deps.logger, dealMoney, orderOrigin, sqlPaidFunnel);
  }
}
