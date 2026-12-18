import { systemActor, type Clock, type Logger, type UnitOfWork } from "@/shared/application";
import { kaspiPayForm } from "@/shared/domain/expenses";
import {
  EXTERNAL_PAY_PREFIX,
  kaspiOutcome,
  kaspiPhone,
  OrderingError,
  payComment,
  PaymentInvoice,
  type DealInvoice,
  type DealInvoiceRepository,
  type GiftCardRepository,
  type KaspiMethod,
  type KaspiOutcome,
  type KaspiPaymentView,
  type KaspiWebhook,
  type OrderRepository,
  type PaymentInvoiceRepository,
  type PaymentTarget,
} from "../domain";
import type { DealInvoicesService, InvoiceSales } from "./DealInvoicesService";
import type { GiftsService } from "./GiftsService";
import type { OrdersService } from "./OrdersService";
import type { ExternalOrderPay, ExternalSale, KaspiGateway } from "./ports";

/** Кто спрашивает о счёте: владелец заказа, держатель ссылки на сертификат или на счёт из чата (/pay/<token>). */
export type InvoiceOwner = { userId: string } | { giftToken: string } | { dealInvoiceToken: string };

/** Счета из чата по сделкам: хранилище, подтверждение оплаты по операции и сделка (есть ли по ней заказ). */
export interface KaspiDealInvoices {
  repo: Pick<DealInvoiceRepository, "findById" | "findByToken" | "lockById">;
  service: Pick<DealInvoicesService, "confirmOnline">;
  sales: Pick<InvoiceSales, "deal">;
}

/** Пакеты запросов к ИИ-дизайнеру (их покупки живут у дизайнера; подтверждение — в транзакции оплаты). */
export interface KaspiAiPacks {
  find(id: string): Promise<{ id: string; userId: string; number: number; amount: number; status: "pending_payment" | "paid" | "cancelled" } | null>;
  /** Отметить оплаченной и начислить запросы; false — уже оплачена или отменена. */
  confirm(id: string, paymentId: string): Promise<boolean>;
}

/** Не чаще раза в столько спрашиваем Kaspi о счёте, когда клиент ждёт на странице. */
const REFRESH_EVERY_MS = 3_000;
/** Уведомление без подписи — повод сверить счёт, но не чаще раза в столько. */
const NUDGE_EVERY_MS = 1_000;

/** Ответ Kaspi о попытке, уже применённый к ней: итог и стала ли она оплаченной сейчас. */
type Answer = { outcome: KaspiOutcome; paid: boolean };

const dealTarget = (invoice: DealInvoice): PaymentTarget => ({ kind: "deal_invoice", id: invoice.id });
const dealComment = (invoice: DealInvoice) => payComment(invoice.label);

/**
 * Оплата через Kaspi Pay: счёт в приложение Kaspi по номеру телефона или QR-код. Оплату подтверждает
 * вебхук kaspi-pos-automation, а если он не дошёл — сверка статуса (страница клиента и фоновый проход).
 * Ручная смена статуса сотрудником остаётся запасным путём.
 */
export class KaspiPaymentsService {
  constructor(
    private readonly invoices: PaymentInvoiceRepository,
    private readonly orders: OrderRepository,
    private readonly gifts: GiftCardRepository,
    private readonly ordersService: OrdersService,
    private readonly giftsService: GiftsService,
    private readonly kaspi: KaspiGateway,
    /** Оплата через Kaspi включена в «Интеграциях». */
    private readonly enabled: () => Promise<boolean>,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly logger: Logger,
    /** Счета из чата (цель deal_invoice); не подключены — такие попытки оплаты считаются ошибкой. */
    private readonly dealInvoices: KaspiDealInvoices | null = null,
    /** Пакеты ИИ-дизайнера (цель ai_pack); не подключены — такие попытки оплаты считаются ошибкой. */
    private readonly aiPacks: KaspiAiPacks | null = null,
    /** Пакеты минут для своих видео и аудио (цель media_pack); устроены так же, как пакеты ИИ. */
    private readonly mediaPacks: KaspiAiPacks | null = null,
    /**
     * Слежка за кассиром сообщила руководителям, что Kaspi не принимает сессию (P0-2): в кассира вошли с другого
     * устройства — сессия на месте, но оплаты не пройдут. Не подключено — не учитывается.
     */
    private readonly watchDown: () => Promise<boolean> = async () => false,
    /** Оплата через внешнюю CRM (мост Sauda); не подключена или выключена — всё платится через Kaspi MyBooks. */
    private readonly external: ExternalOrderPay | null = null,
  ) {}

