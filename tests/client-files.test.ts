import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { coverSpreadGeometry, formats, MM_TO_PT } from "@/lib/book/formats";
import { CLIENT_FILES_MAX_BYTES, ClientFilesError, clientFilesSpecText, fitA4Block, inspectClientFiles } from "@/modules/production/application/clientFiles";
import { job, setup } from "./doubles/production";

/** PDF из n страниц w×h мм. */
async function pdf(n: number, w: number, h: number) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < n; i++) doc.addPage([w * MM_TO_PT, h * MM_TO_PT]);
  return Buffer.from(await doc.save());
}

const a5 = formats.a5;

async function clientFiles(pages = 114) {
  const g = coverSpreadGeometry(a5, pages);
  return { block: await pdf(pages, a5.widthMm, a5.heightMm), cover: await pdf(1, g.width, g.height) };
}

async function codeOf(p: Promise<unknown>) {
  try {
    await p;
    return null;
  } catch (err) {
    return ClientFilesError.is(err) ? err.code : String(err);
  }
}

describe("заказ из готовых файлов клиента: проверка PDF", () => {
  it("блок A5 и развёртка под его объём подходят (как файлы Dilroz: 114 стр., 348,3×247)", async () => {
    const info = await inspectClientFiles(await clientFiles(114), "a5");
    expect(info).toMatchObject({ pageCount: 114, blockBleed: false, spineMm: 4.3, coverWidthMm: 348.3, coverHeightMm: 247, coverPages: 1 });
  });

  it("блок с вылетами тоже подходит", async () => {
    const g = coverSpreadGeometry(a5, 40);
    const info = await inspectClientFiles({ block: await pdf(40, 154, 216), cover: await pdf(2, g.width, g.height) }, "a5");
    expect(info.blockBleed).toBe(true);
  });

  it("не тот формат, нечётные страницы, развёртка под другой объём и не PDF — отказ с текстом", async () => {
    const good = await clientFiles(114);
    expect(await codeOf(inspectClientFiles({ ...good, block: await pdf(114, 210, 297) }, "a5"))).toBe("blockSize");
    expect(await codeOf(inspectClientFiles({ ...good, block: await pdf(113, 148, 210) }, "a5"))).toBe("blockPages");
    expect(await codeOf(inspectClientFiles({ ...good, block: await pdf(300, 148, 210) }, "a5"))).toBe("coverSize");
    expect(await codeOf(inspectClientFiles({ ...good, cover: Buffer.from("not a pdf") }, "a5"))).toBe("coverPdf");
    const err = await inspectClientFiles({ ...good, block: await pdf(300, 148, 210) }, "a5").catch((e: Error) => e);
    expect((err as Error).message).toContain("под блок в 300 стр.");
  });

  it("техзадание говорит, что вылетов нет и объём не кратен 4", async () => {
    const info = await inspectClientFiles(await clientFiles(114), "a5");
    const text = clientFilesSpecText(info, { number: 190, title: "Dilroz", planName: "Премиум" });
    expect(text).toContain("ЗАКАЗ №190");
    expect(text).toContain("Вылеты блока: нет");
    expect(text).toContain("не кратно 4");
  });
});

