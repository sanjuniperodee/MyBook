import { normalizePhone } from "@/shared/domain/phone";
import { fromZonedTime } from "@/shared/domain/time";

/**
 * Протокол kaspi-pos-automation (github.com/tapter-dev/kaspi-pos-automation): статусы Kaspi Pay, вебхуки
 * и ответы о счёте. Чистые функции — сеть и подпись в infrastructure/payments.
 */

/** Чем платит клиент: счёт в приложение Kaspi по номеру телефона или QR-код. */
export type KaspiMethod = "invoice" | "qr";

/** Итог платежа в нашем словаре: платёж прошёл, отклонён, отменён клиентом, истёк или ещё ждёт. */
export type KaspiOutcome = "paid" | "failed" | "cancelled" | "expired" | "pending";

const PAID = new Set(["processed", "paid", "success", "succeeded"]);
const CANCELLED = new Set(["cancelledbyuser", "cancelledbyexternalsource", "remotepaymentcanceled", "cancelled", "canceled"]);
const EXPIRED = new Set(["expired", "qrtokendiscarded", "qertokendiscarded", "sessionexpired"]);
const FAILED = new Set(["notconfirmedbyuser", "processingfailed", "rejected", "insufficientfunds", "insufficientfundserror", "error", "remotepaymentrejected", "failed"]);

/** Статус Kaspi («Processed», «RemotePaymentCanceled»…) → итог. Незнакомый статус — платёж ещё ждёт. */
export function kaspiOutcome(status: string | null | undefined): KaspiOutcome {
  const s = String(status ?? "").trim().toLowerCase();
  if (PAID.has(s)) return "paid";
  if (CANCELLED.has(s)) return "cancelled";
  if (EXPIRED.has(s)) return "expired";
  if (FAILED.has(s)) return "failed";
  return "pending";
}

/** Номер для счёта Kaspi: казахстанский мобильный (коды 70x, 747, 75x, 76x, 77x; городские 71x–72x не подходят). null — номер не подходит. */
export function kaspiPhone(raw: string | null | undefined): string | null {
  const d = normalizePhone(raw);
  return /^7(?:70\d|747|7[567]\d)\d{7}$/.test(d) ? d : null;
}

/**
 * Префикс externalId попыток оплаты заказа во внешней CRM (мост Sauda): по нему сверка и отмена идут туда, а не в
 * kaspi-pos; с ним же операция попадает в журнал денег заказа (order_payments.external_ref).
 */
export const EXTERNAL_PAY_PREFIX = "ext:";

/** Что известно о платеже из ответа kaspi-pos (создание, детали счёта, статус QR) или из вебхука. */
export interface KaspiPaymentView {
  externalId: string;
  status: string;
  amount: number | null;
  /** Ссылка на оплату или чек (QR — ссылка pay.kaspi.kz, счёт — чек). */
  checkoutUrl: string | null;
  /** Содержимое QR-кода (ссылка на оплату). */
  qrToken: string | null;
  expiresAt: Date | null;
}

const record = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