  /** Покупки сейчас оплачиваются через внешнюю CRM (её счёт и QR на нашей странице) — заказы, сертификаты, пакеты, счета из чата. */
  async externalOn(): Promise<boolean> {
    return !!this.external && (await this.external.active().catch(() => false));
  }

  /** Показывать ли клиенту оплату: через внешнюю CRM или через Kaspi MyBooks. */
  async canPay(): Promise<boolean> {
    return (await this.externalOn()) || this.available();
  }

  /** Есть что сверять: Kaspi MyBooks подключён или заказы платят через внешнюю CRM. */
  async reconcileOn(): Promise<boolean> {
    return (await this.available()) || this.externalOn();
  }

  /**
   * Внешняя CRM сообщила об оплате (вебхук моста, подпись уже проверена): статус спрашиваем у неё же и применяем тем же
   * путём, что ответ Kaspi. unknown — не наша попытка.
   */
  async onExternalPaid(externalId: string): Promise<"ok" | "unknown"> {
    const id = externalId.startsWith(EXTERNAL_PAY_PREFIX) ? externalId : `${EXTERNAL_PAY_PREFIX}${externalId}`;
    const invoice = await this.invoices.findByExternalId("kaspi", id);
    if (!invoice) return "unknown";
    await this.refresh(invoice);
    return "ok";
  }

  /** Показывать ли клиенту оплату через Kaspi: включена, кассир подключён и Kaspi не отверг его сессию. */
  async available(): Promise<boolean> {
    if (!(await this.enabled())) return false;
    if (await this.watchDown().catch(() => false)) return false;
    return this.kaspi.connected().catch(() => false);
  }

  async payOrder(orderId: string, userId: string, input: { method: KaspiMethod; phone?: string | null }) {
    const order = await this.orders.findOwned(orderId, userId);
    if (!order) throw new OrderingError("orderNotFound");
    if (order.status !== "pending_payment" || order.isFree) throw new OrderingError("notPayable");
    const ext: ExternalSale | null = (await this.externalOn()) ? { kind: "order", orderId: order.id } : null;
    return this.issue({ kind: "order", id: order.id }, order.amount, `MyBooks №${order.number}`, input, ext);
  }

  async payGift(token: string, input: { method: KaspiMethod; phone?: string | null }) {
    const gift = await this.gifts.findByToken(token);
    if (!gift) throw new OrderingError("giftNotFound");
    if (gift.status !== "pending_payment") throw new OrderingError("notPayable");
    const g = gift.snapshot();
    const ext: ExternalSale | null = (await this.externalOn()) ? { kind: "gift", id: gift.id, number: g.number, buyer: { userId: g.buyerUserId, phone: g.buyerPhone, name: g.buyerName } } : null;
    return this.issue({ kind: "gift", id: gift.id }, gift.amount, `MyBooks G${gift.number}`, input, ext);
  }

