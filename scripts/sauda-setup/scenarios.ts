/**
 * Сценарии MyBooks для Sauda — графы черновиков (AutomationGraph). Скрипт их только сохраняет; включает владелец.
 *
 * Что учтено из устройства Sauda (main b51d6d18):
 * - шаг `call_webhook` в черновик не поставить: редактор держит его в «зарезервированных» узлах (automation/editor/meta.ts),
 *   API отвечает 400 common.validation_failed. Поэтому кабинет заводит мост: сценарий ставит сделке тег
 *   «MyBooks: завести кабинет», Sauda шлёт вебхук deal.updated (changedFields: tagIds), мост вызывает provision,
 *   пишет поле «Кабинет клиента» и снимает тег;
 * - переменных своих полей сделки у шаблонов нет — ссылку клиенту отправляет менеджер по задаче сценария;
 * - `move_stage` двигает сделку только внутри её воронки — перевод в «Оплаченные» сценарием не сделать.
 */

export type GraphNode = { id: string; type: string; name?: string; x: number; y: number; params: Record<string, unknown> };
export type Graph = { nodes: GraphNode[]; edges: { from: string; port: string; to: string }[] };
export type Scenario = { key: string; title: string; graph: Graph; notes: string[] };

export type ScenarioInput = {
  /** Тег сделки «MyBooks: завести кабинет» — по нему мост вызывает provision. */
  cabinetTagId: string | null;
  /** Воронки MyBooks в Sauda (id) — условие «оплата по сделке воронки MyBooks». */
  pipelineIds: string[];
  /** Воронка → этап «Заказ оформлен» (веха order_created) этой воронки. */
  orderCreatedStages: { pipelineId: string; stageId: string }[];
  trackTemplateId: string | null;
};

const X = 300;
const node = (id: string, type: string, i: number, params: Record<string, unknown>, name?: string, y = 0): GraphNode => ({ id, type, x: i * X, y, params, ...(name ? { name } : {}) });

const cabinetTag = (tagId: string | null, i: number) => node("tag", "add_tag", i, tagId ? { tagId } : {}, "Тег «MyBooks: завести кабинет»");

const sendLinkTask = (i: number) =>
  node(
    "task",
    "create_task",
    i,
    {
      title: { ru: "Отправить клиенту ссылку на кабинет: ссылка — в поле «Ссылка входа в кабинет», логин — номер клиента (шаблон «MyBooks: доступ в кабинет»)", kk: "Клиентке кабинет сілтемесін жіберу: сілтеме — «Кабинетке кіру сілтемесі» өрісінде, логин — клиент нөмірі" },
      assignee: { kind: "deal_owner" },
      due: { amount: 2, unit: "days", mode: "work" },
      priority: "high",
      dedupe: "once",
    },
    "Задача: отправить ссылку",
  );

export function scenarios(input: ScenarioInput): Scenario[] {
  const out: Scenario[] = [];

  out.push({
    key: "paid_cabinet",
    title: "MyBooks: первая оплата → кабинет",
    graph: {
      nodes: [
        node("t", "trigger.payment_milestone", 0, { onceScope: "scenario", milestone: "deposit", target: "deal" }, "Первая оплата по сделке"),
        node("c", "condition", 1, { mode: "boolean", tree: { kind: "group", op: "and", items: [{ kind: "condition", test: { field: "pipeline", op: "in", pipelineIds: input.pipelineIds } }] } }, "Сделка воронки MyBooks"),
        cabinetTag(input.cabinetTagId, 2),
        sendLinkTask(3),
      ],
      edges: [
        { from: "t", port: "out", to: "c" },
        { from: "c", port: "yes", to: "tag" },
        { from: "tag", port: "out", to: "task" },
      ],
    },
    notes: [
      "Кабинет заводит мост по тегу «MyBooks: завести кабинет» (вебхук deal.updated) и сам пишет поле «Кабинет клиента»: шаг call_webhook Sauda в черновик не пускает.",
      "Перевод в воронку «Оплаченные» сценарием невозможен (move_stage — только внутри воронки); этап меняет MyBooks/мост.",
    ],
  });

  const cases = input.orderCreatedStages.slice(0, 10);
  out.push({
    key: "order_created",
    title: "MyBooks: заказ → «Заказ оформлен»",
    graph: {
      nodes: [
        node("t", "trigger.order_created", 0, {}, "Заказ создан"),
        node("c", "condition", 1, { mode: "by_value", field: "pipeline", cases: cases.map((s, i) => ({ value: s.pipelineId, port: `case_${i + 1}` })) }, "Воронка сделки"),
        ...cases.map((s, i) => node(`m${i + 1}`, "move_stage", 2, { stageId: s.stageId, onlyForward: true }, undefined, i * 160)),
      ],
      edges: [{ from: "t", port: "out", to: "c" }, ...cases.map((_, i) => ({ from: "c", port: `case_${i + 1}`, to: `m${i + 1}` }))],
    },
    notes: ["В каждой воронке MyBooks — свой этап «Заказ оформлен» (веха order_created); сделки других воронок не двигаются."],
  });

  out.push({
    key: "order_track",
    title: "MyBooks: трек заказа клиенту",
    graph: {
      nodes: [
        node("t", "trigger.order_tracking_changed", 0, {}, "Трек заказа изменился"),
        node("send", "send_template", 1, { target: "last_whatsapp", transactional: true, whenClosed: "defer", allowSensitive: false, ...(input.trackTemplateId ? { templateId: input.trackTemplateId } : {}) }, "Трек клиенту"),
      ],
      edges: [{ from: "t", port: "out", to: "send" }],
    },
    notes: ["Шаблон берёт трек из своего поля заказа «Трек-номер» (track): мост должен заполнять его вместе с родным треком."],
  });

  out.push({
    key: "manual_cabinet",
    title: "MyBooks: завести кабинет без оплаты",
    graph: {
      nodes: [node("t", "trigger.manual", 0, { subjectType: "deal" }, "Запуск из карточки сделки"), cabinetTag(input.cabinetTagId, 1), sendLinkTask(2)],
      edges: [
        { from: "t", port: "out", to: "tag" },
        { from: "tag", port: "out", to: "task" },
      ],
    },
    notes: ["Тот же тег, что у сценария «первая оплата → кабинет»: мост заводит кабинет без оплаты."],
  });

  return out;
}
