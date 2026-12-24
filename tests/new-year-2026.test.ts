import { describe, expect, it } from "vitest";
import { getDeliveryOptions, isQuotedDelivery } from "@/config/site";
import { messagesFor } from "@/i18n/messages";
import { buildHubDeadline } from "@/lib/book/web-book-row";
import { deadlineHintsOff } from "@/lib/occasions";
import { buildWizardDeadlineView } from "@/modules/authoring/ui/wizardView";
import { deadlinePlan } from "@/modules/messaging/domain/botEngine";
import { draftEmails } from "@/modules/notifications/domain/lifecycle";
import { inCrmOrder } from "@/shared/domain/pricing";

const m = messagesFor("ru");
const paused = new Date("2026-12-24T12:00:00+05:00");
const resumed = new Date("2027-01-01T00:00:00+05:00");

describe("перед Новым 2027 годом сроки клиенту не называются", () => {
  it("окно — с 24 декабря по конец года по Алматы, только для новогодних дат", () => {
    expect(deadlineHintsOff("2026-12-31", new Date("2026-12-23T23:59:00+05:00"))).toBe(false);
    expect(deadlineHintsOff("2026-12-31", new Date("2026-12-24T00:00:00+05:00"))).toBe(true);
    expect(deadlineHintsOff("2027-01-10", new Date("2026-12-31T23:59:00+05:00"))).toBe(true);
    expect(deadlineHintsOff("2027-01-11", paused)).toBe(false);
    expect(deadlineHintsOff("2027-01-05", resumed)).toBe(false);
  });

  it("кабинет и мастер книги молчат про новогоднюю дату и считают остальные", () => {
    expect(buildHubDeadline("newyear", "2026-12-31", 0, m, paused)).toBeNull();
    expect(buildWizardDeadlineView("newyear", "2026-12-31", m, paused).text).toBeNull();
    expect(buildHubDeadline("birthday", "2027-03-01", 0, m, paused)).not.toBeNull();
    expect(buildWizardDeadlineView("birthday", "2027-01-15", m, resumed).text).not.toBeNull();
  });

  it("напоминание «закажите до…» клиенту не уходит", () => {
    const draft = { bookId: "b", title: "Книга", firstEmpty: null, theme: "mom", occasion: "birthday", occasionDate: "2027-01-05", hasOrder: false, answered: 0, words: 0, updatedAt: paused, remindedAt: null };
    expect(draftEmails(draft, paused).map((e) => e.kind)).not.toContain("deadline");
    // Та же книга после окна: до заказа остаются считаные дни — письмо есть.
    expect(draftEmails({ ...draft, occasionDate: "2027-01-15" }, resumed).map((e) => e.kind)).toContain("deadline");
  });
});

describe("бот про новогодние сроки молчит", () => {
  const sell = { writeDays: 3, deliveryDays: 3 };
  const production = { standard: "5–7", premium: "3–4" };

  it("не считает, успеет ли книга к новогодней дате", () => {
    expect(deadlinePlan("2026-12-31", paused, "Asia/Almaty", sell, production)).toBeNull();
    expect(deadlinePlan("2027-03-08", paused, "Asia/Almaty", sell, production)?.kind).toBe("ok");
  });
});

describe("Kaspi Постомат", () => {
  it("есть среди способов доставки, стоимость считает менеджер", () => {
    expect(getDeliveryOptions().map((d) => d.id)).toEqual(["courier", "post", "postomat", "pickup", "abroad"]);
    expect(isQuotedDelivery("postomat")).toBe(true);
    expect(m.common.delivery.postomat.name).toBe("Kaspi Постомат");
  });
});

describe("порядок тарифов в CRM", () => {
  const ids = (list: string[]) => inCrmOrder(list.map((id) => ({ id }))).map((p) => p.id);

  it("Базовый стоит перед Стандартом, остальные на своих местах", () => {
    expect(ids(["standard", "basic", "premium"])).toEqual(["basic", "standard", "premium"]);
    expect(ids(["standard", "basic", "premium", "digital", "hardcover"])).toEqual(["basic", "standard", "premium", "digital", "hardcover"]);
  });

  it("если одного из пары нет, список не меняется", () => {
    expect(ids(["standard", "premium"])).toEqual(["standard", "premium"]);
    expect(ids(["basic", "premium"])).toEqual(["basic", "premium"]);
  });
});
