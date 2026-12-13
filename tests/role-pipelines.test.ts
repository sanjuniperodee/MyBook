import { beforeEach, describe, expect, it, vi } from "vitest";
import { Role, StaffContext } from "@/modules/access/domain";
import { moveDealAction, updateDealAction } from "@/server/crm-actions/deals";
import { fake, owner, resetContainer, resetRequest, signIn, sveta } from "./doubles/web";

vi.mock("@/shared/infrastructure/http/request", async (real) => ({ ...(await real<object>()), ...(await import("./doubles/web")).nextHeaders, ...(await import("./doubles/web")).nextNavigation }));
vi.mock("@/server/container", async () => (await import("./doubles/web")).containerModule);
vi.mock("@/modules/workspace", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/modules/workspace")>()), getSetting: async () => "", listFields: async () => [] }));

// Воронки у роли: «Отдел сервиса» видит и ведёт только сделки своих воронок (оплаченные), остальные — как будто их нет.

describe("Role: воронки", () => {
  it("пустой список — все воронки; руководитель видит все; правка роли меняет список", () => {
    expect(Role.create("r1", "Сервис", "all", ["deals.view"], []).pipelines).toBeNull();
    const r = Role.create("r1", "Сервис", "all", ["deals.view"], ["p1", "p1", "p2"]);
    expect(r.pipelines).toEqual(["p1", "p2"]);
    r.update({ name: "Сервис", scope: "all", permissions: ["deals.view"], pipelines: null }, null);
    expect(r.pipelines).toBeNull();
    // Без поля воронок правка их не трогает (формы и клиенты, которые о воронках не знают).
    r.update({ name: "Сервис", scope: "all", permissions: ["deals.view"], pipelines: ["p3"] }, null);
    r.update({ name: "Сервис 2", scope: "all", permissions: ["deals.view"] }, null);
    expect(r.pipelines).toEqual(["p3"]);
    expect(Role.restore("o", { name: "Руководитель", scope: "all", permissions: [], key: "owner", pipelines: ["p1"] }).pipelines).toBeNull();
  });

  it("StaffContext.seesPipeline: без ограничения — любая, с ограничением — только своя", () => {
    const login = { isPhoneEmail: () => false };
    expect(new StaffContext("u", "Р", null, "all", new Set(), false, login).seesPipeline("x")).toBe(true);
    const ctx = new StaffContext("u", "Р", null, "all", new Set(), false, login, ["p-paid"]);
    expect([ctx.seesPipeline("p-paid"), ctx.seesPipeline("p-sales"), ctx.seesPipeline(null)]).toEqual([true, false, false]);
  });

  it("StaffContext.canSee сделку видит и продавец: продал — видит, даже когда ведёт отдел сервиса", () => {
    const login = { isPhoneEmail: () => false };
    const own = new StaffContext("m1", "Менеджер продаж", "manager", "own", new Set(), false, login);
    expect([own.canSee("m1"), own.canSee(null), own.canSee("m2")]).toEqual([true, true, false]);
    // Нить «кто продал → кто ведёт»: сделку, переданную в сервис, продавец не теряет.
    expect(own.canSee("zhanna", "m1")).toBe(true);
    expect(own.canSee("zhanna", "m2")).toBe(false);
    const all = new StaffContext("boss", "Руководитель", "owner", "all", new Set(), true, login);
    expect(all.canSee("m2")).toBe(true);
  });
});

describe("действия со сделками: воронки роли", () => {
  const stages = [
    { id: "00000000-0000-4000-8000-00000000a001", pipelineId: "p-sales", kind: "open", name: "Новая заявка" },
    { id: "00000000-0000-4000-8000-00000000a002", pipelineId: "p-paid", kind: "open", name: "Пишет книгу" },
    { id: "00000000-0000-4000-8000-00000000a003", pipelineId: "p-paid", kind: "open", name: "Книга готова" },
  ];
  const deals = {
    d1: { id: "00000000-0000-4000-8000-000000000001", stageId: "00000000-0000-4000-8000-00000000a001", assigneeId: null, unsorted: false },
    d2: { id: "00000000-0000-4000-8000-000000000002", stageId: "00000000-0000-4000-8000-00000000a002", assigneeId: null, unsorted: false },
  };
  const moved: string[] = [];

  beforeEach(() => {
    resetRequest();
    resetContainer();
    moved.length = 0;
    fake.sales = {
      queries: { listStages: async () => stages },
      deals: {
        findById: async (id: string) => Object.values(deals).find((d) => d.id === id) ?? null,
        stage: async (id: string) => stages.find((s) => s.id === id) ?? null,
        move: async (_id: string, stageId: string) => void moved.push(stageId),
        note: async () => {},
        assign: async () => {},
      },
    };
  });

  it("сделка чужой воронки — недоступна; перевести можно только на этап своей воронки", async () => {
    signIn(sveta);
    // Сделка воронки продаж — отказ «нет прав» (как чужая запись), этап своей воронки не спасает.
    expect(await moveDealAction(deals.d1.id, "00000000-0000-4000-8000-00000000a003")).toMatchObject({ ok: false });
    expect(await moveDealAction(deals.d2.id, "00000000-0000-4000-8000-00000000a001")).toEqual({ ok: false, message: "Этап не найден" });
    expect(moved).toEqual([]);
    const form = new FormData();
    form.set("id", deals.d1.id);
    expect(await updateDealAction({}, form)).toHaveProperty("error");
  });

  it("руководитель — без ограничений по воронкам", async () => {
    signIn(owner);
    const r = await moveDealAction(deals.d1.id, "00000000-0000-4000-8000-00000000a003");
    expect(r).not.toEqual({ ok: false, message: "Этап не найден" });
  });
});