  /** Пакет запросов к ИИ-дизайнеру: платит сам покупатель (вошедший клиент), комментарий «MyBooks A<n>». */
  async payAiPack(purchaseId: string, userId: string, input: { method: KaspiMethod; phone?: string | null }) {
    const purchase = await this.packs().find(purchaseId);
    if (!purchase || purchase.userId !== userId) throw new OrderingError("invoiceNotFound");
    if (purchase.status !== "pending_payment") throw new OrderingError("notPayable");
    return this.issue({ kind: "ai_pack", id: purchase.id }, purchase.amount, `MyBooks A${purchase.number}`, input, await this.packSale("ai_pack", purchase));
  }

  /** Пакет минут для своих видео и аудио в книге: платит сам покупатель, комментарий «MyBooks M<n>». */
  async payMediaPack(purchaseId: string, userId: string, input: { method: KaspiMethod; phone?: string | null }) {
    const purchase = await this.media().find(purchaseId);
    if (!purchase || purchase.userId !== userId) throw new OrderingError("invoiceNotFound");
    if (purchase.status !== "pending_payment") throw new OrderingError("notPayable");
    return this.issue({ kind: "media_pack", id: purchase.id }, purchase.amount, `MyBooks M${purchase.number}`, input, await this.packSale("media_pack", purchase));
  }

  /**
   * Оплата счёта из чата по ссылке /pay/<token>: сумма — сумма счёта, комментарий «MyBooks P<n>». Номер для счёта
   * в Kaspi клиент может ввести свой; не ввёл — берём номер WhatsApp-чата из счёта (клиент видит его только с маской).
   */
  async payDealInvoice(token: string, input: { method: KaspiMethod; phone?: string | null }) {
    const invoice = await this.deals().repo.findByToken(token);
    if (!invoice) throw new OrderingError("invoiceNotFound");
    await this.assertPayable(invoice);
    const phone = input.method === "invoice" ? input.phone?.trim() || invoice.snapshot().phone : null;
    return this.issue(dealTarget(invoice), invoice.amount, dealComment(invoice), { method: input.method, phone }, await this.dealSale(invoice));
  }

  /** Счёт Kaspi на номер клиента сразу при выпуске счёта из CRM (номер WhatsApp-чата подставляет сервер). */
  async pushDealInvoice(invoiceId: string, phone: string) {
    const invoice = await this.deals().repo.findById(invoiceId);
    if (!invoice) throw new OrderingError("invoiceNotFound");
    await this.assertPayable(invoice);
    return this.issue(dealTarget(invoice), invoice.amount, dealComment(invoice), { method: "invoice", phone }, await this.dealSale(invoice));
  }

  /** Пакет ИИ или минут: продажа во внешней CRM на покупателя (вошедший клиент); внешняя оплата выключена — null. */
  private async packSale(kind: "ai_pack" | "media_pack", purchase: { id: string; userId: string; number: number }): Promise<ExternalSale | null> {
    return (await this.externalOn()) ? { kind, id: purchase.id, number: purchase.number, buyer: { userId: purchase.userId, phone: null, name: "" } } : null;
  }

  /** Счёт из чата: счёт внешней CRM на парную ей сделку; внешняя оплата выключена — null. */
  private async dealSale(invoice: DealInvoice): Promise<ExternalSale | null> {
    if (!(await this.externalOn())) return null;
    const s = invoice.snapshot();
    return { kind: "deal_invoice", dealId: s.dealId, purpose: s.purpose };
  }

  /** Текущий счёт для страницы оплаты: ждущий или только что оплаченный (истёкший и отменённый — уже не нужен). */
  async current(target: PaymentTarget): Promise<PaymentInvoice | null> {
    const invoice = await this.invoices.latestFor(target);
    return invoice && (invoice.status === "paid" || invoice.isOpen(this.clock.now())) ? invoice : null;
  }

  /** Счёт для страницы оплаты; ждущий счёт заодно сверяется с Kaspi (не чаще раза в 3 секунды). */
  async status(invoiceId: string, owner: InvoiceOwner): Promise<PaymentInvoice> {
    const invoice = await this.owned(invoiceId, owner);
    if (invoice.status !== "pending" || this.clock.now().getTime() - invoice.updatedAt.getTime() < REFRESH_EVERY_MS) return invoice;
    await this.refresh(invoice).catch((err) => this.logger.warn("сверка счёта не удалась", { invoiceId, error: String(err) }));
    return (await this.invoices.findById(invoiceId)) ?? invoice;
  }

