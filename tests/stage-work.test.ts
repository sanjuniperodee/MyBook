import { describe, expect, it } from "vitest";
import { STAGE_HINT_MAX, STAGE_TASK_DAYS_MAX, stageTaskDue, stageWork } from "@/shared/domain/stageWork";
import { dealSort } from "@/modules/reporting/ui/dealSort";
import { fromZonedTime, zonedDay } from "@/shared/domain/time";

describe("работа на этапе: задача при входе и подсказка", () => {
  it("пустая задача — этап задачу не ставит; срок в пределах; подсказка обрезана", () => {
    expect(stageWork({ taskTitle: "  ", taskDays: 3 })).toEqual({ taskTitle: null, taskDays: null });
    expect(stageWork({ taskTitle: " Дожать: напомнить о скидке ", taskDays: 99 })).toEqual({ taskTitle: "Дожать: напомнить о скидке", taskDays: STAGE_TASK_DAYS_MAX });
    expect(stageWork({ taskTitle: "Связаться", taskDays: -2 })).toEqual({ taskTitle: "Связаться", taskDays: 0 });
    expect(stageWork({ hint: "x".repeat(STAGE_HINT_MAX + 50) }).hint).toHaveLength(STAGE_HINT_MAX);
  });
  it("форма без полей этапа (куда падают заявки) ничего не меняет", () => {
    expect(stageWork({})).toEqual({});
  });
  it("срок: через N дней в 10:00 по времени магазина; сегодня после 10:00 — через час", () => {
    const tz = "Asia/Almaty";
    const zd = (d: Date) => zonedDay(d, tz);
    const fz = (local: string) => fromZonedTime(local, tz);
    const morning = fz("2026-11-30T08:00");
    expect(stageTaskDue(1, morning, zd, fz).toISOString()).toBe(fz("2026-12-01T10:00").toISOString());
    expect(stageTaskDue(0, morning, zd, fz).toISOString()).toBe(fz("2026-11-30T10:00").toISOString());
    const evening = fz("2026-11-30T18:30");
    expect(stageTaskDue(0, evening, zd, fz).toISOString()).toBe(new Date(evening.getTime() + 3_600_000).toISOString());
  });
});

describe("порядок карточек сделок", () => {
  it("по умолчанию: доска — по последнему сообщению, список — новые сверху; мусор — по умолчанию", () => {
    expect(dealSort(undefined, "board")).toBe("msg");
    expect(dealSort(undefined, "list")).toBe("created");
    expect(dealSort("wait", "board")).toBe("wait");
    expect(dealSort("drop table", "board")).toBe("msg");
  });
});
