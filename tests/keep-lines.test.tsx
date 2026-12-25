import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { answerBlocks } from "@/lib/book/answer-blocks";
import { estimateAnswerPages, textMetrics } from "@/lib/book/estimate";
import { splitParagraphsDetailed } from "@/lib/book/inline-photo";
import { contentFingerprint, contentFor, renderInterior, type BookBundle } from "@/modules/production/infrastructure/pdf/render";
import { printFingerprint } from "@/modules/production/infrastructure/pdf/printFingerprint";
import { startBook } from "./doubles/authoring";
import { fixtureBook } from "./fixtures/books";
import { hasTool, textRows } from "./pdf-inspect";

// Строки ответа как набрал автор (books.keep_lines): Enter всегда начинает новую строку — в новых книгах. Прежние книги
// собираются бит в бит: ни содержимое, ни отпечаток согласованного макета не меняются.

const ANSWER = ["мы долго гуляли по набережной и смотрели на огни города", "потом пошёл дождь, и пришлось бежать через весь парк", "", "и мы спрятались под навесом у маленького кафе на углу"].join("\n");
const blocksOf = (answer: string, opts: { keepLines?: boolean; plain?: boolean } = {}) => {
  const { paragraphs, breaks } = splitParagraphsDetailed(answer);
  return answerBlocks(paragraphs, { breaks, ...opts });
};
const withAnswer = (keepLines: boolean, answer = ANSWER): BookBundle => {
  const { bundle } = fixtureBook("classic", "a5", "ru");
  return { ...bundle, photos: [], book: { ...bundle.book, keepLines }, questions: [{ ...bundle.questions[0], answer, media: [] }] };
};

describe("Enter в ответе — новая строка", () => {
  it("прежнее правило склеивает строки со строчной буквы, новое оставляет как набрано", () => {
    expect(blocksOf(ANSWER).map((b) => [b.from, b.to])).toEqual([[0, 2]]);
    expect(blocksOf(ANSWER, { keepLines: true }).map((b) => [b.kind, b.from, b.to])).toEqual([["para", 0, 0], ["para", 1, 1], ["para", 2, 2]]);
    expect(blocksOf(ANSWER, { keepLines: true, plain: true })).toHaveLength(3);
  });

  it("короткий ответ в две строки остаётся в две строки", () => {
    expect(blocksOf("люблю тебя,\nмама")[0]).toMatchObject({ kind: "quote", lines: ["люблю тебя, мама"] });
    expect(blocksOf("люблю тебя,\nмама", { keepLines: true })[0]).toMatchObject({ kind: "quote", lines: ["люблю тебя,", "мама"] });
  });

  it("стихи, списки и обычные абзацы — те же при обоих правилах", () => {
    for (const text of ["Ты и я\nОдна дорога\nНавсегда", "• раз\n• два\nПотом мы уехали домой.", "Первый абзац.\nВторой абзац, он длиннее первого.\n\nТретий."])
      expect(blocksOf(text, { keepLines: true })).toEqual(blocksOf(text));
  });

  it("новая книга — по новому правилу", () => {
    expect(startBook().snapshot().keepLines).toBe(true);
  });

  it("признак доходит до каждого ответа сборки, а у прежних книг ключа нет", () => {
    const items = (keep: boolean) => contentFor(withAnswer(keep)).chapters.flatMap((c) => c.items);
    expect(items(true).every((it) => it.keepLines)).toBe(true);
    expect(items(false).some((it) => "keepLines" in it)).toBe(false);
  });

  it("согласованный до выпуска макет не становится «изменённым»: отпечатки без поля и с ним совпадают", () => {
    const { bundle } = fixtureBook("classic", "a5", "ru");
    const { keepLines: _k, ...before } = bundle.book;
    void _k;
    const old = { ...bundle, book: before as typeof bundle.book };
    expect(printFingerprint(bundle)).toBe(printFingerprint(old));
    expect(contentFingerprint(bundle)).toBe(contentFingerprint(old));
    expect(printFingerprint(withAnswer(true))).not.toBe(printFingerprint(withAnswer(false)));
  });

  it("оценка объёма считает строки по тому же правилу", () => {
    const b = withAnswer(true);
    const c = contentFor(b);
    const m = textMetrics(c.format, c.interior);
    expect(estimateAnswerPages(null, ANSWER, [], m, [], true)).toBeGreaterThan(estimateAnswerPages(null, ANSWER, [], m));
  });

  it.skipIf(!hasTool("pdftotext"))("PDF: каждая строка автора начинается с новой строки", async () => {
    const starts = async (keep: boolean) => {
      const res = await renderInterior(withAnswer(keep), "preview");
      const file = path.join(mkdtempSync(path.join(tmpdir(), "keep-lines-")), "book.pdf");
      writeFileSync(file, res.pdf);
      const rows = textRows(file).flat().map((r) => r.text.trim());
      return ["мы долго", "потом", "и мы"].filter((w) => rows.some((r) => r.startsWith(w)));
    };
    expect(await starts(true)).toEqual(["мы долго", "потом", "и мы"]);
    expect(await starts(false)).toEqual(["мы долго"]);
  });
});
