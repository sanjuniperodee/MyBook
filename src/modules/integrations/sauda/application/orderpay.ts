import { randomUUID } from "node:crypto";
import { externalPayId, kaspiStatusOf, saleRef, saleTitle, saudaInvoiceOf, saudaInvoicePurpose, type SaudaSaleKind } from "../domain/orderpay";
import { fromTiyn, toTiyn } from "../domain/mapping";
import { isNotFound, SaudaApiError, type SaudaApi } from "./api";
import type { MyBooksRecords, SettingsReader } from "./ports";
import type { SaudaPusher } from "./push";

/** Ответ о попытке в виде, который ждёт страница оплаты MyBooks (KaspiPaymentView контекста «Заказы»). */
export interface PayView {
  externalId: string;
  status: string;
  amount: number | null;
  checkoutUrl: string | null;
  qrToken: string | null;
  expiresAt: Date | null;
}

const date = (v: string | null | undefined) => (v ? new Date(v) : null);

/** Способы на странице счёта Sauda: QR и счёт Kaspi на номер контакта. */
const PAY_PAGE_METHODS = ["kaspi_qr", "kaspi_phone"];

/** Что оплачивается (зеркало ExternalSale контекста «Заказы» — модули не импортируют друг друга). */
export type PaySale =
  | { kind: "order"; orderId: string }
  | { kind: "deal_invoice"; dealId: string; purpose: "prepayment" | "remainder" | "full" | "custom" }
  | { kind: SaudaSaleKind; id: string; number: number; buyer: { userId: string | null; phone: string | null; name: string } };

type InvoiceTarget = { target: { type: "order" | "deal"; id: string }; purpose: string; onOpen: "replace" | "reuse" };

/**
 * Сценарий 2, постоплата: счёт выставляет Sauda (POST /invoices), страница MyBooks ведёт клиента на страницу счёта
 * Sauda (payUrl) — там QR или счёт Kaspi на номер. Заказ — счётом на его заказ Sauda; счёт из чата — на парную сделку; сертификат и пакеты — на заказ Sauda,
 * заведённый на покупателя (ensureSale). Оплату подтверждает вебхук payment.received (или сверка счёта) — покупка
 * отмечается оплаченной тем же путём, что ответ Kaspi. Выключено (sauda.enabled или sauda.orderPay) — всё как раньше.
 */
export class SaudaOrderPay {
  constructor(
    private readonly api: SaudaApi,
    private readonly pusher: SaudaPusher,
    private readonly records: Pick<MyBooksRecords, "order">,
    private readonly settings: SettingsReader,
  ) {}

  async active(): Promise<boolean> {
    const s = await this.settings();
    return s.enabled && s.orderPay && !!s.baseUrl;
  }

  async issue(input: { sale: PaySale; amount: number; method: "invoice" | "qr"; phone: string | null }): Promise<PayView> {
    const { target, purpose, onOpen } = await this.target(input.sale, input.amount);
    // Попытку Kaspi API-ключ не выпускает (в Sauda касса — только у сотрудника и у публичной страницы счёта): клиент
    // платит на странице счёта Sauda /pay/<токен>, там сам выбирает QR или счёт на номер контакта.
    // Каждое нажатие — новый ключ: повтор того же нажатия MyBooks отсекает сам (возвращает открытый счёт).
    // origin «automation»: счёт выставляет внешняя система, не сотрудник. Проверки окна сотрудника (остаток ровно «сумма
    // заказа минус его платежи», минимум предоплаты) к нему не относятся: предоплата MyBooks лежит на сделке Sauda, а не
    // на заказе, и остаток заказа MyBooks меньше суммы заказа в Sauda. Сумма всё равно не больше остатка цели.
    const invoice = await this.api.createInvoice(
      { target, purpose, amount: toTiyn(input.amount), allowedMethods: PAY_PAGE_METHODS, onOpen, origin: "automation" },
      `mybooks:pay:${randomUUID()}`,
    );
    return {
      externalId: externalPayId(invoice.id),
      status: kaspiStatusOf(invoice.status),
      amount: fromTiyn(invoice.amount),
      checkoutUrl: invoice.payUrl || null,
      qrToken: null,
      expiresAt: date(invoice.expiresAt),
    };
  }

  /** Куда в Sauda выставить счёт: заказ, сделка или заказ продажи на покупателя. */
  private async target(sale: PaySale, amount: number): Promise<InvoiceTarget> {
    switch (sale.kind) {
      case "order": {
        const order = await this.records.order(sale.orderId);
        if (!order) throw new SaudaApiError(404, "bridge.order_missing", "заказ MyBooks не найден");
        // Заказ в Sauda мог ещё не доехать очередью — заводим его сейчас (тот же код, что у очереди: пара и повтор безопасны).
        const id = await this.pusher.ensureOrder(order.id, `pay:${randomUUID()}`);
        if (!id) throw new SaudaApiError(409, "bridge.order_not_synced", "заказ не удалось завести в Sauda");
        return { target: { type: "order", id }, purpose: order.prepaidAmount > 0 ? "remainder" : "full", onOpen: "replace" };
      }
      case "deal_invoice": {
        const id = await this.pusher.ensureDeal(sale.dealId, `pay:${randomUUID()}`);
        if (!id) throw new SaudaApiError(409, "bridge.deal_not_synced", "сделку не удалось завести в Sauda");
        // Открытый счёт сделки мог выставить менеджер в Sauda — не отменяем его: та же сумма — тот же счёт, иначе 409.
        return { target: { type: "deal", id }, purpose: saudaInvoicePurpose(sale.purpose), onOpen: "reuse" };
      }
      default: {
        const id = await this.pusher.ensureSale({ ref: saleRef(sale.kind, sale.id), title: saleTitle(sale.kind, sale.number), amount, buyer: sale.buyer });
        if (!id) throw new SaudaApiError(409, "bridge.buyer_missing", "покупателя не удалось завести в Sauda — нет аккаунта и номера");
        return { target: { type: "order", id }, purpose: "full", onOpen: "replace" };
      }
    }
  }

  async details(externalId: string): Promise<PayView | null> {
    const id = saudaInvoiceOf(externalId);
    if (!id) return null;
    const invoice = await this.api.getInvoice(id);
    if (!invoice) return null;
    // Оплачен счёт на заказ Sauda — заказ из «ждёт оплаты» в «оплачен» (продажам без заказа MyBooks — только здесь).
    if (invoice.status === "paid" && invoice.target?.type === "order") await this.pusher.markOrderPaid(invoice.target.id).catch(() => undefined);
    return { externalId, status: kaspiStatusOf(invoice.status), amount: fromTiyn(invoice.amount), checkoutUrl: null, qrToken: null, expiresAt: date(invoice.expiresAt) };
  }

  async cancel(externalId: string): Promise<void> {
    const id = saudaInvoiceOf(externalId);
    if (!id) return;
    try {
      await this.api.cancelInvoice(id, `mybooks:pay:${id}:cancel`);
    } catch (err) {
      // Счёт уже закрыт в Sauda (оплачен, истёк) — отменять нечего; оплату найдёт сверка.
      if (!isNotFound(err) && !(SaudaApiError.is(err) && err.status === 409)) throw err;
    }
  }
}
