import { randomUUID } from "node:crypto";
import { externalPayId, kaspiStatusOf, saudaAttemptMethod, saudaInvoiceOf } from "../domain/orderpay";
import { fromTiyn, toTiyn } from "../domain/mapping";
import { e164 } from "../domain/records";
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

/**
 * Сценарий 2, постоплата: счёт заказа выставляет Sauda (POST /invoices на заказ Sauda + попытка Kaspi), страница
 * MyBooks показывает её QR и ссылку. Оплату подтверждает вебхук payment.received (или сверка счёта) — заказ
 * отмечается оплаченным тем же путём, что ответ Kaspi. Выключено (sauda.enabled или sauda.orderPay) — всё как раньше.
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

  async issue(input: { orderId: string; amount: number; method: "invoice" | "qr"; phone: string | null }): Promise<PayView> {
    const order = await this.records.order(input.orderId);
    if (!order) throw new SaudaApiError(404, "bridge.order_missing", "заказ MyBooks не найден");
    // Заказ в Sauda мог ещё не доехать очередью — заводим его сейчас (тот же код, что у очереди: пара и повтор безопасны).
    const saudaOrderId = await this.pusher.ensureOrder(order.id, `pay:${randomUUID()}`);
    if (!saudaOrderId) throw new SaudaApiError(409, "bridge.order_not_synced", "заказ не удалось завести в Sauda");
    const method = saudaAttemptMethod(input.method);
    // Каждое нажатие — новый ключ: повтор того же нажатия MyBooks отсекает сам (возвращает открытую попытку).
    const invoice = await this.api.createInvoice(
      { target: { type: "order", id: saudaOrderId }, purpose: order.prepaidAmount > 0 ? "remainder" : "full", amount: toTiyn(input.amount), allowedMethods: [method], onOpen: "replace" },
      `mybooks:pay:${randomUUID()}`,
    );
    const phone = input.method === "invoice" ? e164(input.phone) : null;
    const attempt = await this.api.createAttempt(invoice.id, phone ? { method, phone } : { method }, `mybooks:pay:${invoice.id}:attempt`);
    return {
      externalId: externalPayId(invoice.id),
      status: kaspiStatusOf(attempt.status),
      amount: fromTiyn(attempt.amount || invoice.amount),
      checkoutUrl: attempt.url ?? invoice.payUrl ?? null,
      qrToken: attempt.qrPayload,
      expiresAt: date(attempt.expiresAt ?? invoice.expiresAt),
    };
  }

  async details(externalId: string): Promise<PayView | null> {
    const id = saudaInvoiceOf(externalId);
    if (!id) return null;
    const invoice = await this.api.getInvoice(id);
    if (!invoice) return null;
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
