import { compareTotals, paymentKey, type Discrepancy, type Totals } from "../domain/reconcile";
import { allPages, type SaudaApi } from "./api";
import type { MyBooksRecords, SettingsReader } from "./ports";

/** Окно сверки денег и заказов по умолчанию. */
export const RECONCILE_WINDOW_DAYS = 30;
/** Последний час не сверяем: правки ещё могут быть в очереди отправки. */
export const RECONCILE_LAG_MS = 3600_000;

export interface ReconcileReport {
  from: Date;
  to: Date;
  discrepancies: Discrepancy[];
}

/**
 * «Цифры сходятся» — раз в час: платежи по дням и формам оплаты, сделки воронки по этапам, заказы по статусам и сумме —
 * в MyBooks и в Sauda. Расхождение — сбой прохода в «Мониторинге» (пульс sauda.reconcile): одно — «внимание», три
 * подряд — «сбой» и уведомление руководителям (ops_alerts). Разовое расхождение на границе окна проходит само.
 */
export class SaudaReconcile {
  constructor(
    private readonly api: Pick<SaudaApi, "listPayments" | "listDeals" | "listOrders" | "listOrderStatuses">,
    private readonly records: Pick<MyBooksRecords, "totals">,
    private readonly settings: SettingsReader,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async run(): Promise<ReconcileReport | null> {
    const s = await this.settings();
    if (!s.enabled) return null;
    const to = new Date(this.now().getTime() - RECONCILE_LAG_MS);
    const from = new Date(to.getTime() - (s.reconcileDays ?? RECONCILE_WINDOW_DAYS) * 86_400_000);
    const [mine, theirs] = await Promise.all([this.records.totals(from, to, s.mapping), this.saudaTotals(from, to, s)]);
    return { from, to, discrepancies: compareTotals(mine, theirs) };
  }

  private async saudaTotals(from: Date, to: Date, s: Awaited<ReturnType<SettingsReader>>): Promise<Totals> {
    const range = { paidFrom: from.toISOString(), paidTo: to.toISOString() };
    const payments: Totals["payments"] = {};
    for (const p of await allPages((cursor) => this.api.listPayments({ ...range, limit: 100, cursor }))) {
      if (p.status === "voided") continue;
      const k = paymentKey(new Date(p.paidAt), p.payForm);
      payments[k] = (payments[k] ?? 0) + p.amount;
    }

    const deals: Totals["deals"] = {};
    for (const stageId of new Set(Object.values(s.mapping.stages))) {
      const page = await this.api.listDeals({ ...(s.mapping.pipelineId ? { pipelineId: s.mapping.pipelineId } : {}), stageId, limit: 1 });
      deals[stageId] = page.total ?? page.items.length;
    }

    const orders: Totals["orders"] = {};
    const codes = new Set(Object.values(s.mapping.orderStatuses));
    const statuses = (await this.api.listOrderStatuses()).filter((st) => codes.has(st.code));
    for (const st of statuses) {
      const list = await allPages((cursor) => this.api.listOrders({ statusId: st.id, createdFrom: from.toISOString(), createdTo: to.toISOString(), limit: 100, cursor }));
      const cur = orders[st.code] ?? { count: 0, total: 0 };
      orders[st.code] = { count: cur.count + list.length, total: cur.total + list.reduce((sum, o) => sum + o.total, 0) };
    }
    return { payments, deals, orders };
  }
}