function text(...values: unknown[]): string | null {
  for (const v of values) {
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return null;
}

function money(...values: unknown[]): number | null {
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim()) {
      const n = Number(v.replace(/[^\d.,-]/g, "").replace(",", "."));
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

/**
 * Даты Kaspi приходят без зоны («2026-10-13T12:05:00») — это время Kaspi, то есть Казахстана (Алматы, UTC+5),
 * а не пояс магазина: часы банка не зависят от TZ нашего сервера.
 */
const KASPI_TIME_ZONE = "Asia/Almaty";

function kaspiDate(raw: string | null): Date | null {
  if (!raw) return null;
  const d = fromZonedTime(raw, KASPI_TIME_ZONE);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Ответ kaspi-pos: `{ StatusCode, Data: { Id | QrOperationId, Status, Amount, ReceiptUrl, QrToken, ExpireDate } }`
 * (у разных версий поля в разном регистре). null — в ответе нет идентификатора платежа.
 */
export function parseKaspiPayment(body: unknown, fallbackId?: string): KaspiPaymentView | null {
  const root = record(body);
  const data = record(root?.Data) ?? record(root?.data) ?? root;
  if (!data) return null;
  const externalId = text(data.Id, data.id, data.QrOperationId, data.qrOperationId, data.OperationId, data.operationId, root?.paymentId) ?? fallbackId ?? null;
  if (!externalId) return null;
  const qrToken = text(data.QrToken, data.qrToken);
  return {
    externalId,
    status: text(data.Status, data.status) ?? "",
    amount: money(data.Amount, data.amount, data.TotalAmount, data.totalAmount),
    checkoutUrl: text(qrToken, data.PaymentUrl, data.paymentUrl, data.ReceiptUrl, data.receiptUrl, data.CheckoutUrl, data.checkoutUrl),
    qrToken,
    expiresAt: kaspiDate(text(data.ExpireDate, data.expireDate, data.ExpiresAt, data.expiresAt)),
  };
}

/** `StatusCode` отказа «Клиент не найден»: на этот номер Kaspi счёт не выставит, сколько ни повторяй. */
export const KASPI_NO_CLIENT = 990000029;

/** Ошибка создания платежа в kaspi-pos: `StatusCode` не 0. */
export function kaspiStatusCode(body: unknown): number {
  const root = record(body);
  return Number(root?.StatusCode ?? root?.statusCode ?? 0);
}

export interface KaspiWebhook {
  event: "payment.success" | "payment.failed" | "payment.expired" | "payment.lost";
  externalId: string;
  method: KaspiMethod;
  status: string;
  amount: number | null;
}

const EVENTS = new Set<KaspiWebhook["event"]>(["payment.success", "payment.failed", "payment.expired", "payment.lost"]);

/** Тело вебхука kaspi-pos: `{ event, paymentId, type, status, amount, … }`. null — не наш формат. */
export function parseKaspiWebhook(body: unknown): KaspiWebhook | null {
  const root = record(body);
  const event = String(root?.event ?? "") as KaspiWebhook["event"];
  const externalId = text(root?.paymentId);
  if (!root || !EVENTS.has(event) || !externalId) return null;
  return { event, externalId, method: root.type === "qr" ? "qr" : "invoice", status: text(root.status) ?? "", amount: money(root.amount) };
}

/** Операция из истории кассы Kaspi: продажа или возврат, вид оплаты клиента (GOLD, LOAN — рассрочка, RED) и время. */
export interface KaspiHistoryOp {
  id: string;
  /** 0 — продажа; другое (возврат и т. п.) — не оплата. */
  type: number;
  /** SourceType: GOLD, LOAN, RED… */
  source: string | null;
  /** Время операции как его прислал Kaspi (OrderRegDate) — им же листается история. */
  regDate: string;
  at: Date | null;
}

/**
 * Страница истории кассы (`/api/history/operations`): `{ Data: { DailySets: [{ Operations: [...] }] } }`, свежие — первыми,
 * по 10 операций. Пусто — нет операций или не наш формат.
 */
export function parseKaspiHistory(body: unknown): KaspiHistoryOp[] {
  const data = record(record(body)?.Data);
  const sets = Array.isArray(data?.DailySets) ? data.DailySets : [];
  const out: KaspiHistoryOp[] = [];
  for (const set of sets) {
    const ops = record(set)?.Operations;
    for (const raw of Array.isArray(ops) ? ops : []) {
      const op = record(raw);
      const id = text(op?.Id);
      const regDate = text(op?.OrderRegDate);
      if (!op || !id || !regDate) continue;
      const withZone = /(?:Z|[+-]\d\d:\d\d)$/.test(regDate);
      const at = withZone ? new Date(regDate) : kaspiDate(regDate);
      out.push({ id, type: Number(op.OperationType ?? 0), source: text(op.SourceType), regDate, at: at && !Number.isNaN(at.getTime()) ? at : null });
    }
  }
  return out;
}
