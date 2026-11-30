import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formats, MM_TO_PT, type FormatId } from "@/lib/book/formats";
import { getInteriorDesign, interiorDesigns, type InteriorId } from "@/lib/book/interiors";
import { DEDICATION_MAX } from "@/lib/content/kinds";
import { dedicationFit } from "@/lib/book/dedication-fit";
import { DISPLAY_TOP, interiorSizes } from "@/lib/book/typesetting";
import { interiorMetrics } from "@/lib/book/page-geometry";
import { estimatePages } from "@/lib/book/estimate";
import { contentFor, renderInterior } from "@/modules/production/infrastructure/pdf/render";
import { fixtureBook } from "./fixtures/books";
import { hasTool, textRows } from "./pdf-inspect";

// Обращение №62 (30.11.2026): посвящение в ~90 слов стояло кеглем дизайна с 34 % высоты полосы и уходило за её край —
// в PDF пропадало последнее слово. Теперь длинное посвящение поднимается и уменьшается (dedication-fit.ts).

const formatIds = Object.keys(formats) as FormatId[];
const LAST = "напоследок.";
/** Посвящение в DEDICATION_MAX знаков, последним — слово LAST (такого в тексте больше нет). */
const LONG = (() => {
  const words = "Моей дорогой и единственной, которая всегда рядом, верит в меня, держит за руку в самые трудные дни и смотрит на мир добрыми глазами".split(" ");
  let s = "";
  for (let i = 0; s.length + LAST.length + 12 < DEDICATION_MAX; i++) s += `${words[i % words.length]} `;
  return `${s}${LAST}`;
})();

describe("dedicationFit", () => {
  it("короткое посвящение — как раньше: кегль дизайна и верх на DISPLAY_TOP во всех оформлениях и форматах", () => {
    const changed: string[] = [];
    for (const design of interiorDesigns)
      for (const format of formatIds)
        for (const text of ["Маме — с любовью.", "Моим детям и внукам,\nчтобы помнили, откуда они родом."]) {
          const fit = dedicationFit(formats[format], design, text);
          if (fit.size !== interiorSizes(design, interiorMetrics[format].scale).dedication || fit.top !== DISPLAY_TOP.dedication) changed.push(`${design.id}/${format}`);
        }
    expect(changed).toEqual([]);
  });

  it("длинное посвящение не опускается ниже прежнего и не мельче 60 % кегля дизайна; в книге обращения — поднято", () => {
    expect(dedicationFit(formats.a5, getInteriorDesign("romance"), LONG).top).toBeLessThan(DISPLAY_TOP.dedication);
    for (const design of interiorDesigns)
      for (const format of formatIds) {
        const fit = dedicationFit(formats[format], design, LONG);
        const size = interiorSizes(design, interiorMetrics[format].scale).dedication;
        expect(fit.top).toBeLessThanOrEqual(DISPLAY_TOP.dedication);
        expect(fit.top).toBeGreaterThan(0);
        expect(fit.size).toBeGreaterThanOrEqual(size * 0.6 - 0.01);
        expect(fit.size).toBeLessThanOrEqual(size);
      }
  });

  // PDF: книга обращения (romance, A5) и самое тесное по расчёту сочетание оформления и формата.
  const tightest = (() => {
    let best = { design: "romance" as InteriorId, format: "a5" as FormatId, k: Infinity };
    for (const design of interiorDesigns)
      for (const format of formatIds) {
        const k = dedicationFit(formats[format], design, LONG).size / interiorSizes(design, interiorMetrics[format].scale).dedication;
        if (k < best.k) best = { design: design.id, format, k };
      }
    return best;
  })();

  for (const [design, format] of [["romance", "a5"], [tightest.design, tightest.format]] as [InteriorId, FormatId][])
    it.skipIf(!hasTool("pdftotext"))(`PDF ${design}/${format}: посвящение целиком на своей полосе, последнее слово — в полосе набора`, async () => {
      const { bundle } = fixtureBook(design, format, "ru");
      const withDedication = (dedication: string) => ({ ...bundle, photos: [], book: { ...bundle.book, coverPhotoId: null, dedication } });
      const res = await renderInterior(withDedication(LONG), "preview");
      // Длинное посвящение — та же одна полоса, что и короткое: объём и оценка объёма (+1 полоса) не меняются.
      const short = await renderInterior(withDedication("Маме."), "preview");
      expect(res.contentPages).toBe(short.contentPages);
      expect(estimatePages(contentFor(withDedication(LONG)))).toBe(estimatePages(contentFor(withDedication("Маме."))));
      const file = path.join(mkdtempSync(path.join(tmpdir(), "dedication-")), "block.pdf");
      writeFileSync(file, res.pdf);
      const pages = textRows(file);
      const page = pages.findIndex((rows) => rows.some((r) => r.text.includes("Моей дорогой")));
      expect(page).toBeGreaterThanOrEqual(0);
      const rows = pages[page];
      const last = rows.find((r) => r.text.includes(LAST));
      expect(last, rows.map((r) => r.text).join("\n")).toBeDefined();
      const bottom = (formats[format].heightMm - interiorMetrics[format].marginBottom) * MM_TO_PT;
      expect(last!.bottom).toBeLessThanOrEqual(bottom);
      // Посвящение не перетекло на следующую полосу.
      expect(pages[page + 1].some((r) => r.text.includes("единственной"))).toBe(false);
    }, 120_000);
});