  /** Клиент передумал: счёт в Kaspi отменяется (QR отменить нельзя — он просто истечёт). */
  async cancel(invoiceId: string, owner: InvoiceOwner): Promise<void> {
    const invoice = await this.owned(invoiceId, owner);
    await this.close(invoice);
  }

  /** Заказ отменён (счёт из чата закрыт): открытые счета по нему закрываем, чтобы клиент не оплатил отменённое. */
  async cancelOpenFor(target: PaymentTarget): Promise<void> {
    const invoice = await this.invoices.latestFor(target);
    if (invoice?.isOpen(this.clock.now())) await this.close(invoice);
  }

  /**
   * Вебхук kaspi-pos-automation. С верной подписью событие применяется как есть. Без неё (секрет в webhooks.json сервиса
   * не задан) уведомлению не верим, а сверяем счёт с Kaspi сами — так вебхук работает без общего секрета.
   * unknown — не наш счёт.
   */
  async onWebhook(hook: KaspiWebhook, signed: boolean): Promise<"ok" | "unknown"> {
    const invoice = await this.invoices.findByExternalId("kaspi", hook.externalId);
    if (!invoice) return "unknown";
    if (signed && hook.event !== "payment.lost") await this.settle(invoice, webhookOutcome(hook), hook.status, hook.amount);
    // «Статус потерян» (сессия кассира вытеснена) или уведомление без подписи: спрашиваем Kaspi сами.
    else if (signed || this.clock.now().getTime() - invoice.updatedAt.getTime() >= NUDGE_EVERY_MS) await this.refresh(invoice);
    return "ok";
  }

  /**
   * Сверка с Kaspi счетов, созданных за последние windowMs: проводит оплаты, о которых не дошёл вебхук
   * (в том числе подтверждённые после того, как мы закрыли счёт по сроку), и закрывает истёкшие.
   */
  async reconcile(windowMs: number, limit = 200): Promise<{ checked: number; paid: number }> {
    const now = this.clock.now();
    const due = await this.invoices.toReconcile(new Date(now.getTime() - windowMs), limit);
    // Kaspi MyBooks выключен — сверяем только попытки во внешней CRM (оплата заказов через мост).
    const kaspiOn = await this.available();
    let paid = 0;
    for (const invoice of due) {
      if (!kaspiOn && !isExternal(invoice)) continue;
      try {
        const answer = await this.ask(invoice);
        if (answer?.paid) paid++;
        // Попытку оплаты счёта из чата закрываем по сроку, только если Kaspi ответил о ней (подтвердил, что не оплачено).
        if (!answer && invoice.target.kind === "deal_invoice") continue;
        const fresh = await this.invoices.findById(invoice.id);
        if (fresh?.status === "pending" && !fresh.isOpen(this.clock.now())) await this.expire(fresh.id);
      } catch (err) {
        this.logger.warn("сверка счёта Kaspi не удалась", { invoiceId: invoice.id, error: String(err) });
      }
    }
    return { checked: due.length, paid };
  }

