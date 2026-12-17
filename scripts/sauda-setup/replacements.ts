/**
 * Правила автоматизаций MyBooks (crm_automations) и встроенные переходы по вехам — чем их заменить в Sauda.
 * Скрипт их не переносит: часть остаётся в MyBooks (производство, доски), часть — сценарии, которые собирает владелец.
 */
import { automationActions, automationTriggers } from "@/modules/automation/domain/meta";

export type RuleRow = { trigger: string; actions: { type: string }[]; active: boolean };

type Suggestion = { sauda: string; note?: string; stays?: boolean };

const TRIGGERS: Record<string, Suggestion> = {
  "deal.created": { sauda: "«Создана сделка» (trigger.deal_created)" },
  "deal.stage_changed": { sauda: "«Сделка перешла на этап» (trigger.stage_changed)" },
  "message.incoming": { sauda: "«Входящее сообщение» (trigger.message_received); у Sauda есть готовый черновик «Автоответ вне рабочего времени»" },
  "message.unanswered": { sauda: "«Клиент ждёт ответа» (trigger.sweep_no_reply)" },
  "message.silent": { sauda: "«Клиент молчит» (trigger.sweep_silent)" },
  "deal.idle": { sauda: "«Сделка без движения» (trigger.sweep_idle_deal)" },
  "deal.event_date_near": { sauda: "«Дата в поле» (trigger.sweep_date_field) по полю сделки event_date" },
  "call.missed": { sauda: "«Пропущенный звонок» (trigger.call_missed)" },
  "occasion.anniversary": { sauda: "«Годовщина» (trigger.sweep_anniversary)" },
  "occasion.holiday": { sauda: "«Дата календаря» (trigger.sweep_calendar_date)" },
  "order.paid": { sauda: "«Оплата» (trigger.payment_milestone, заказ, fully_paid)" },
  "order.status_changed": { sauda: "«Статус заказа изменился» (trigger.order_status_changed)" },
  "order.tracking_added": { sauda: "«Трек заказа изменился» (trigger.order_tracking_changed) — черновик «MyBooks: трек заказа клиенту» уже заведён" },
  "client.inactive": {
    sauda: "нет: Sauda не знает, заходит ли клиент в кабинет MyBooks",
    note: "оставить в MyBooks или пусть мост шлёт своё событие (trigger.custom_event)",
    stays: true,
  },
};

const ACTIONS: Record<string, Suggestion> = {
  create_task: { sauda: "«Поставить задачу» (create_task)" },
  assign: { sauda: "«Назначить ответственного» (assign: по кругу / наименее загруженному)" },
  notify: { sauda: "«Уведомить» (notify)" },
  send_message: { sauda: "«Отправить сообщение» (send_message) или шаблон (send_template)" },
  draft_message: { sauda: "«Заметка-черновик» (draft_note)" },
  create_deal: { sauda: "«Создать сделку» (create_deal)" },
  move_stage: { sauda: "«Перевести на этап» (move_stage, только внутри воронки)" },
  create_card: { sauda: "нет — карточки досок производства MyBooks", note: "остаётся в MyBooks", stays: true },
  move_card: { sauda: "нет — карточки досок производства MyBooks", note: "остаётся в MyBooks", stays: true },
};

export type Replacement = { rule: string; active: boolean; mybooks: string; sauda: string; note: string };

export function replacements(rows: RuleRow[]): Replacement[] {
  return rows.map((r) => {
    const t = TRIGGERS[r.trigger];
    const acts = r.actions.map((a) => ACTIONS[a.type] ?? { sauda: a.type });
    const stays = t?.stays || acts.some((a) => a.stays);
    const label = (automationTriggers as Record<string, { label: string }>)[r.trigger]?.label ?? r.trigger;
    const actLabels = r.actions.map((a) => (automationActions as Record<string, string>)[a.type] ?? a.type);
    return {
      rule: `${label} → ${actLabels.join(", ")}`,
      active: r.active,
      mybooks: r.trigger,
      sauda: stays ? "— (остаётся в MyBooks)" : `${t?.sauda ?? r.trigger} → ${acts.map((a) => a.sauda).join(", ")}`,
      note: [t?.note, ...acts.map((a) => a.note)].filter(Boolean).join("; "),
    };
  });
}

/** Встроенное поведение MyBooks, которого нет в crm_automations. */
export const BUILT_IN: { what: string; sauda: string }[] = [
  {
    what: "Вехи этапов (книга начата/готова, заказ оформлен/оплачен/в печати/отправлен/у клиента) двигают сделку сами",
    sauda: "двигает MyBooks; мост переносит этап в Sauda по паре этапов из sauda.mapping.stages",
  },
  {
    what: "Оплата переводит сделку в воронку «Оплаченные: книга и заказ»",
    sauda: "сценарием нельзя (move_stage — только внутри воронки); делает MyBooks/мост или менеджер",
  },
  { what: "Задача этапа при входе (task_title, task_days)", sauda: "поле этапа «Задача по умолчанию» — перенесено настройкой, если было заполнено" },
];
