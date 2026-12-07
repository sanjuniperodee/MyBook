import { coverSpreadGeometry, getFormat, mm, print, PT_TO_MM, spineWidthMm, type BookFormat } from "@/lib/book/formats";

/**
 * Заказ из готовых файлов (книга свёрстана не у нас): менеджер загружает PDF блока и развёртки обложки, они уходят в печать
 * как есть. Здесь — проверка, что файлы подходят под наш переплёт (формат блока, развёртка под его объём), и техзадание.
 */

/** Готовые PDF не больше этого (вместе): идут multipart-запросом (webCrmOrderFiles), nginx пускает до 80 МБ. */
export const CLIENT_FILES_MAX_BYTES = 60 * 1024 * 1024;

/** Допуск размеров, мм: PDF из разных программ округляют размеры по-своему. */
const BLOCK_TOLERANCE_MM = 1.5;
const COVER_TOLERANCE_MM = 2;

const CLIENT_FILES_ERROR = Symbol.for("mybook.client-files-error");

export type ClientFilesErrorCode = "blockPdf" | "blockPages" | "blockSize" | "coverPdf" | "coverPages" | "coverSize";

/** Файлы не подходят для печати: message — по-русски, для менеджера, с тем, что ожидалось. */
export class ClientFilesError extends Error {
  readonly [CLIENT_FILES_ERROR] = true;
  constructor(readonly code: ClientFilesErrorCode, message: string) {
    super(message);
  }
  static is(err: unknown): err is ClientFilesError {
    return typeof err === "object" && err !== null && (err as Record<symbol, unknown>)[CLIENT_FILES_ERROR] === true;
  }
}