  /**
   * Долгая сверка счетов из чата (раз в 15 минут, весь срок счёта): попытки оплаты в Kaspi — ждущие, истёкшие и
   * отменённые за windowMs. Каждую сперва сверяем с Kaspi: оплата, пришедшая после закрытия, проводится (счёт из чата
   * решает, засчитать её или «нужен возврат»). Счёт из чата закрыт (отменён, истёк, оплачен другим способом, по сделке
   * заказ) — его ждущие попытки отменяются, но только если Kaspi подтвердил, что они не оплачены.
   */
  async reconcileDealInvoices(windowMs: number, limit = 200): Promise<{ checked: number; paid: number; closed: number }> {
    const due = await this.invoices.dealInvoiceAttempts(new Date(this.clock.now().getTime() - windowMs), limit);
    let paid = 0;
    let closed = 0;
    for (const attempt of due) {
      try {
        const answer = await this.ask(attempt);
        if (answer?.paid) paid++;
        // Kaspi не ответил о попытке — не трогаем её: она остаётся в сверке.
        if (!answer) continue;
        const fresh = await this.invoices.findById(attempt.id);
        if (fresh?.status !== "pending") continue;
        const invoice = await this.deals().repo.findById(fresh.target.id);
        if (!invoice || !(await this.payable(invoice))) {
          // Kaspi только что ответил, что попытка ждёт (не оплачена), — второй раз не спрашиваем.
          if ((await this.closeChecked(fresh, true)) === "closed") closed++;
        } else if (!fresh.isOpen(this.clock.now())) await this.expire(fresh.id);
      } catch (err) {
        this.logger.warn("сверка счёта Kaspi по счёту из чата не удалась", { invoiceId: attempt.id, error: String(err) });
      }
    }
    return { checked: due.length, paid, closed };
  }

  // ─── внутреннее ──────────────────────────────────────────────────────────

  /** Куда спрашивать о попытке: во внешнюю CRM (префикс ext:) или в kaspi-pos. */
  private gateway(invoice: PaymentInvoice): Pick<KaspiGateway, "details" | "cancel"> {
    if (!isExternal(invoice)) return this.kaspi;
    if (!this.external) throw new OrderingError("kaspiUnavailable");
    return this.external;
  }

  private deals(): KaspiDealInvoices {
    if (!this.dealInvoices) throw new OrderingError("invoiceNotFound");
    return this.dealInvoices;
  }

  private packs(): KaspiAiPacks {
    if (!this.aiPacks) throw new OrderingError("invoiceNotFound");
    return this.aiPacks;
  }

  private media(): KaspiAiPacks {
    if (!this.mediaPacks) throw new OrderingError("invoiceNotFound");
    return this.mediaPacks;
  }

  /** Счёт из чата можно оплатить: ждёт оплаты, не истёк, сделка есть и по ней ещё нет заказа. */
  /**
   * Вид оплаты клиента по операциям кассы с момента since (из истории Kaspi, только чтение): id операции → форма оплаты
   * (Kaspi Gold, Kaspi Рассрочка, Kaspi Red). Смотрит сегодня и вчера, листая по 10 операций, пока не дойдёт до since.
   * Касса общая с другим сайтом — чужие операции просто не совпадут ни с одним нашим платежом.
   */
  async payFormsSince(since: Date, maxPages = 10): Promise<Record<string, string>> {
    if (!(await this.kaspi.connected())) return {};
    const out: Record<string, string> = {};
    for (const period of [2, 1] as const) {
      let after: string | null = null;
      for (let page = 0; page < maxPages; page++) {
        const ops = await this.kaspi.history(period, after);
        for (const op of ops) {
          const form = op.type === 0 ? kaspiPayForm(op.source) : null;
          if (form) out[op.id] = form;
        }
        const last = ops.at(-1);
        if (ops.length < 10 || !last || (last.at && last.at < since)) break;
        after = last.regDate;
      }
    }
    return out;
  }

  private async payable(invoice: DealInvoice) {
    if (!invoice.isPayable(this.clock.now())) return false;
    const deal = await this.deals().sales.deal(invoice.dealId);
    return !!deal && !deal.orderId;
  }

  private async assertPayable(invoice: DealInvoice) {
    if (!(await this.payable(invoice))) throw new OrderingError("notPayable");
  }

