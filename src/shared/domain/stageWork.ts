/**
 * Работа на этапе воронки (как «подсказки» и задачи этапа в amoCRM): задача, которую CRM ставит ответственному, когда
 * сделка приходит на этап без открытой задачи, и подсказка менеджеру — что сделать на этапе. Один источник пределов для
 * сервера и формы этапа.
 */
export const STAGE_TASK_TITLE_MAX = 120;
/** Срок задачи этапа — через сколько дней (0 — сегодня). */
export const STAGE_TASK_DAYS_MAX = 30;
export const STAGE_HINT_MAX = 600;

/** Работа на этапе: задача при входе (taskTitle на taskDays дней) и подсказка. undefined — не менять. */
export interface StageWork {
  taskTitle?: string | null;
  taskDays?: number | null;
  hint?: string;
}

/** Нормализовать ввод формы: пустая задача — null (этап задачу не ставит), срок в пределах, подсказка обрезана. */
export function stageWork(input: StageWork): StageWork {
  const out: StageWork = {};
  if (input.taskTitle !== undefined) {
    const title = input.taskTitle?.trim().slice(0, STAGE_TASK_TITLE_MAX) || null;
    out.taskTitle = title;
    out.taskDays = title ? Math.min(STAGE_TASK_DAYS_MAX, Math.max(0, Math.floor(Number(input.taskDays) || 0))) : null;
  }
  if (input.hint !== undefined) out.hint = (input.hint ?? "").trim().slice(0, STAGE_HINT_MAX);
  return out;
}

/** Во сколько по времени магазина срок задачи этапа; на сегодня, а час уже прошёл — через час. */
export const STAGE_TASK_DUE_HOUR = 10;

/** Срок задачи этапа: через days дней в STAGE_TASK_DUE_HOUR по времени магазина, не раньше чем через час. */
export function stageTaskDue(days: number, now: Date, zonedDay: (d: Date) => string, fromZoned: (local: string) => Date): Date {
  const day = zonedDay(new Date(now.getTime() + Math.max(0, days) * 86_400_000));
  const at = fromZoned(`${day}T${String(STAGE_TASK_DUE_HOUR).padStart(2, "0")}:00`);
  const soonest = now.getTime() + 3_600_000;
  return at.getTime() < soonest ? new Date(soonest) : at;
}
