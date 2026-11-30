import { describe, expect, it } from "vitest";
import { stageAutomation } from "@/modules/automation/domain/stageAutomation";
import { parseStageOrder } from "@/shared/domain/stageOrder";

// «Этапы воронки»: что CRM делает с этапом сама (как сетка триггеров Digital Pipeline в amoCRM) — только для чтения.
describe("что CRM делает с этапом", () => {
  const order = parseStageOrder(JSON.stringify({ on: true, workStageId: "work", silentStageId: "ndz", silentDays: 3, lostDays: 14, pushStageId: "push", paidStageId: "" }));
  const rules = [
    { id: "r1", name: "Забытая сделка", active: true, triggerLabel: "Сделка без активности", conditions: { stageId: "work", days: 3 }, actions: [{ type: "create_task" }] },
    { id: "r2", name: "В дожим", active: false, triggerLabel: "Клиент молчит", conditions: {}, actions: [{ type: "move_stage", stageId: "push" }] },
  ];

  it("порядок в воронке, задача при входе и правила этапа — строками со ссылками", () => {
    expect(stageAutomation({ id: "work", kind: "open", taskTitle: "Связаться", taskDays: 1 }, { order, rules })).toEqual([
      { kind: "order", text: "Сюда — как только ответили на новую заявку и когда замолчавший клиент написал снова", href: "#order" },
      { kind: "task", text: "Задача при входе: «Связаться» через 1 день" },
      { kind: "rule", text: "Правило «Забытая сделка» — сделка без активности", href: "/admin/automations/r1", off: false },
    ]);
    expect(stageAutomation({ id: "ndz", kind: "open" }, { order, rules }).map((l) => l.text)).toEqual(["Сюда — клиент молчит 3 дня; через 14 дней — отказ «Не отвечает»"]);
    expect(stageAutomation({ id: "push", kind: "open" }, { order, rules }).map((l) => [l.text, l.off])).toEqual([
      ["Сюда — тёплый клиент замолчал на 3 дня: знает цену, но не решил (ИИ)", undefined],
      ["Правило «В дожим» переводит сюда", true],
    ]);
  });

  it("порядок выключен — его строк нет; событие на сайте; у закрытого этапа задачи нет", () => {
    const off = parseStageOrder("{}");
    expect(stageAutomation({ id: "work", kind: "open" }, { order: off, rules: [] })).toEqual([]);
    expect(stageAutomation({ id: "won", kind: "won", milestone: "order_paid", taskTitle: "x" }, { order: null, milestoneLabel: "Оплатил заказ", rules: [] })).toEqual([{ kind: "milestone", text: "Сюда сама — оплатил заказ" }]);
  });
});