  private async issue(target: PaymentTarget, amount: number, comment: string, input: { method: KaspiMethod; phone?: string | null }, sale: ExternalSale | null = null): Promise<PaymentInvoice> {
    const external = !!sale;
    const phone = input.method === "invoice" ? kaspiPhone(input.phone) : null;
    if (input.method === "invoice" && !phone) throw new OrderingError("phoneInvalid");
    if (!external && !(await this.available())) throw new OrderingError("kaspiNotConnected");
    const now = this.clock.now();
    const last = await this.invoices.latestFor(target);
    if (last?.isOpen(now)) {
      // Повторное нажатие — тот же счёт. Другой способ или номер — прежний счёт отменяем, чтобы не оплатили дважды.
      if (last.method === input.method && last.phone === phone && last.amount === amount && isExternal(last) === external) return last;
      if (target.kind === "deal_invoice") {
        // Счёт из чата: прежнюю попытку — только после ответа Kaspi. Оплачена — новый счёт не нужен; Kaspi молчит —
        // второй счёт не выставляем (иначе клиент может оплатить оба).
        const closed = await this.closeChecked(last);
        if (closed === "paid") throw new OrderingError("notPayable");
        if (closed === "unknown") throw new OrderingError("kaspiUnavailable");
      } else await this.close(last);
    }
    const view = sale
        ? await this.externalIssue({ sale, amount, method: input.method, phone, comment })
        : input.method === "invoice"
          ? await this.kaspi.createInvoice(phone!, amount, comment)
          : await this.kaspi.createQr(amount);
    if (external && !view.externalId.startsWith(EXTERNAL_PAY_PREFIX)) throw new OrderingError("paymentRule", "внешняя попытка оплаты без префикса");
    const invoice = PaymentInvoice.issue(
      this.invoices.nextId(),
      { provider: "kaspi", target, method: input.method, externalId: view.externalId, phone, amount, checkoutUrl: view.checkoutUrl, qrToken: view.qrToken, expiresAt: view.expiresAt, providerStatus: view.status || null },
      now,
    );
    await this.invoices.add(invoice);
    return invoice;
  }

  /** Счёт внешней CRM; её отказ клиенту — как недоступный Kaspi (понятный текст), причина — в журнал. */
  private async externalIssue(input: Parameters<ExternalOrderPay["issue"]>[0]) {
    try {
      return await this.external!.issue(input);
    } catch (err) {
      if (err instanceof OrderingError) throw err;
      this.logger.error("счёт внешней CRM не выставлен", err, { sale: input.sale, amount: input.amount, method: input.method });
      throw new OrderingError("kaspiUnavailable");
    }
  }

  private async owned(invoiceId: string, owner: InvoiceOwner): Promise<PaymentInvoice> {
    const invoice = await this.invoices.findById(invoiceId);
    if (!invoice) throw new OrderingError("invoiceNotFound");
    if (!(await this.ownedBy(invoice.target, owner))) throw new OrderingError("invoiceNotFound");
    return invoice;
  }

  /** Владелец попытки оплаты: заказ — его клиент, сертификат и счёт из чата — держатель секретной ссылки. */
  private async ownedBy(target: PaymentTarget, owner: InvoiceOwner): Promise<boolean> {
    switch (target.kind) {
      case "order":
        return "userId" in owner && !!(await this.orders.findOwned(target.id, owner.userId));
      case "gift":
        return "giftToken" in owner && (await this.gifts.findById(target.id))?.token === owner.giftToken;
      case "deal_invoice":
        return "dealInvoiceToken" in owner && (await this.deals().repo.findById(target.id))?.token === owner.dealInvoiceToken;
      case "ai_pack":
        return "userId" in owner && (await this.packs().find(target.id))?.userId === owner.userId;
      case "media_pack":
        return "userId" in owner && (await this.media().find(target.id))?.userId === owner.userId;
      default:
        return unknownTarget(target);
    }
  }

  /** Спросить Kaspi о счёте и применить ответ. true — счёт стал оплаченным. */
  private async refresh(invoice: PaymentInvoice): Promise<boolean> {
    return (await this.ask(invoice))?.paid ?? false;
  }