export interface ClientFilesInfo {
  format: BookFormat;
  pageCount: number;
  /** Блок с вылетами под обрез (страница больше формата на 2 вылета) или ровно в обрезной формат. */
  blockBleed: boolean;
  spineMm: number;
  coverWidthMm: number;
  coverHeightMm: number;
  coverPages: number;
  /** Блок прислан в A4 и уменьшен до формата книги: во сколько раз. */
  scaledFromA4?: number;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const mmText = (v: number) => r1(v).toString().replace(".", ",");

type PdfPage = { getTrimBox(): { width: number; height: number } };

async function load(data: Buffer, code: "blockPdf" | "coverPdf"): Promise<PdfPage[]> {
  const { PDFDocument } = await import("pdf-lib");
  try {
    const doc = await PDFDocument.load(data, { ignoreEncryption: true, updateMetadata: false });
    return doc.getPages();
  } catch {
    throw new ClientFilesError(code, code === "blockPdf" ? "Файл блока — не PDF или повреждён" : "Файл обложки — не PDF или повреждён");
  }
}

const sizeMm = (p: PdfPage) => {
  const box = p.getTrimBox();
  return { w: box.width * PT_TO_MM, h: box.height * PT_TO_MM };
};

/** Лист A4, мм: такие блоки уменьшаются до формата книги (A4 и A5 пропорциональны — страницы не меняются). */
const A4 = { w: 210, h: 297 };

/**
 * Блок в A4 → блок формата книги с вылетами: каждая страница целиком уменьшается в обрезной формат и ставится по центру,
 * вылет остаётся белым. Не весь блок — стоячие страницы A4 (или формат не A5) — файл возвращается как есть: что с ним не
 * так, скажет inspectClientFiles.
 */
export async function fitA4Block(block: Buffer, formatId: string): Promise<{ block: Buffer; scale: number | null }> {
  const format = getFormat(formatId);
  const keep = { block, scale: null };
  if (format.id !== "a5") return keep;
  const { PDFDocument } = await import("pdf-lib");
  let src;
  try {
    src = await PDFDocument.load(block, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    return keep;
  }
  const pages = src.getPages();
  const isA4 = (page: (typeof pages)[number]) => {
    const s = sizeMm(page);
    return page.getRotation().angle % 360 === 0 && near(s.w, A4.w, BLOCK_TOLERANCE_MM) && near(s.h, A4.h, BLOCK_TOLERANCE_MM);
  };
  if (!pages.length || !pages.every(isA4)) return keep;

  const out = await PDFDocument.create();
  // У пустой страницы может не быть содержимого — такую не встраиваем, в блоке она остаётся пустой.
  const filled = pages.filter((page) => page.node.Contents() !== undefined);
  const boxes = filled.map((page) => {
    const b = page.getTrimBox();
    return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height };
  });
  const embedded = await out.embedPages(filled, boxes);
  const size: [number, number] = [mm(format.widthMm + print.bleedMm * 2), mm(format.heightMm + print.bleedMm * 2)];
  const scale = Math.min(format.widthMm / A4.w, format.heightMm / A4.h);
  let next = 0;
  for (const page of pages) {
    const target = out.addPage(size);
    if (page.node.Contents() === undefined) continue;
    const art = embedded[next++];
    const width = art.width * scale;
    const height = art.height * scale;
    target.drawPage(art, { x: (size[0] - width) / 2, y: (size[1] - height) / 2, width, height });
  }
  return { block: Buffer.from(await out.save()), scale };
}

/** Проверить блок и развёртку обложки под формат книги. Не подходят — ClientFilesError с понятным текстом. */
export async function inspectClientFiles(files: { block: Buffer; cover: Buffer }, formatId: string): Promise<ClientFilesInfo> {
  const format = getFormat(formatId);
  const block = await load(files.block, "blockPdf");
  const pageCount = block.length;
  if (pageCount < 2 || pageCount % 2) throw new ClientFilesError("blockPages", `В блоке ${pageCount} стр. — нужно чётное число страниц`);
  const bleed = print.bleedMm * 2;
  let blockBleed = false;
  for (const [i, page] of block.entries()) {
    const s = sizeMm(page);
    const plain = near(s.w, format.widthMm, BLOCK_TOLERANCE_MM) && near(s.h, format.heightMm, BLOCK_TOLERANCE_MM);
    const withBleed = near(s.w, format.widthMm + bleed, BLOCK_TOLERANCE_MM) && near(s.h, format.heightMm + bleed, BLOCK_TOLERANCE_MM);
    if (!plain && !withBleed)
      throw new ClientFilesError("blockSize", `Страница ${i + 1} блока — ${mmText(s.w)}×${mmText(s.h)} мм, а формат ${format.short} — ${format.widthMm}×${format.heightMm} мм (или ${format.widthMm + bleed}×${format.heightMm + bleed} с вылетами)`);
    if (i === 0) blockBleed = withBleed && !plain;
  }
  const cover = await load(files.cover, "coverPdf");
  if (cover.length < 1 || cover.length > 2) throw new ClientFilesError("coverPages", `В файле обложки ${cover.length} стр. — нужна одна развёртка (и, по желанию, оборот)`);
  const g = coverSpreadGeometry(format, pageCount);
  const s = sizeMm(cover[0]);
  if (!near(s.w, g.width, COVER_TOLERANCE_MM) || !near(s.h, g.height, COVER_TOLERANCE_MM))
    throw new ClientFilesError("coverSize", `Развёртка обложки — ${mmText(s.w)}×${mmText(s.h)} мм, а под блок в ${pageCount} стр. нужна ${mmText(g.width)}×${mmText(g.height)} мм (корешок ${mmText(spineWidthMm(pageCount))} мм)`);
  return { format, pageCount, blockBleed, spineMm: spineWidthMm(pageCount), coverWidthMm: r1(g.width), coverHeightMm: r1(g.height), coverPages: cover.length };
}

/** Техзадание для типографии на заказ из готовых файлов (spec.txt рядом с block.pdf и cover.pdf). */
export function clientFilesSpecText(info: ClientFilesInfo, order: { number: number; title: string; planName?: string; quantity?: number }) {
  const f = info.format;
  const copies = Math.max(1, Math.floor(order.quantity ?? 1));
  const bleed = print.bleedMm * 2;
  return [
    `ТЕХНИЧЕСКОЕ ЗАДАНИЕ НА ПЕЧАТЬ — ЗАКАЗ №${order.number}`,
    ``,
    `Издание: «${order.title}»`,
    `Файлы клиента: книга свёрстана не в MyBooks, печатать как есть`,
    ...(order.planName ? [`Тариф: ${order.planName}`] : []),
    `Тираж: ${copies} экз.${copies > 1 ? " — одинаковые" : ""}`,
    `Формат блока (обрезной): ${f.widthMm}×${f.heightMm} мм`,
    `Объём блока: ${info.pageCount} полос (${info.pageCount / 2} листов), 4+4${info.pageCount % print.pageMultiple ? ` — не кратно ${print.pageMultiple}, при спуске добавить пустые полосы в конец` : ""}`,
    info.blockBleed ? `Вылеты блока: ${print.bleedMm} мм с каждой стороны` : `Вылеты блока: нет — файл ровно в обрезной формат (${f.widthMm}×${f.heightMm} мм, не ${f.widthMm + bleed}×${f.heightMm + bleed})`,
    ...(info.scaledFromA4 ? [`Блок прислан в A4 и уменьшен до ${f.short} (масштаб ${Math.round(info.scaledFromA4 * 100)} %), страницы не менялись`] : []),
    `Переплёт: твёрдый, 7БЦ`,
    ``,
    `ОБЛОЖКА (развёртка): ${mmText(info.coverWidthMm)}×${mmText(info.coverHeightMm)} мм${info.coverPages === 1 ? ", 4+0 — разметки на обороте нет" : ", стр. 2 — оборот"}`,
    `  Отступ по периметру (загиб на картон): ${print.cover.wrapMm} мм`,
    `  Расставы (шарниры): ${print.cover.hingeMm} мм`,
    `  Корешок: ${mmText(info.spineMm)} мм`,
    ``,
    `Файлы:`,
    `  block.pdf — блок, ${info.pageCount} стр.`,
    `  cover.pdf — развёртка обложки`,
    `  layout.pdf — каркас: обложка с рамками крышек и корешка, 1:1`,
    ``,
  ].join("\n");
}
