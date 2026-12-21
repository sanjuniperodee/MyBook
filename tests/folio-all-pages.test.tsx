import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fixtureBook, fixtureVariants, type FixtureBook } from "./fixtures/books";
import { photoNames, useFixtureStorage, variantPhotoNames } from "./fixtures/photos";
import { hasTool, textRows } from "./pdf-inspect";

/**
 * Колонцифра на каждой полосе с содержимым: текст, начальные полосы, фото, альбом, посвящение, оглавление, оборот
 * титула, финал. Без номера — только титул и пустые полосы («немые», как в книгах); счёт идёт и по ним.
 */

const dir = mkdtempSync(path.join(tmpdir(), "mybook-folio-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
let render: typeof import("@/modules/production/infrastructure/pdf/render");
beforeAll(async () => {
  await useFixtureStorage(undefined, [...photoNames, ...variantPhotoNames]);
  render = await import("@/modules/production/infrastructure/pdf/render");
});

async function pages(fb: FixtureBook) {
  const res = await render.renderInterior(fb.bundle, "print");
  const file = path.join(dir, `${fb.key}.pdf`);
  writeFileSync(file, res.pdf);
  return textRows(file);
}

const withGallery = (fb: FixtureBook): FixtureBook => ({ ...fb, bundle: { ...fb.bundle, book: { ...fb.bundle.book, photoPlacement: "end" } } });
const folio = (row: string | undefined) => row?.replace(/[—\s]/g, "");

describe.skipIf(!hasTool("pdftotext"))("PDF: номера на всех полосах", () => {
  const books = [withGallery(fixtureBook("classic", "a5", "ru")), ...fixtureVariants().filter((v) => v.key === "autobiography")];
  for (const fb of books)
    it(`${fb.key}: нижняя строка каждой полосы, кроме титула и пустых, — её номер`, async () => {
      const all = await pages(fb);
      expect(all.length).toBeGreaterThan(8);
      const missing: number[] = [];
      all.forEach((rows, i) => {
        const n = i + 1;
        if (n === 1 || rows.length === 0) return;
        if (folio(rows.at(-1)?.text) !== String(n)) missing.push(n);
      });
      expect(missing, `полосы без номера внизу: ${missing.join(", ")}`).toEqual([]);
      // Титул — без номера.
      expect(all[0].map((r) => folio(r.text))).not.toContain("1");
    });
});

describe("превью: номера на начальной полосе и страницах фото — как в PDF", () => {
  const html = async (el: React.ReactElement) => (await import("react-dom/server")).renderToStaticMarkup(el);
  const kitOf = async (design: string) => {
    const { pageKit } = await import("@/book-view/interior/kit");
    const { pxUnits } = await import("@/book-view/interior/units");
    const { getInteriorDesign } = await import("@/lib/book/interiors");
    const { formats } = await import("@/lib/book/formats");
    return pageKit(getInteriorDesign(design as never), formats.a5, pxUnits(2), "ru");
  };
  const photo = (layout: "bleed" | "full") => ({ id: "p", width: 1200, height: 900, caption: "", layout });
  const plated = (s: string) => /border-radius:999px/.test(s);

  it("начальная полоса: номер есть только если передан; в cinema (тёмная заливка) — светлым цветом подписей", async () => {
    const { OpenerPage } = await import("@/book-view/interior/pages");
    const kit = await kitOf("cinema");
    expect(await html(<OpenerPage kit={kit} number={3} title="Глава" />)).not.toMatch(/>\s*15\s*</);
    const page = await html(<OpenerPage kit={kit} number={3} title="Глава" folio={15} />);
    expect(page).toMatch(/>15</);
    expect(page.toLowerCase()).toContain(kit.design.opener.fill!.muted.toLowerCase());
  });

  it("фото под обрез — номер на плашке; обычная фотостраница — без плашки", async () => {
    const { PhotoPage } = await import("@/book-view/interior/pages");
    const kit = await kitOf("classic");
    const bleed = await html(<PhotoPage kit={kit} photos={[photo("bleed")]} folio={22} />);
    expect(bleed).toMatch(/>22</);
    expect(plated(bleed)).toBe(true);
    const full = await html(<PhotoPage kit={kit} photos={[photo("full")]} folio={23} />);
    expect(full).toMatch(/>23</);
    expect(plated(full)).toBe(false);
  });
});

describe.skipIf(!hasTool("pdftotext"))("PDF: номер на полосе с рамкой — внутри рамки, не на её линии", () => {
  for (const design of ["vintage", "luxe", "airmail"] as const)
    it(`${design}: посвящение и финал`, async () => {
      const { frameInner } = await import("@/lib/book/interior-art");
      const { pageBox } = await import("@/lib/book/page-geometry");
      const { getInteriorDesign } = await import("@/lib/book/interiors");
      const { formats, mm, print } = await import("@/lib/book/formats");
      const fb = fixtureBook(design, "a5", "ru");
      const all = await pages(fb);
      const inner = frameInner(getInteriorDesign(design).frame, pageBox(formats.a5, 0));
      expect(inner).toBeGreaterThan(0);
      // Линия рамки от верха листа PDF (с вылетом), pt; низ строки номера должен быть выше неё.
      const line = mm(print.bleedMm + formats.a5.heightMm - inner);
      // Финал — последняя непустая полоса: за ним — пустые до кратности тетради.
      for (const i of [2, all.findLastIndex((rows) => rows.length > 0)]) {
        const last = all[i].at(-1)!;
        expect(folio(last.text)).toBe(String(i + 1));
        expect(last.bottom, `полоса ${i + 1}`).toBeLessThan(line);
      }
    });
});

describe("номер уходит с орнамента внизу полосы (редакция оформления)", () => {
  it("в центре орнамент — номер к внешнему краю; у края — в центр; ниже полосы номера — на месте", async () => {
    const { folioSide } = await import("@/lib/book/typesetting");
    const { formats } = await import("@/lib/book/formats");
    const f = formats.a5;
    const low = (x: number) => ({ x, y: f.heightMm - 14, w: 12, h: 12 });
    expect(folioSide(f, "center", true, low(f.widthMm / 2 - 6))).toBe("right");
    expect(folioSide(f, "center", false, low(f.widthMm / 2 - 6))).toBe("left");
    expect(folioSide(f, "outer", false, low(14))).toBe("center");
    expect(folioSide(f, "outer", true, low(14))).toBe("right");
    expect(folioSide(f, "center", true, { x: f.widthMm / 2 - 6, y: 20, w: 12, h: 12 })).toBe("center");
  });
});
