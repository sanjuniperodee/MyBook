import { describe, expect, it } from "vitest";
import { parsePayout, payoutOf } from "@/shared/domain/expenses";
import { monthTargets, parseSalesPlan, planForDays } from "@/shared/domain/salesPlan";
import { financePeriod } from "@/modules/reporting/ui/finance-screen";
import { leadStatsScreen, salesRegisterScreen, type LeadDealRow, type RegisterRow } from "@/modules/reporting/ui/lead-stats";

const tz = "Asia/Almaty";
const at = (day: string, hour = 12) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00+05:00`);

describe("План продаж (РНП)", () => {
  it("разбор настройки: мусор отбрасывается, отдел без своей строки — сумма менеджеров", () => {
    const plan = parseSalesPlan(JSON.stringify({ "2026-11": { m1: { leads: 300, sales: 30, amount: 1_000_000 }, m2: { leads: 150, sales: 15, amount: 500_000 }, bad: { leads: -1 } }, "2026-13": { "*": { leads: 1 } }, junk: 1 }));
    expect(Object.keys(plan)).toEqual(["2026-11"]);
    expect(monthTargets(plan["2026-11"], null)).toEqual({ leads: 450, sales: 45, amount: 1_500_000 });
    expect(monthTargets(plan["2026-11"], "m1")).toEqual({ leads: 300, sales: 30, amount: 1_000_000 });
    expect(parseSalesPlan("not json")).toEqual({});
  });

  it("план на дни: месяц делится на дни, «на сегодня» — только прошедшие", () => {
    const plan = parseSalesPlan(JSON.stringify({ "2026-11": { "*": { leads: 300, sales: 30, amount: 900_000 } } }));
    const days = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`);
    expect(planForDays(plan, days, null)).toEqual({ leads: 300, sales: 30, amount: 900_000 });
    expect(planForDays(plan, days, null, "2026-11-10")).toEqual({ leads: 100, sales: 10, amount: 300_000 });
    expect(planForDays(plan, ["2026-12-01"], null)).toBeNull();
  });

  it("план/факт в статистике лидов и «контакт был»: воронка заявка → контакт → счёт → оплата", () => {
    const now = new Date("2026-11-15T10:00:00Z");
    const period = financePeriod({ preset: "custom", from: "2026-11-01", to: "2026-11-30", now, tz });
    const deal = (p: Partial<LeadDealRow> & { id: string; createdAt: Date }): LeadDealRow => ({ number: 1, source: "whatsapp", entry: "whatsapp", utm: null, assigneeId: "m1", amount: 30_000, lostReason: null, closedAt: null, repeat: false, recipient: null, occasion: null, eventDate: null, stageId: "s", stage: "Новая", stageKind: "open", stagePosition: 0, pipeline: "Продажи", firstPaidAt: null, firstAmount: 0, paid: 0, ...p });
    const deals = [
      deal({ id: "a", createdAt: at("2026-11-02"), contacted: true, firstPaidAt: at("2026-11-02", 14), firstAmount: 10_000, paid: 10_000 }),
      deal({ id: "b", createdAt: at("2026-11-02"), contacted: true }),
      deal({ id: "c", createdAt: at("2026-11-02"), assigneeId: "m2" }),
      deal({ id: "d", createdAt: at("2026-11-02"), contacted: true, lostReason: "Спам" }),
    ];
    const payments = [{ dealId: "a", assigneeId: "m1", amount: 30_000, dealCreatedAt: at("2026-11-02"), at: at("2026-11-02", 14), first: 10_000 }];
    const plan = parseSalesPlan(JSON.stringify({ "2026-11": { m1: { leads: 60, sales: 6, amount: 180_000 }, m2: { leads: 30, sales: 3, amount: 90_000 } } }));
    const s = leadStatsScreen({ period, deals, payments, invoices: [{ at: at("2026-11-02", 13), assigneeId: "m1" }], spend: [], staff: [{ id: "m1", name: "Индира" }, { id: "m2", name: "Маргулан" }], visible: () => true, showSpend: true, tz, now, plan });
    // Нецелевая с ответом в «контакт» не идёт.
    expect(s.totals).toMatchObject({ leads: 3, contacts: 2, invoices: 1, payments: 1 });
    expect(s.totals.contactShare).toBeCloseTo(2 / 3);
    expect(s.totals.invoiceShare).toBe(0.5);
    expect(s.totals.payShare).toBe(1);
    const day = s.daily.find((d) => d.day === "2026-11-02")!;
    expect(day).toMatchObject({ leads: 4, junk: 1, contacts: 2, invoices: 1, payments: 1 });
    expect(s.byManager.find((m) => m.key === "m1")).toMatchObject({ leads: 2, contacts: 2, paid: 1 });
    // План периода — весь месяц отдела (сумма менеджеров), на сегодня (15.11) — половина.
    expect(s.plan!.rows.map((r) => [r.key, r.plan, r.toDate, r.fact])).toEqual([
      ["leads", 90, 45, 4],
      ["sales", 9, 4.5, 1],
      ["amount", 270_000, 135_000, 30_000],
    ]);
    expect(s.plan!.managers.map((m) => [m.name, m.rows[1].plan, m.rows[1].fact])).toEqual([
      ["Индира", 6, 1],
      ["Маргулан", 3, 0],
    ]);
    // Без плана — блока нет.
    expect(leadStatsScreen({ period, deals, payments, invoices: [], spend: [], staff: [], visible: () => true, showSpend: true, tz, now }).plan).toBeNull();
  });
});

