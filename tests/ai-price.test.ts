import { describe, expect, it } from "vitest";
import { aiPricePass, type AiPriceDeps } from "@/modules/sales/application/aiPrice";
import { normalizeQuotedPrice, priceInText } from "@/modules/assistant/domain";
import { AI_PRICE, aiFlagOn } from "@/shared/domain/aiCrm";
import { formatPrice } from "@/config/site";

// Ожидаемая сумма сделки (crm.aiPrice): цена, названная клиенту в переписке, пока бюджета нет.
const out = (text: string, id = "m") => ({ id, direction: "out" as const, text, at: "2026-11-30T10:00:00Z" });
const inn = (text: string, id = "i") => ({ id, direction: "in" as const, text, at: "2026-11-30T10:00:00Z" });

describe("цена в тексте", () => {
  it("с пробелами, точкой, «к» и «тыс»; не часть другого числа", () => {
    expect(priceInText(34000, "Ваша книга MYBOOKS: 34 000 ₸ вместо 45 000 ₸")).toBe(true);
    expect(priceInText(34000, "итого 34000тг")).toBe(true);
    expect(priceInText(34000, "34.000 тенге")).toBe(true);
    expect(priceInText(34000, "выйдет 34к")).toBe(true);
    expect(priceInText(30000, "30 тыс с доставкой")).toBe(true);
    expect(priceInText(34000, "134 000 ₸")).toBe(false);
    expect(priceInText(34000, "45 000 ₸")).toBe(false);
  });
});

describe("ответ модели о цене", () => {
  const messages = [inn("Хорошо, по ценам?"), out("📚 Ваша книга MYBOOKS: 34 000 ₸ вместо 45 000 ₸ ❤️", "m1"), inn("Можно частями 10 000?", "m2")];
  it("принимает цену из нашего сообщения с дословной цитатой", () => {
    expect(normalizeQuotedPrice({ price: 34000, message: 2, quote: "Ваша книга MYBOOKS: 34 000 ₸" }, messages)).toMatchObject({ price: 34000, message: { id: "m1" } });
  });
  it("отбрасывает: сообщение клиента, цитата не из сообщения, числа нет в цитате, цена вне пределов", () => {
    expect(normalizeQuotedPrice({ price: 10000, message: 3, quote: "частями 10 000" }, messages)).toBeNull();
    expect(normalizeQuotedPrice({ price: 34000, message: 2, quote: "книга стоит 34 000" }, messages)).toBeNull();
    expect(normalizeQuotedPrice({ price: 45000, message: 2, quote: "Ваша книга MYBOOKS: 34 000 ₸" }, messages)).toBeNull();
    expect(normalizeQuotedPrice({ price: 900, message: 2, quote: "Ваша книга" }, messages)).toBeNull();
    expect(normalizeQuotedPrice({ price: 0, message: 0, quote: "" }, messages)).toBeNull();
    expect(normalizeQuotedPrice("мусор", messages)).toBeNull();
  });
});

function deps(over: Partial<AiPriceDeps> = {}) {
  const log: string[] = [];
  const d: AiPriceDeps = {
    enabled: async () => true,
    configured: async () => true,
    checkedToday: async () => 0,
    candidates: async (limit) => (log.push(`limit:${limit}`), ["d1", "d2", "d3"]),
    markChecked: async (id) => void log.push(`checked:${id}`),
    find: async (id) => (id === "d1" ? { price: 34000, quote: "34 000 ₸ вместо 45 000" } : id === "d2" ? null : { price: 30000, quote: "30 000 ₸" }),
    set: async (id, amount) => (log.push(`set:${id}:${amount}`), id !== "d3"),
    note: async (id, text) => void log.push(`note:${id}:${text}`),
    logError: (err) => void log.push(`error:${String(err)}`),
    ...over,
  };
  return { d, log };
}

describe("проход «ожидаемая сумма»", () => {
  it("отметка до запроса; запись в ленту — только если сумма изменилась", async () => {
    const { d, log } = deps();
    expect(await aiPricePass(d)).toBe(1);
    expect(log).toEqual([
      `limit:${AI_PRICE.batch}`,
      "checked:d1",
      "set:d1:34000",
      `note:d1:ИИ: ожидаемая сумма ≈ ${formatPrice(34000)}. цена, которую назвали клиенту — «34 000 ₸ вместо 45 000».`,
      "checked:d2",
      "checked:d3",
      "set:d3:30000",
    ]);
  });
  it("выключен, модель не подключена или дневной лимит исчерпан — ничего не делает", async () => {
    for (const over of [{ enabled: async () => false }, { configured: async () => false }, { checkedToday: async () => AI_PRICE.perDay }]) {
      const { d, log } = deps(over);
      expect(await aiPricePass(d)).toBe(0);
      expect(log).toEqual([]);
    }
  });
  it("ошибка модели по одной сделке не останавливает остальные", async () => {
    const { d, log } = deps({ find: async (id) => (id === "d1" ? Promise.reject(new Error("timeout")) : { price: 30000, quote: "30 000" }) });
    expect(await aiPricePass(d)).toBe(1);
    expect(log).toContain("error:Error: timeout");
    expect(log).toContain("set:d2:30000");
  });
  it("включено по умолчанию: пусто — включено, «off» — выключено", () => {
    expect(aiFlagOn("crm.aiPrice", null)).toBe(true);
    expect(aiFlagOn("crm.aiPrice", "off")).toBe(false);
    expect(aiFlagOn("crm.aiCard", null)).toBe(false);
  });
});
