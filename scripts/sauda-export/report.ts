/**
 * Отчёт выгрузки: сколько строк каждого вида, что пропущено и почему, деньги по дням и формам оплаты — для сверки с
 * отчётом Sauda после импорта (критерий 11в.5: суммы по дням совпадают). Деньги в отчёте — в тенге.
 *
 * Как Sauda считает выручку по дням: поступление — в день paidAt, возврат вычитается в день исходной оплаты
 * (по поясу организации). Тот же расчёт здесь — колонка «Sauda ожидается».
 */
import { KINDS, dayKey, type Kind, type SaudaPayForm } from "./map";

export type DayMoney = { payments: number; refunds: number; byForm: Record<string, number>; bySaudaForm: Partial<Record<SaudaPayForm, number>> };

export class Report {
  readonly skipped = new Map<string, number>();
  readonly info = new Map<string, number | string>();
  readonly days = new Map<string, DayMoney>();
  /** Выручка MyBooks по дням (вьюха revenue_events) — для справки: она считает заказ по дате оплаты, а не по платежам. */
  readonly mybooksRevenue = new Map<string, number>();

  constructor(readonly utcOffset: string) {}

  skip(reason: string, n = 1): void {
    this.skipped.set(reason, (this.skipped.get(reason) ?? 0) + n);
  }

  add(key: string, n = 1): void {
    this.info.set(key, Number(this.info.get(key) ?? 0) + n);
  }

  private day(d: Date): DayMoney {
    const k = dayKey(d, this.utcOffset);
    let v = this.days.get(k);
    if (!v) this.days.set(k, (v = { payments: 0, refunds: 0, byForm: {}, bySaudaForm: {} }));
    return v;
  }

  /** Поступление, тенге. form — форма MyBooks как есть («Kaspi Gold», пусто…). */
  payment(paidAt: Date, tenge: number, form: string | null, saudaForm: SaudaPayForm): void {
    const d = this.day(paidAt);
    d.payments += tenge;
    const f = form?.trim() || "без формы";
    d.byForm[f] = (d.byForm[f] ?? 0) + tenge;
    d.bySaudaForm[saudaForm] = (d.bySaudaForm[saudaForm] ?? 0) + tenge;
  }

  /** Возврат, тенге: в Sauda вычитается в день исходной оплаты. */
  refund(originalPaidAt: Date, tenge: number): void {
    this.day(originalPaidAt).refunds += tenge;
  }

  revenue(day: string, tenge: number): void {
    this.mybooksRevenue.set(day, (this.mybooksRevenue.get(day) ?? 0) + tenge);
  }

  toJSON(counts: Map<Kind, number>, parts: { file: string; lines: number; bytes: number }[], gaps: string[]) {
    const days = [...this.days.keys(), ...this.mybooksRevenue.keys()].filter((v, i, a) => a.indexOf(v) === i).sort();
    return {
      utcOffset: this.utcOffset,
      counts: Object.fromEntries(KINDS.map((k) => [k, counts.get(k) ?? 0])),
      parts,
      skipped: Object.fromEntries([...this.skipped].sort()),
      info: Object.fromEntries([...this.info].sort()),
      money: days.map((day) => {
        const d = this.days.get(day);
        return {
          day,
          saudaExpected: d ? d.payments - d.refunds : 0,
          payments: d?.payments ?? 0,
          refunds: d?.refunds ?? 0,
          byForm: d?.byForm ?? {},
          bySaudaForm: d?.bySaudaForm ?? {},
          mybooksRevenue: this.mybooksRevenue.get(day) ?? 0,
        };
      }),
      gaps,
    };
  }
}

const fmt = (n: number) => n.toLocaleString("ru-RU").replace(/ /g, " ");

export function renderMarkdown(r: ReturnType<Report["toJSON"]>, meta: { generatedAt: string; snapshot: string }): string {
  const totalPay = r.money.reduce((s, d) => s + d.payments, 0);
  const totalRef = r.money.reduce((s, d) => s + d.refunds, 0);
  const totalRev = r.money.reduce((s, d) => s + d.mybooksRevenue, 0);
  const diffDays = r.money.filter((d) => d.saudaExpected !== d.mybooksRevenue);
  const forms = [...new Set(r.money.flatMap((d) => Object.keys(d.byForm)))].sort();
  const out = [
    "# Выгрузка MyBooks → пакет импорта Sauda",
    "",
    `Собрано: ${meta.generatedAt}. База: ${meta.snapshot}. Пояс дней: ${r.utcOffset}.`,
    "",
    "## Строки пакета",
    "",
    "| Вид | Строк |",
    "|---|---:|",
    ...Object.entries(r.counts).map(([k, v]) => `| ${k} | ${fmt(v)} |`),
    "",
    `Частей: ${r.parts.length} (${r.parts.map((p) => `${p.file} — ${p.lines}`).join(", ")}).`,
    "",
    "## Пропущено",
    "",
    ...(Object.keys(r.skipped).length ? Object.entries(r.skipped).map(([k, v]) => `- ${k}: ${fmt(v)}`) : ["- ничего"]),
    "",
    "## Подробности",
    "",
    ...Object.entries(r.info).map(([k, v]) => `- ${k}: ${typeof v === "number" ? fmt(v) : v}`),
    "",
    "## Деньги",
    "",
    `Поступлений: ${fmt(totalPay)} ₸, возвратов: ${fmt(totalRef)} ₸, итого в Sauda: ${fmt(totalPay - totalRef)} ₸.`,
    `Выручка MyBooks (revenue_events) за те же дни: ${fmt(totalRev)} ₸.`,
    "",
    "Сверка после импорта: отчёт Sauda по дням должен совпасть с колонкой «Sauda ожидается». Колонка MyBooks — для справки:",
    "MyBooks считает заказ по дате и сумме оплаты заказа, выигранную сделку без платежей — по сумме сделки, а возврат — в день",
    "возврата; в пакет идут только поступления денег.",
    "",
    `Дней с расхождением «Sauda ожидается» ↔ MyBooks: ${diffDays.length}.`,
    "",
    `| День | Sauda ожидается | Поступления | Возвраты | MyBooks | ${forms.join(" | ")} |`,
    `|---|---:|---:|---:|---:|${forms.map(() => "---:").join("|")}|`,
    ...r.money.map((d) => `| ${d.day} | ${fmt(d.saudaExpected)} | ${fmt(d.payments)} | ${fmt(d.refunds)} | ${fmt(d.mybooksRevenue)}${d.saudaExpected !== d.mybooksRevenue ? " ≠" : ""} | ${forms.map((f) => fmt(d.byForm[f] ?? 0)).join(" | ")} |`),
    "",
    "## Что не ложится в формат (запросы общей возможности)",
    "",
    ...r.gaps.map((g) => `- ${g}`),
    "",
  ];
  return out.join("\n");
}

export function renderCsv(r: ReturnType<Report["toJSON"]>): string {
  const forms = [...new Set(r.money.flatMap((d) => Object.keys(d.byForm)))].sort();
  const sforms: SaudaPayForm[] = ["cash", "card", "bank_transfer", "other"];
  const head = ["day", "sauda_expected", "payments", "refunds", "mybooks_revenue", ...forms.map((f) => `form:${f}`), ...sforms.map((f) => `sauda:${f}`)];
  const rows = r.money.map((d) => [d.day, d.saudaExpected, d.payments, d.refunds, d.mybooksRevenue, ...forms.map((f) => d.byForm[f] ?? 0), ...sforms.map((f) => d.bySaudaForm[f] ?? 0)]);
  return [head, ...rows].map((row) => row.map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(",")).join("\n") + "\n";
}
