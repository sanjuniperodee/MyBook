import type { StageOrderConfig } from "@/shared/domain/stageOrder";

/**
 * Что CRM делает с этапом сама (как сетка триггеров Digital Pipeline в amoCRM, только для чтения): «Порядок в воронке»,
 * событие на сайте, задача при входе и правила автоматизации, где этап — условие или куда правило переводит. Строки — для
 * страницы «Этапы воронки» под каждым этапом; править — там, где задано (ссылка).
 */
export interface StageAutoLine {
  kind: "order" | "milestone" | "task" | "rule";
  text: string;
  href?: string;
  /** Правило выключено — видно, но приглушено. */
  off?: boolean;
}

export interface StageAutoRule {
  id: string;
  name: string;
  active: boolean;
  triggerLabel: string | null;
  conditions: Record<string, unknown>;
  actions: { type: string; stageId?: string }[];
}

const days = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "день" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "дня" : "дней"}`;

export function stageAutomation(
  stage: { id: string; kind: "open" | "won" | "lost"; milestone?: string | null; taskTitle?: string | null; taskDays?: number | null },
  ctx: { order: StageOrderConfig | null; milestoneLabel?: string | null; rules: StageAutoRule[] },
): StageAutoLine[] {
  const out: StageAutoLine[] = [];
  const o = ctx.order;
  if (o?.on) {
    const order = (text: string) => out.push({ kind: "order", text, href: "#order" });
    if (o.workStageId === stage.id) order("Сюда — как только ответили на новую заявку и когда замолчавший клиент написал снова");
    if (o.silentStageId === stage.id) order(`Сюда — клиент молчит ${days(o.silentDays)}; через ${days(o.lostDays)} — отказ «${o.lostReason}»`);
    if (o.pushStageId === stage.id) order(`Сюда — тёплый клиент замолчал на ${days(o.silentDays)}: знает цену, но не решил (ИИ)`);
    if (o.laterStageId === stage.id) order(`Сюда — клиент сказал «подумаю», назвал срок и замолчал на ${days(o.silentDays)} (ИИ)`);
    if (o.mailingStageId === stage.id) order(`Сюда — тёплые из «дожима» и «напомнить позже» молчат ${days(o.lostDays)}, вместо отказа`);
    if (o.paidStageId === stage.id) order("Сюда — пришла оплата по сделке");
  }
  if (stage.milestone && ctx.milestoneLabel) out.push({ kind: "milestone", text: `Сюда сама — ${ctx.milestoneLabel.charAt(0).toLowerCase()}${ctx.milestoneLabel.slice(1)}` });
  if (stage.kind === "open" && stage.taskTitle) out.push({ kind: "task", text: `Задача при входе: «${stage.taskTitle}» ${stage.taskDays ? `через ${days(stage.taskDays)}` : "на сегодня"}` });
  for (const r of ctx.rules) {
    const href = `/admin/automations/${r.id}`;
    if (r.conditions.stageId === stage.id) out.push({ kind: "rule", text: `Правило «${r.name}»${r.triggerLabel ? ` — ${r.triggerLabel.charAt(0).toLowerCase()}${r.triggerLabel.slice(1)}` : ""}`, href, off: !r.active });
    else if (r.actions.some((a) => a.type === "move_stage" && a.stageId === stage.id)) out.push({ kind: "rule", text: `Правило «${r.name}» переводит сюда`, href, off: !r.active });
  }
  return out;
}
