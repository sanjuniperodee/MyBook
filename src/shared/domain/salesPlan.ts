/**
 * План продаж на месяц (как столбцы «План» в таблице РНП): заявки, продажи (первые оплаты) и сумма договоров — на весь
 * отдел («*») и на каждого менеджера (id сотрудника). Хранится в настройке `sales.plan` JSON-ом
 * `{ "2026-12": { "*": { leads, sales, amount }, "<id>": { … } } }`. План на период — по дням: месячный план ÷ дней в месяце.
 * Файл без зависимостей: годится серверу (проверка формы), отчётам и интерфейсу.
 */
export interface PlanTargets {
  leads: number;
  sales: number;
  amount: number;
}
export type MonthPlan = Record<string, PlanTargets>;
export type SalesPlan = Record<string, MonthPlan>;

export const PLAN_ALL = "*";
export const planKeys = ["leads", "sales", "amount"] as const satisfies readonly (keyof PlanTargets)[];
export const planLabels: Record<keyof PlanTargets, string> = { leads: "Заявки", sales: "Продажи", amount: "Сумма договоров" };

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const int = (v: unknown) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 1_000_000_000) : 0;
};
const targets = (v: unknown): PlanTargets | null => {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const t = { leads: int(o.leads), sales: int(o.sales), amount: int(o.amount) };
  return t.leads || t.sales || t.amount ? t : null;
};

/** План из настройки: мусор и пустые цели отбрасываются. */
export function parseSalesPlan(raw: string | null | undefined): SalesPlan {
  let data: unknown;
  try {
    data = JSON.parse(raw || "{}");
  } catch {
    return {};
  }
  if (!data || typeof data !== "object") return {};
  const out: SalesPlan = {};
  for (const [month, value] of Object.entries(data as Record<string, unknown>)) {
    if (!MONTH.test(month) || !value || typeof value !== "object") continue;
    const m: MonthPlan = {};
    for (const [who, t] of Object.entries(value as Record<string, unknown>)) {
      const parsed = targets(t);
      if (parsed && who.length <= 64) m[who] = parsed;
    }
    if (Object.keys(m).length) out[month] = m;
  }
  return out;
}

const daysInMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Цели месяца для отдела или менеджера: у отдела без своей строки — сумма планов менеджеров. */
export function monthTargets(month: MonthPlan | undefined, who: string | null): PlanTargets | null {
  if (!month) return null;
  if (who) return month[who] ?? null;
  if (month[PLAN_ALL]) return month[PLAN_ALL];
  const list = Object.entries(month).filter(([k]) => k !== PLAN_ALL).map(([, t]) => t);
  if (!list.length) return null;
  return { leads: list.reduce((s, t) => s + t.leads, 0), sales: list.reduce((s, t) => s + t.sales, 0), amount: list.reduce((s, t) => s + t.amount, 0) };
}

/**
 * План на дни периода (YYYY-MM-DD): месячные цели делятся поровну на дни месяца. upTo — план «на сегодня»: только дни
 * не позже этого дня. null — на эти дни плана нет.
 */
export function planForDays(plan: SalesPlan, days: string[], who: string | null, upTo?: string): PlanTargets | null {
  const out: PlanTargets = { leads: 0, sales: 0, amount: 0 };
  let any = false;
  for (const day of days) {
    if (upTo && day > upTo) continue;
    const month = day.slice(0, 7);
    const t = monthTargets(plan[month], who);
    if (!t) continue;
    any = true;
    const n = daysInMonth(month);
    for (const k of planKeys) out[k] += t[k] / n;
  }
  if (!any) return null;
  return { leads: Math.round(out.leads), sales: Math.round(out.sales * 10) / 10, amount: Math.round(out.amount) };
}