describe("Распределение прибыли (ФИН)", () => {
  it("как в таблице: 10 % дивиденд, остальное — на двоих", () => {
    expect(payoutOf(1_091_578, { dividend: 10, reserve: 0, partners: 2 })).toEqual({ profit: 1_091_578, dividend: 109_158, reserve: 0, withdraw: 982_420, partners: 2, perPerson: 491_210 });
  });
  it("заморозка не больше остатка; убыток — выводить нечего", () => {
    expect(payoutOf(100_000, { dividend: 10, reserve: 200_000, partners: 2 })).toMatchObject({ dividend: 10_000, reserve: 90_000, withdraw: 0, perPerson: 0 });
    expect(payoutOf(-50_000, { dividend: 10, reserve: 0, partners: 2 })).toMatchObject({ dividend: 0, withdraw: 0 });
  });
  it("разбор настройки с ограничениями", () => {
    expect(parsePayout('{"dividend":10,"reserve":50000,"partners":2}')).toEqual({ dividend: 10, reserve: 50_000, partners: 2 });
    expect(parsePayout('{"dividend":500,"partners":0}')).toEqual({ dividend: 0, reserve: 0, partners: 1 });
    expect(parsePayout("")).toEqual({ dividend: 0, reserve: 0, partners: 1 });
  });
});

describe("Реестр продаж: даты как в таблице", () => {
  it("2-й транш, печать, отправка и получение — днём магазина", () => {
    const row: RegisterRow = { id: "a", number: 1, createdAt: at("2026-11-01"), soldAt: at("2026-11-02"), source: "whatsapp", utm: null, assigneeId: "m1", client: "Аяна", phone: null, plan: "standard", recipient: "Мама", eventDate: null, payForm: null, price: 34_000, dealPaid: 10_000, method: null, stage: "Заказ", stageKind: "won", orderId: "o", orderNumber: 5, orderStatus: "delivered", city: "Алматы", desiredDate: null, orderDue: 24_000, orderPaid: 24_000, quantity: 1, chars: 0, secondPaidAt: at("2026-11-20", 23), printAt: at("2026-11-21"), shippedAt: at("2026-11-24"), deliveredAt: at("2026-11-27") };
    const s = salesRegisterScreen({ rows: [row], staff: [], visible: () => true, contact: () => "", tz });
    expect(s.rows[0]).toMatchObject({ plan: "Стандарт", secondDay: "2026-11-20", printDay: "2026-11-21", shippedDay: "2026-11-24", deliveredDay: "2026-11-27", createdDay: "2026-11-01", recipient: "Мама" });
  });
});