  /** Спросить Kaspi о попытке и применить ответ; null — Kaspi о ней ничего не сообщил. */
  private async ask(invoice: PaymentInvoice): Promise<Answer | null> {
    const view = await this.gateway(invoice).details(invoice.externalId, invoice.method);
    if (!view) return null;
    const outcome = kaspiOutcome(view.status);
    return { outcome, paid: await this.settle(invoice, outcome, view.status, view.amount, view) };
  }

  /** Новый статус счёта и, если он оплачен, подтверждение заказа, сертификата или счёта из чата — в одной транзакции. */
  private async settle(attempt: PaymentInvoice, outcome: KaspiOutcome, providerStatus: string, amount: number | null, details?: KaspiPaymentView): Promise<boolean> {
    return this.uow.run(async () => {
      // Счёт из чата блокируется первым — один порядок для всех путей (deal_invoices → payment_invoices → crm_deals):
      // ручное подтверждение и CloudPayments тоже начинают со счёта, встречные транзакции не ждут друг друга по кругу.
      if (attempt.target.kind === "deal_invoice") await this.deals().repo.lockById(attempt.target.id);
      const invoice = await this.invoices.lockById(attempt.id);
      if (!invoice) return false;
      const now = this.clock.now();
      if (details) invoice.refreshDetails(details, now);
      if (outcome === "paid" && !invoice.matchesAmount(amount)) {
        // Сумма не сходится — платёж не засчитываем, разбирается сотрудник.
        this.logger.error("сумма оплаты Kaspi не совпадает со счётом", undefined, { invoiceId: invoice.id, target: invoice.target, expected: invoice.amount, got: amount });
        invoice.apply("failed", `AmountMismatch:${amount}`, now);
        await this.invoices.save(invoice);
        return false;
      }
      const paid = invoice.apply(outcome, providerStatus, now);
      await this.invoices.save(invoice);
      if (paid) await this.confirmTarget(invoice);
      return paid;
    });
  }

  private async confirmTarget(invoice: PaymentInvoice) {
    const actor = systemActor("kaspi");
    const paymentId = `kaspi:${invoice.externalId}`;
    const { target } = invoice;
    switch (target.kind) {
      case "gift": {
        const gift = await this.gifts.findById(target.id);
        if (gift?.status === "pending_payment") await this.giftsService.confirmPayment(gift.id, paymentId, actor);
        else this.logger.warn("оплата Kaspi пришла по уже закрытому сертификату — нужен возврат", { giftId: target.id, externalId: invoice.externalId });
        return;
      }
      case "order":
        // Клиент оплатил второй счёт или отменённый заказ: деньги пришли, заказ не трогаем — сотрудник делает возврат.
        await this.ordersService.acceptProviderPayment({ orderId: target.id, paymentId, provider: "Kaspi", operationId: invoice.externalId, amount: invoice.amount }, actor);
        return;
      case "deal_invoice": {
        // Ключ — операция Kaspi: повтор ничего не делает, оплата закрытого счёта — «нужен возврат или зачёт» (решает счёт).
        const result = await this.deals().service.confirmOnline({ invoiceId: target.id, method: "kaspi", ref: invoice.externalId, amount: invoice.amount });
        if (result === "unknown" || result === "mismatch") this.logger.error("оплата Kaspi по счёту из чата не засчитана", undefined, { dealInvoiceId: target.id, externalId: invoice.externalId, result });
        return;
      }
      case "ai_pack":
        if (!(await this.packs().confirm(target.id, paymentId))) this.logger.warn("оплата Kaspi пришла по уже закрытой покупке пакета ИИ — нужен возврат", { purchaseId: target.id, externalId: invoice.externalId });
        return;
      case "media_pack":
        if (!(await this.media().confirm(target.id, paymentId))) this.logger.warn("оплата Kaspi пришла по уже закрытой покупке минут видео — нужен возврат", { purchaseId: target.id, externalId: invoice.externalId });
        return;
      default:
        unknownTarget(target);
    }
  }

