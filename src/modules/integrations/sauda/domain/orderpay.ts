/**
 * Оплата заказа MyBooks счётом Sauda (сценарий 2): страница оплаты — MyBooks, счёт и попытка — Sauda. Попытка в
 * журнале счетов MyBooks хранится с externalId «ext:<id счёта Sauda>» — тот же префикс у контекста «Заказы»
 * (EXTERNAL_PAY_PREFIX; модули не импортируют друг друга, совпадение проверяет тест).
 */
export const EXTERNAL_PAY_PREFIX = "ext:";

export const isExternalPayRef = (ref: string | null | undefined) => !!ref && ref.startsWith(EXTERNAL_PAY_PREFIX);

export const externalPayId = (saudaInvoiceId: string) => `${EXTERNAL_PAY_PREFIX}${saudaInvoiceId}`;

/** id счёта Sauda из externalId попытки; чужой externalId — null. */
export function saudaInvoiceOf(externalId: string): string | null {
  return isExternalPayRef(externalId) ? externalId.slice(EXTERNAL_PAY_PREFIX.length) || null : null;
}

/** Способ оплаты страницы MyBooks → способ попытки Sauda. */
export const saudaAttemptMethod = (method: "invoice" | "qr") => (method === "invoice" ? "kaspi_phone" : "kaspi_qr");

/**
 * Статус счёта или попытки Sauda → статус в словаре Kaspi, который понимает страница оплаты MyBooks (kaspiOutcome):
 * paid / cancelled / expired / failed; остальное — ждёт.
 */
export function kaspiStatusOf(status: string): string {
  switch (status) {
    case "paid":
      return "paid";
    case "cancelled":
      return "cancelled";
    case "expired":
      return "expired";
    case "failed":
      return "failed";
    default:
      return "pending";
  }
}
