/**
 * Сверка «цифры сходятся» (план, «Архитектура параллельной работы» п. 6): суммы платежей по дням и формам оплаты,
 * число сделок по этапам, заказы по статусам и суммам. Обе стороны приводятся к одним ключам и тиынам, расхождения —
 * списком. Чистые функции.
 */

export interface Totals {
  /** «ГГГГ-ММ-ДД|форма Sauda» → сумма в тиынах (возвраты — минусом). */
  payments: Record<string, number>;
  /** Этап Sauda → число открытых и закрытых сделок воронки MyBooks. */
  deals: Record<string, number>;
  /** Код статуса Sauda → { число, сумма в тиынах }. */
  orders: Record<string, { count: number; total: number }>;
}

export interface Discrepancy {
  kind: "payments" | "deals" | "orders";
  key: string;
  mybooks: number;
  sauda: number;
}

const keys = (...objs: Record<string, unknown>[]) => [...new Set(objs.flatMap((o) => Object.keys(o)))].sort();

export function compareTotals(mine: Totals, theirs: Totals): Discrepancy[] {
  const out: Discrepancy[] = [];
  for (const k of keys(mine.payments, theirs.payments)) {
    const a = mine.payments[k] ?? 0;
    const b = theirs.payments[k] ?? 0;
    if (a !== b) out.push({ kind: "payments", key: k, mybooks: a, sauda: b });
  }
  for (const k of keys(mine.deals, theirs.deals)) {
    const a = mine.deals[k] ?? 0;
    const b = theirs.deals[k] ?? 0;
    if (a !== b) out.push({ kind: "deals", key: k, mybooks: a, sauda: b });
  }
  for (const k of keys(mine.orders, theirs.orders)) {
    const a = mine.orders[k] ?? { count: 0, total: 0 };
    const b = theirs.orders[k] ?? { count: 0, total: 0 };
    if (a.count !== b.count) out.push({ kind: "orders", key: `${k}|count`, mybooks: a.count, sauda: b.count });
    if (a.total !== b.total) out.push({ kind: "orders", key: `${k}|total`, mybooks: a.total, sauda: b.total });
  }
  return out;
}

/** День платежа — по Алматы (UTC+5), как в отчётах MyBooks. */
export function almatyDay(d: Date): string {
  return new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 10);
}

export const paymentKey = (paidAt: Date, form: string) => `${almatyDay(paidAt)}|${form}`;

/** Отпечаток набора расхождений: одно уведомление на одинаковую картину, новое — когда она изменилась. */
export const fingerprint = (list: Discrepancy[]) => list.map((d) => `${d.kind}:${d.key}:${d.mybooks}:${d.sauda}`).join(";");

/** Короткий текст для «Мониторинга» и уведомления (без персональных данных — только ключи и суммы). */
export function describe(list: Discrepancy[], limit = 5): string {
  const label = { payments: "платежи", deals: "сделки", orders: "заказы" } as const;
  const shown = list.slice(0, limit).map((d) => `${label[d.kind]} ${d.key}: MyBooks ${d.mybooks}, Sauda ${d.sauda}`);
  return `Расхождений с Sauda: ${list.length}. ${shown.join("; ")}${list.length > limit ? "; …" : ""}`;
}
