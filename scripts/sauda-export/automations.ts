/**
 * Автоматизации MyBooks в Sauda не переносятся: владелец пересобирает их сценариями. Здесь — читаемый список правил
 * (событие, условия, действия) в Markdown, с названиями этапов и сотрудников вместо id.
 */
import { automationActions, automationHours, automationTriggers } from "@/modules/automation/domain/meta";
import { dealSourceLabels } from "@/shared/domain/dealSources";

export type AutomationRow = {
  id: string;
  name: string;
  trigger: string;
  conditions: Record<string, string | number | null>;
  actions: { type: string; title?: string; text?: string; textKk?: string; dueMinutes?: number; userId?: string | null; stageId?: string; to?: string; whatsapp?: boolean; boardId?: string; columnId?: string | null; items?: string[] }[];
  active: boolean;
  runs: number;
  lastRunAt: Date | null;
};

export type Names = { stages: Map<string, string>; users: Map<string, string>; boards: Map<string, string>; columns: Map<string, string> };

const ORDER_STATUS: Record<string, string> = {
  pending_payment: "ждёт оплаты",
  paid: "оплачен",
  in_production: "в производстве",
  shipped: "отправлен",
  delivered: "доставлен",
  cancelled: "отменён",
};

const quote = (s: string) => s.split("\n").map((l) => `> ${l}`).join("\n");

function condition(key: string, v: string | number | null, n: Names): string | null {
  if (v === null || v === "") return null;
  switch (key) {
    case "stageId":
      return `этап — «${n.stages.get(String(v)) ?? "удалённый этап"}»`;
    case "source":
      return `источник — ${dealSourceLabels[v as keyof typeof dealSourceLabels] ?? v}`;
    case "channel":
      return `канал — ${v}`;
    case "orderStatus":
      return `статус заказа — ${ORDER_STATUS[String(v)] ?? v}`;
    case "minutes":
      return `без ответа ${v} мин`;
    case "silentHours":
      return `клиент молчит ${v} ч`;
    case "days":
      return `${v} дн.`;
    case "daysBefore":
      return `за ${v} дн. до даты`;
    case "windowDays":
      return `окно ${v} дн.`;
    case "perDay":
      return `не больше ${v} в день`;
    case "holiday":
      return `праздник — ${v}`;
    case "hours":
      return automationHours[v as keyof typeof automationHours] ?? `часы — ${v}`;
    case "bookBelow":
      return `книга заполнена меньше ${v}%`;
    case "unpaid":
      return v ? "по сделке ничего не оплачено" : null;
    default:
      return `${key} = ${v}`;
  }
}

function action(a: AutomationRow["actions"][number], n: Names): string {
  const label = automationActions[a.type as keyof typeof automationActions] ?? a.type;
  const who = a.userId ? `сотрудник — ${n.users.get(a.userId) ?? "удалённый сотрудник"}` : a.to === "managers" ? "руководителям" : null;
  const parts = [
    a.title ? `«${a.title}»` : null,
    a.stageId ? `этап «${n.stages.get(a.stageId) ?? "удалённый этап"}»` : null,
    who,
    a.dueMinutes !== undefined ? `срок через ${a.dueMinutes} мин` : null,
    a.whatsapp ? "и в WhatsApp сотруднику" : null,
    a.boardId ? `доска «${n.boards.get(a.boardId) ?? "удалённая доска"}»${a.columnId ? `, колонка «${n.columns.get(a.columnId) ?? "?"}»` : ""}` : null,
    a.items?.length ? `чек-лист: ${a.items.join("; ")}` : null,
  ].filter(Boolean);
  let s = `- ${label}${parts.length ? ": " + parts.join(", ") : ""}`;
  if (a.text) s += `\n\n  Текст (рус):\n\n${quote(a.text).replace(/^/gm, "  ")}`;
  if (a.textKk) s += `\n\n  Текст (каз):\n\n${quote(a.textKk).replace(/^/gm, "  ")}`;
  return s;
}

export function describeAutomations(rows: AutomationRow[], n: Names): string {
  const sorted = [...rows].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "ru"));
  const out = [
    "# Автоматизации MyBooks — пересобрать сценариями в Sauda",
    "",
    `Правил: ${rows.length}, включено: ${rows.filter((r) => r.active).length}. В пакет импорта не входят.`,
    "",
  ];
  for (const r of sorted) {
    const t = automationTriggers[r.trigger as keyof typeof automationTriggers];
    const conds = Object.entries(r.conditions ?? {})
      .map(([k, v]) => condition(k, v, n))
      .filter(Boolean);
    out.push(`## ${r.name}${r.active ? "" : " (выключено)"}`, "");
    out.push(`- **Событие:** ${t?.label ?? r.trigger}${t?.hint ? ` — ${t.hint}` : ""}`);
    out.push(`- **Условия:** ${conds.length ? conds.join("; ") : "нет"}`);
    out.push(`- **Срабатываний:** ${r.runs}${r.lastRunAt ? `, последнее ${r.lastRunAt.toISOString().slice(0, 10)}` : ""}`);
    out.push("- **Действия:**", "");
    for (const a of r.actions ?? []) out.push(action(a, n).replace(/^- /, "  - "));
    out.push("");
  }
  return out.join("\n");
}