  private async close(invoice: PaymentInvoice) {
    if (invoice.target.kind === "deal_invoice") {
      await this.closeChecked(invoice);
      return;
    }
    if (invoice.method === "invoice" || isExternal(invoice)) await this.gateway(invoice).cancel(invoice.externalId).catch((err) => this.logger.warn("не удалось отменить счёт в Kaspi", { externalId: invoice.externalId, error: String(err) }));
    await this.uow.run(async () => {
      const fresh = await this.invoices.lockById(invoice.id);
      if (!fresh) return;
      fresh.cancel(this.clock.now());
      await this.invoices.save(fresh);
    });
  }

  /**
   * Закрыть попытку оплаты счёта из чата: сначала спросить Kaspi и отменить только то, что Kaspi подтвердил
   * неоплаченным, — иначе оплата, прошедшая в эту секунду, потерялась бы. paid — попытка оказалась оплаченной;
   * unknown — Kaspi не ответил или не отменил счёт: попытка остаётся ждущей и в сверке. Сеть — вне транзакции.
   * asked — Kaspi уже спросили в этом проходе (и он ответил «не оплачено»).
   */
  private async closeChecked(attempt: PaymentInvoice, asked = false): Promise<"closed" | "paid" | "unknown"> {
    try {
      if (!asked && !(await this.ask(attempt))) return "unknown";
    } catch (err) {
      this.logger.warn("сверка счёта Kaspi перед отменой не удалась", { invoiceId: attempt.id, error: String(err) });
      return "unknown";
    }
    const fresh = await this.invoices.findById(attempt.id);
    if (!fresh) return "unknown";
    if (fresh.status === "paid") return "paid";
    // Kaspi сам закрыл попытку (отказ, отмена, истечение) — отменять нечего.
    if (fresh.status !== "pending") return "closed";
    if (fresh.method === "invoice" || isExternal(fresh)) {
      try {
        await this.gateway(fresh).cancel(fresh.externalId);
      } catch (err) {
        this.logger.warn("не удалось отменить счёт в Kaspi", { externalId: fresh.externalId, error: String(err) });
        return "unknown";
      }
    }
    // QR отменить в Kaspi нельзя: он истечёт сам, а поздняя оплата найдётся долгой сверкой (она смотрит и отменённые).
    const done = await this.uow.run(async () => {
      if (fresh.target.kind === "deal_invoice") await this.deals().repo.lockById(fresh.target.id);
      const locked = await this.invoices.lockById(fresh.id);
      if (!locked || locked.status !== "pending") return locked?.status === "paid" ? ("paid" as const) : ("closed" as const);
      locked.cancel(this.clock.now());
      await this.invoices.save(locked);
      return "closed" as const;
    });
    return done;
  }

  private async expire(invoiceId: string) {
    await this.uow.run(async () => {
      const fresh = await this.invoices.lockById(invoiceId);
      if (!fresh) return;
      fresh.expire(this.clock.now());
      await this.invoices.save(fresh);
    });
  }
}

const isExternal = (invoice: PaymentInvoice) => invoice.externalId.startsWith(EXTERNAL_PAY_PREFIX);

/** Цель оплаты, которой нет в PaymentTarget (испорченная строка в базе): ошибка, а не «как заказ». */
function unknownTarget(target: never): never {
  throw new OrderingError("paymentRule", `Неизвестная цель оплаты Kaspi: ${JSON.stringify(target)}`);
}

function webhookOutcome(hook: KaspiWebhook): KaspiOutcome {
  if (hook.event === "payment.success") return "paid";
  if (hook.event === "payment.expired") return "expired";
  return kaspiOutcome(hook.status) === "cancelled" ? "cancelled" : "failed";
}