describe("заказ из готовых файлов клиента: файлы заказа", () => {
  it("лежат как есть и никогда не пересобираются из книги", async () => {
    const t = setup();
    const files = await clientFiles(114);
    const spec = await t.printFiles.importClientFiles({ ...job, title: "Dilroz", format: "a5" }, files);
    expect(spec.fingerprint).toMatch(/^files:[0-9a-f]{16}$/);
    expect(spec).toMatchObject({ pageCount: 114, spineMm: 4.3, coverWidthMm: 348.3 });
    expect(await t.printFiles.isClientFiles(job.orderId)).toBe(true);

    // Ни прогрев после оплаты, ни «Сгенерировать заново», ни выдача согласованной версии книгу не рендерят.
    expect(await t.printFiles.prepare(job, { force: true })).toBeNull();
    expect(await t.printFiles.prepare(job, { fingerprint: spec.fingerprint })).toBeNull();
    expect((await t.printFiles.warmUp(job)).status).toBe("cached");
    expect(t.renderer.calls.filter((c) => c.startsWith("package") || c.startsWith("reading"))).toEqual([]);

    expect(await t.printFiles.getFile(job, "block")).toEqual(files.block);
    expect(await t.printFiles.getFile(job, "cover")).toEqual(files.cover);
    expect(await t.printFiles.getFile(job, "reading")).toEqual(files.block);
    expect((await t.printFiles.getFile(job, "spec")).toString("utf8")).toContain("Файлы клиента");
    // Согласование макета сверяется с файлами, а не с пустой книгой.
    expect(await t.printFiles.fingerprint(job.bookId)).toBe(spec.fingerprint);
  });

  it("файлы не подошли — в заказ ничего не записано", async () => {
    const t = setup();
    const files = await clientFiles(114);
    await expect(t.printFiles.importClientFiles({ ...job, title: "x", format: "a5" }, { ...files, block: await pdf(114, 176, 250) })).rejects.toThrow();
    expect(await t.printFiles.isClientFiles(job.orderId)).toBe(false);
    expect(await t.printFiles.fingerprint(job.bookId)).toBe("fp1");
  });
});

describe("заказ из готовых файлов клиента: блок в A4", () => {
  /** A4 с рисунком, одна страница в середине — без содержимого. */
  async function a4(pages: number) {
    const doc = await PDFDocument.create();
    for (let i = 0; i < pages; i++) {
      const page = doc.addPage([210 * MM_TO_PT, 297 * MM_TO_PT]);
      if (i !== 1) page.drawRectangle({ x: 40, y: 40, width: 200, height: 300 });
    }
    return Buffer.from(await doc.save());
  }

  it("уменьшается до A5 с вылетом 3 мм, страницы и их число те же", async () => {
    const fitted = await fitA4Block(await a4(40), "a5");
    expect(fitted.scale).toBeCloseTo(148 / 210, 3);
    const out = await PDFDocument.load(fitted.block);
    expect(out.getPageCount()).toBe(40);
    const { width, height } = out.getPage(0).getSize();
    expect(width / MM_TO_PT).toBeCloseTo(154, 1);
    expect(height / MM_TO_PT).toBeCloseTo(216, 1);
    const g = coverSpreadGeometry(a5, 40);
    const info = await inspectClientFiles({ block: fitted.block, cover: await pdf(1, g.width, g.height) }, "a5");
    expect(info.blockBleed).toBe(true);
  });

  it("не A4 (или только часть страниц A4) — файл не трогается", async () => {
    const block = await pdf(4, 148, 210);
    expect(await fitA4Block(block, "a5")).toEqual({ block, scale: null });
    const mixed = await PDFDocument.create();
    mixed.addPage([210 * MM_TO_PT, 297 * MM_TO_PT]);
    mixed.addPage([148 * MM_TO_PT, 210 * MM_TO_PT]);
    expect((await fitA4Block(Buffer.from(await mixed.save()), "a5")).scale).toBeNull();
    const junk = Buffer.from("not a pdf");
    expect(await fitA4Block(junk, "a5")).toEqual({ block: junk, scale: null });
  });

  it("в заказ ложится уже A5, в техзадании это сказано; файл больше 7 МБ принимается", async () => {
    const t = setup();
    const g = coverSpreadGeometry(a5, 40);
    const doc = await PDFDocument.load(await a4(40));
    await doc.attach(randomBytes(8 * 1024 * 1024), "big.bin");
    const block = Buffer.from(await doc.save());
    expect(block.length).toBeGreaterThan(7 * 1024 * 1024);
    expect(block.length).toBeLessThan(CLIENT_FILES_MAX_BYTES);
    const spec = await t.printFiles.importClientFiles({ ...job, title: "Дзюдо", format: "a5" }, { block, cover: await pdf(1, g.width, g.height) });
    expect(spec.pageCount).toBe(40);
    const stored = await PDFDocument.load(await t.printFiles.getFile(job, "block"));
    expect(stored.getPage(0).getWidth() / MM_TO_PT).toBeCloseTo(154, 1);
    expect((await t.printFiles.getFile(job, "spec")).toString("utf8")).toContain("Блок прислан в A4 и уменьшен до A5 (масштаб 70 %)");
  });
});
