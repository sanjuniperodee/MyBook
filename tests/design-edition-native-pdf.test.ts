import { createHash } from "node:crypto";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { expect, it } from "vitest";
import { renderCover, renderInterior } from "@/modules/production/infrastructure/pdf/render";
import { fixtureBook } from "./fixtures/books";

const opus = "53d20fdb2c2f5ba43e0ab8ebffde42aa25adbcf94d371c64703cff744f663e5a";
function jpegHashes(doc: PDFDocument) {
  return doc.context.enumerateIndirectObjects().flatMap(([, object]) =>
    object instanceof PDFRawStream && object.dict.get(PDFName.of("Filter"))?.toString() === "/DCTDecode"
      ? [createHash("sha256").update(object.getContents()).digest("hex")] : []);
}

it("a saved Herbarium edition prints the exact native opener image and a complete cover spread", async () => {
  // No review setter, synthetic customer pictures, database, or environment overrides.
  const { bundle: b } = fixtureBook("herbariumopalv1-pages", "a5", "ru");
  const bundle = { ...b, questions: b.questions.filter((q) => q.answer).slice(0, 2), photos: [], letters: [] };
  const interior = await renderInterior(bundle, "print");
  const spread = await renderCover(bundle, interior.pageCount, "print");
  const [pages, cover] = await Promise.all([PDFDocument.load(interior.pdf), PDFDocument.load(spread.pdf)]);
  expect(pages.getPageCount()).toBe(interior.pageCount);
  expect(interior.chapterPages).not.toEqual({});
  expect(jpegHashes(pages)).toContain(opus);
  expect(cover.getPageCount()).toBe(1);
  expect(cover.getPage(0).getWidth()).toBeGreaterThan(2 * pages.getPage(0).getTrimBox().width);
  // The cover process rasterizes the SVG plus textures to a single print image; its source
  // front/spine bytes are asserted independently through the production cover artwork path.
  expect(cover.context.enumerateIndirectObjects().some(([, item]) =>
    item instanceof PDFRawStream && item.dict.get(PDFName.of("Subtype"))?.toString() === "/Image")).toBe(true);
});
