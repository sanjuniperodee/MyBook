import { describe, expect, it } from "vitest";
import { applyProofFixes, bookSpellWords, proofreadBook, type ProofSection } from "@/lib/proofread/book";
import { proofClientMessage } from "@/modules/authoring/domain";

const sections: ProofSection[] = [
  { id: "q1", chapter: "Детство", heading: "Первое воспоминание", answer: "Мы пашли в парк , и там было здорово." },
  { id: "q2", chapter: "Детство", heading: "Школа", answer: "" },
];

describe("корректура всей книги", () => {
  it("слова для словаря — уникальные русские строчные", () => {
    expect(bookSpellWords(sections, "ru")).toContain("пашли");
    expect(bookSpellWords(sections, "ru")).not.toContain("Мы");
    expect(bookSpellWords(sections, "kk")).toEqual([]);
  });

  it("находит опечатку словаря и пробел перед запятой, с контекстом и разделом", () => {
    const items = proofreadBook(sections, "ru", { пашли: ["пошли", "пашни"] });
    const spell = items.find((i) => i.found === "пашли")!;
    expect(spell).toMatchObject({ questionId: "q1", chapter: "Детство", heading: "Первое воспоминание", replacement: "пошли", kind: "spelling" });
    expect(spell.before).toBe("Мы ");
    expect(items.find((i) => i.rule === "spaceBefore")).toMatchObject({ found: " ", replacement: "", after: ", и там было здорово." });
  });

  it("слово без вариантов словаря — в списке, но без замены", () => {
    const items = proofreadBook(sections, "ru", { пашли: [] });
    expect(items.find((i) => i.found === "пашли")?.replacement).toBeNull();
  });

  it("правки пачкой: с конца, изменённое место пропускается", () => {
    const text = "Мы пашли в парк , и там";
    const r = applyProofFixes(text, [
      { start: 3, end: 8, found: "пашли", replacement: "пошли" },
      { start: 15, end: 17, found: " ,", replacement: "," },
      { start: 0, end: 2, found: "Вы", replacement: "Мы" },
    ]);
    expect(r).toEqual({ text: "Мы пошли в парк, и там", applied: 2, skipped: 1 });
  });

  it("сообщение клиенту: пункты по номерам, ссылка на согласование и ответственность автора", () => {
    const items = proofreadBook(sections, "ru", { пашли: ["пошли"] });
    const text = proofClientMessage({ title: "Книга мамы", items, approveUrl: "https://mybooks.kz/orders/1" });
    expect(text).toContain("«Книга мамы»");
    expect(text).toMatch(/1\. Детство · Первое воспоминание: «Мы \*пашли\* в парк/);
    expect(text).toContain("https://mybooks.kz/orders/1");
    expect(text).toContain("отвечает автор");
    expect(text.length).toBeLessThan(4000);
  });

  it("длинный список режется под лимит WhatsApp", () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ chapter: "Глава", heading: `Раздел ${i}`, found: "ашибка", replacement: "ошибка", before: "тут какая-то ", after: " в тексте" }));
    const text = proofClientMessage({ title: "Т", items: many, approveUrl: null });
    expect(text.length).toBeLessThanOrEqual(4000);
    expect(text).toMatch(/и ещё \d+/);
  });
});
