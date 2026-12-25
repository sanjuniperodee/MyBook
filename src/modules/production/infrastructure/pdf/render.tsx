import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { PDFDocument, rgb } from "pdf-lib";
import sharp, { type OverlayOptions } from "sharp";
import type { Book, BookChapter, BookLetter, BookQuestion, Photo } from "@/shared/infrastructure/db/schema";
import { messagesFor } from "@/i18n/messages";
import { coverPhotoIds, getCoverTemplate, renderCoverSvg } from "@/lib/book/covers";
import { coverNames, printedCoverTitle } from "@/lib/book/cover-names";
import { coverAssets, coverImageHref, coverPhotoResized } from "../coverPhotos";
import { layerRect, ownSpreadArt, parseCoverBack, parseCoverDesign, printedLayers, repeatedFrontLayers, templateForCover, type CoverBack, type CoverDesign, type CoverTexts } from "@/lib/book/cover-design";
import type { CoverTemplate } from "@/lib/book/covers";
import {
  coverFrontGeometry,
  coverSpreadGeometry,
  coverSpreadZones,
  getFormat,
  mm,
  print,
  printablePageCount,
  spineWidthMm,
  type CoverGeometry,
} from "@/lib/book/formats";
import { blankBeforeOpener, openersSide, photoAreaMm, photoPages, toPhotoItem, type BookContent, type PhotoItem } from "@/lib/book/layout";
import { printableText } from "@/lib/book/printable";
import { buildBookContent } from "@/lib/book/book-content";
import { estimatePages } from "@/lib/book/estimate";
import { emptyFlow, refineBlanks, type FlowDecisions, type FlowLayout } from "@/lib/book/flow-decisions";
import { interiorMetrics, textArea } from "@/lib/book/page-geometry";
import { FLOW_PASSES, flowMinLead, interiorSizes } from "@/lib/book/typesetting";
import { OPENER_FOCUS, openerPhotoPlan, photoArea, photoPagePlan, type PhotoCell } from "@/lib/book/photo-pages";
import { cropOr, fillFocus } from "@/lib/book/photo-crop";
import { cropRect, inlineBox, normalizeStyle } from "@/lib/book/inline-photo";
import { getFile } from "@/shared/infrastructure/storage";
import { bakeFrame } from "./frame";
import { frameKey, parseFrames } from "@/lib/book/photo-frame";
import type { PhotoSpec } from "@/lib/book/covers/svg-kit";
import { backArtSvg, backContent, backPhotoIds, designBack, layeredBack, type BackDesign } from "@/lib/book/cover-back";
import { CoverDocument, CoverReverseDocument } from "@/modules/production/infrastructure/pdf/cover";
import { ensureFonts, renderPdf } from "@/modules/production/infrastructure/pdf/fonts";
import { slots } from "@/modules/production/infrastructure/pdf/queue";
import { InteriorDocument, type PreparedImage } from "@/modules/production/infrastructure/pdf/interior";
import { DraftBook } from "@/modules/production/infrastructure/pdf/drafts";
import { readLayout, refineDropCaps, refineFlow } from "@/modules/production/infrastructure/pdf/flow";
import { readPages } from "@/modules/production/infrastructure/pdf/pages";
import { GALLERY_KEY, tocKey } from "@/lib/book/toc";
import type { BookBuildManifest, BookBuildPage, PageZone } from "@/lib/book/book-build";
import { readZones } from "./zones";
import type { RenderReport } from "../../application/RenderProgress";

export type RenderMode = "print" | "preview" | "reading";

/** Книга со всем содержимым — бандл из read-модели Authoring (`authoring.queries.bundle`). */
export interface BookBundle {
  book: Book;
  questions: BookQuestion[];
  /** Главы своей книги по порядку (у книг с банком — пусто): без них своя книга напечаталась бы «без названия». */
  chapters: BookChapter[];
  photos: Photo[];
  letters?: BookLetter[];
}

/** preview — экранная сборка: та же вёрстка, что в печати (вылеты те же), облегчённые фото и без водяного знака (он ставится поверх). */
const modeSettings: Record<RenderMode, { dpi: number; bleed: number; source: "full" | "thumb" }> = {
  print: { dpi: print.dpi, bleed: print.bleedMm, source: "full" },
  preview: { dpi: 110, bleed: print.bleedMm, source: "thumb" },
  reading: { dpi: 200, bleed: 0, source: "full" },
};

/** Сколько снимков готовить одновременно (см. prepareImages). */
const IMAGE_CONCURRENCY = 3;

async function prepareImages(content: BookContent, mode: RenderMode, bleedMm: number): Promise<Map<string, PreparedImage>> {
  const { dpi, source } = modeSettings[mode];
  const inlineIds = new Set(content.chapters.flatMap((c) => c.items.flatMap((it) => (it.photos ?? []).map((p) => p.id))));
  const all: PhotoItem[] = [
    ...content.chapters.flatMap((c) => [...(c.openerPhoto ? [c.openerPhoto] : []), ...c.photos, ...c.items.flatMap((it) => [...(it.photos ?? []), ...(it.photoBefore ? [it.photoBefore] : [])])]),
    ...content.galleryPhotos,
    ...(content.galleryOpenerPhoto ? [content.galleryOpenerPhoto] : []),
  ];
  const pxPerMm = dpi / 25.4;
  const result = new Map<string, PreparedImage>();
  const openerIds = new Set([...content.chapters.flatMap((c) => (c.openerPhoto ? [c.openerPhoto.id] : [])), ...(content.galleryOpenerPhoto ? [content.galleryOpenerPhoto.id] : [])]);
  const openerShot = openerPhotoPlan(content.format, content.interior);
  // Места на фотостраницах — по той же раскладке, что и в вёрстке: снимок готовим ровно под своё место.
  const area = photoArea(content.format);
  const sizes = interiorSizes(content.interior, interiorMetrics[content.format.id].scale);
  const cells = new Map<string, PhotoCell>();
  for (const list of [...content.chapters.map((c) => c.photos), content.galleryPhotos])
    for (const group of photoPages(list))
      if (!(group.length === 1 && group[0].layout === "bleed")) for (const c of photoPagePlan(group, area, content.interior, sizes).cells) cells.set(c.id, c);
  // Снимки готовим по IMAGE_CONCURRENCY за раз: все сразу держали в памяти оригиналы целиком (140 фото по 4–5 МБ
  // и их расшифровки — 1,5 ГБ вне кучи JS), и на сервере сборка уходила в своп. libvips и так работает на 4 потоках.
  const limit = slots(IMAGE_CONCURRENCY);
  await Promise.all(
    all.map((p) => limit(async () => {
      const input = await getFile(source === "full" ? p.storageKey : p.thumbKey);
      let img = sharp(input);
      const cell = cells.get(p.id);
      if (openerShot && openerIds.has(p.id)) {
        // Снимок начальной полосы: кадр по месту — той же точкой, что в превью (OPENER_FOCUS), а не «по содержимому»:
        // поиск главного на портретах пар выбирал одежду и срезал головы.
        const w = Math.round(openerShot.img.w * pxPerMm);
        const h = Math.round(openerShot.img.h * pxPerMm);
        img = await coverAt(input, w, h, cropOr(p.crop, OPENER_FOCUS));
        // «Во всю полосу»: затемнение снизу под светлое название — прямо в снимке (как градиент в превью).
        const sh = openerShot.shade;
        if (sh) {
          const grad = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="${sh.from}" stop-color="${sh.color}" stop-opacity="0"/><stop offset="1" stop-color="${sh.color}" stop-opacity="${sh.opacity}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`;
          img = sharp(await img.toBuffer()).composite([{ input: Buffer.from(grad) }]);
        }
      } else if (p.layout === "bleed" && !inlineIds.has(p.id)) {
        const w = Math.round((content.format.widthMm + bleedMm * 2) * pxPerMm);
        const h = Math.round((content.format.heightMm + bleedMm * 2) * pxPerMm);
        // «Целиком, без обрезки» — вписать в лист; иначе кадр fillFocus — тот же, что в превью (а не «по содержимому»).
        img =
          p.inline?.pageFit === "contain"
            ? img.rotate().resize(w, h, { fit: "inside" })
            : await coverAt(input, w, h, fillFocus(p));
      } else if (inlineIds.has(p.id)) {
        // Кадрируем так же, как в превью (пропорции + точка фокуса), и ужимаем до ширины блока.
        const style = normalizeStyle(p.inline);
        const meta = await sharp(input).metadata();
        const src = { width: meta.width ?? p.width, height: meta.height ?? p.height };
        const text = textArea(content.format);
        const box = inlineBox(src, style, text.w, text.h);
        img = sharp(input).extract(cropRect(src, style)).resize(Math.round(box.w * pxPerMm), Math.round(box.h * pxPerMm), { fit: "fill", withoutEnlargement: true });
      } else if (cell) {
        // Сетка — кадр по месту с учётом содержимого снимка; целиком — те же пропорции, просто нужный размер.
        const cw = Math.max(1, Math.round(cell.img.w * pxPerMm));
        const ch = Math.max(1, Math.round(cell.img.h * pxPerMm));
        img = cell.fit === "cover" ? await coverAt(input, cw, ch, fillFocus(p)) : img.resize(cw, ch, { fit: "cover", position: "centre" });
      } else {
        const a = photoAreaMm(content.format, "full");
        img = img.resize(Math.round(a.w * pxPerMm), Math.round(a.h * pxPerMm), { fit: "inside", withoutEnlargement: true });
      }
      const { data, info } = await img.jpeg({ quality: mode === "preview" ? 75 : 90 }).toBuffer({ resolveWithObject: true });
      result.set(p.id, { data, width: info.width, height: info.height });
    })),
  );
  return result;
}

export function contentFor(bundle: BookBundle): BookContent {
  return buildBookContent(bundle.book, bundle.questions, bundle.photos.map(toPhotoItem), bundle.chapters, undefined, bundle.letters ?? []);
}

/**
 * Версия правил вёрстки блока: поменяли набор — меняем, и кэш предпросмотров пересобирается.
 * 5 — виды книг: главы своей книги из book_chapters, подписи галереи и «записано со слов» по виду, свой текст не склоняется.
 * Начальная полоса с названием и эпиграфом длиннее глав банков (opener-fit) и строка на обороте титула появляются только у
 * книг этих видов — содержимое и отпечаток подарков прежние, поэтому версия остаётся 5 (не вышедшей до этих правок).
 * С экранной сборкой (BookPreviewService) любая правка вёрстки блока, которая уже на проде, — только со сменой версии:
 * сборки в кэше и картинки полос (браузер держит их навсегда) привязаны к отпечатку, а блок для печати верстается
 * заново — без смены версии экран показал бы не те полосы, что уйдут в печать.
 * 6 — название главы по снимку во всю полосу всегда светлое (openerTextColors), даже без заливки главы.
 * 7 — длинное слово названия на титуле и начальной полосе не выходит за полосу (fitWordSize, 0fb31cdf): версию тогда
 *     не подняли, и у книг без новых правок экран показывал старую сборку с обрезанным названием (122e948e, 13.11.2026).
 * 8 — длинное посвящение поднимается и уменьшается и больше не теряет последние строки (dedication-fit, обращение №62).
 * 9 — глава без начальной полосы, которая начинается с фото на всю страницу, открывается им, без пустой полосы перед ним
 *     (обращение №105).
 * 10 — эпиграф и посвящение без висячего последнего слова (balance.ts), отбивки цифр и подзаголовка в крупном наборе.
 */
const LAYOUT_VERSION = 10;

/** Отпечаток содержимого: меняется вместе с текстом, фото и их раскладкой — ключ кэша предпросмотра. */
export function contentFingerprint(bundle: BookBundle): string {
  return createHash("sha1")
    .update(`v${LAYOUT_VERSION}`)
    .update(JSON.stringify(contentFor(bundle)))
    .update(bundle.photos.map((p) => `${p.id}:${p.layout}:${p.caption}`).join("|"))
    .digest("hex")
    .slice(0, 16);
}

/** Текст книги одним файлом — резервная копия для клиента. */
export function plainText(bundle: BookBundle): { title: string; text: string } {
  const c = contentFor(bundle);
  const t = messagesFor(c.language).book;
  const lines: string[] = [c.title.toLocaleUpperCase(c.language)];
  if (c.subtitle) lines.push(c.subtitle);
  if (c.authorName) lines.push(c.authorName);
  if (c.recordedBy) lines.push(t.recordedBy(c.recordedBy));
  if (c.dedication) lines.push("", c.dedication);
  for (const ch of c.chapters) {
    lines.push("", "", `${t.chapter(ch.number).toLocaleUpperCase(c.language)}. ${ch.title.toLocaleUpperCase(c.language)}`);
    for (const it of ch.items) {
      lines.push("");
      if (it.heading) lines.push(it.heading, "");
      if (it.answer) lines.push(it.answer);
      // Видео и музыка — ссылками: в резервной копии QR-код не отсканировать.
      for (const m of it.media ?? []) lines.push("", `${t.media[m.kind]}: ${m.title ? `${m.title} — ` : ""}${m.url}`);
    }
  }
  return { title: c.title, text: lines.join("\r\n") + "\r\n" };
}

export interface InteriorResult {
  pdf: Buffer;
  pageCount: number;
  contentPages: number;
  /** Первая полоса каждой главы (по ключу главы; галерея — "__gallery") — те же номера, что в оглавлении. */
  chapterPages: Record<string, number>;
  /** Все полосы по порядку (длина — pageCount): вид и глава по итоговой раскладке, добивка — "pad". */
  pages: BookBuildPage[];
  /** Решения доводки вёрстки, с которыми собран блок (lib/book/flow-decisions.ts) — их повторяют превью. */
  flow: FlowDecisions;
  /** Полоса (с 1), на которой начинается каждая часть истории (её заголовок или первый блок) — по итоговой раскладке. */
  entryPages: Record<string, number>;
  /** Помеченные блоки итоговой раскладки (полоса с 0, координаты от верха полосы) — сверка с превью (scripts/visual/parity.ts). */
  blocks: FlowLayout["blocks"];
  /** Места полос, открывающие правку в превью кабинета (pdf/zones.ts): номер полосы → места. */
  zones: Record<number, PageZone[]>;
}

/**
 * Сколько раз собираем блок, доводя вёрстку: обычно хватает 2–4, но за проход — не больше одного решения на кусок
 * главы, и длинной книге нужно больше (FLOW_PASSES, общее с превью); при 12 часть решений не успевали принять.
 */
const MAX_FLOW_PASSES = FLOW_PASSES;

/** Сколько раз пересобираем итоговый блок, если главы встали не на те полосы, что в оглавлении (обычно ни разу). */
const FINAL_RETRIES = 2;

/** Одни и те же номера полос по тем же ключам. */
const samePages = (a: Record<string, number>, b: Record<string, number>) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);

/**
 * Кадр «заполнить место» с точкой кадра focus (доли), как object-fit: cover + object-position в превью: снимок
 * масштабируется до покрытия места, лишнее срезается так, чтобы точка focus снимка встала в ту же долю места.
 */
async function coverAt(input: Buffer, w: number, h: number, focus: { x: number; y: number; zoom?: number }) {
  const meta = await sharp(input).rotate().metadata();
  const srcW = (meta.autoOrient?.width ?? meta.width) || w;
  const srcH = (meta.autoOrient?.height ?? meta.height) || h;
  // Приближение — как scale с центром в точке кадра в превью (photo-crop.ts).
  const scale = Math.max(w / srcW, h / srcH) * (focus.zoom ?? 1);
  const sw = Math.max(w, Math.round(srcW * scale));
  const sh = Math.max(h, Math.round(srcH * scale));
  const left = Math.round((sw - w) * focus.x);
  const top = Math.round((sh - h) * focus.y);
  return sharp(await sharp(input).rotate().resize(sw, sh, { fit: "fill" }).toBuffer()).extract({ left, top, width: w, height: h });
}

let placeholderJpeg: Promise<Buffer> | undefined;
/** Крошечный снимок-заглушка: на раскладку влияют только заданные размеры фото, а не сами пиксели. */
const placeholder = () => (placeholderJpeg ??= sharp({ create: { width: 4, height: 4, channels: 3, background: "#cccccc" } }).jpeg().toBuffer());

/** report: этапы сборки блока — картинки, доводка вёрстки, итоговая сборка (size — оценка страниц и фото: от неё срок). */
export async function renderInterior(bundle: BookBundle, mode: RenderMode, report?: RenderReport, opts: { wholeBookDrafts?: boolean } = {}): Promise<InteriorResult> {
  ensureFonts();
  const content = contentFor(bundle);
  const { bleed } = modeSettings[mode];
  report?.({ stage: "images", size: estimatePages(content) + bundle.photos.length });
  const images = await prepareImages(content, mode, bleed);
  report?.({ stage: "flow" });

  // Доводка вёрстки: собираем блок с заглушками вместо фото, читаем раскладку, принимаем решения
  // (разрывы перед заголовками, размер фото под свободное место — см. lib/book/flow-decisions.ts) и повторяем, пока есть что поправить.
  // Заодно узнаём номера страниц глав для оглавления.
  const stub = await placeholder();
  const draftImages = new Map([...images].map(([id, img]) => [id, { ...img, data: stub }]));
  const chapterOf = new Map(content.chapters.flatMap((c) => c.items.map((it) => [it.id, c.key] as const)));
  const flow = emptyFlow();
  // Начальные полосы по порядку книги — для пустых полос перед ними (content.openersLeft: начальная полоса всегда слева).
  // Без начальных полос глав (content.chapterStart) слева встаёт только полоса альбома.
  const openers = [...(content.chapterStart ? [] : content.chapters.map((c) => c.key)), ...(content.galleryPhotos.length ? [GALLERY_KEY] : [])];
  const side = openersSide(content);
  const blanks = (pages: Record<string, number>) => !!side && refineBlanks(openers, pages, flow, side);
  const minLead = flowMinLead(content.interior, interiorSizes(content.interior, interiorMetrics[content.format.id].scale));
  /** Номера для оглавления по раскладке прохода: к начальным полосам глав — в оглавлении по разделам полосы разделов. */
  const withSections = (layout: unknown, chapters: Record<string, number>) => {
    const pages = { ...chapters };
    // Страница раздела — полоса, где встал первый помеченный блок ответа (заголовок или текст).
    if (layout && content.tocMode && content.tocMode !== "chapters")
      for (const b of readLayout(layout, chapterOf).blocks) pages[tocKey.section(b.item)] ??= b.first.page + 1;
    return pages;
  };
  let tocPages: Record<string, number> | undefined;
  // Черновые проходы — по частям книги и без записи PDF (pdf/drafts.tsx): верстаются только главы с новыми решениями.
  const drafts = new DraftBook(content, bundle.book.language, bleed, draftImages, opts.wholeBookDrafts);
  for (let pass = 0; pass < MAX_FLOW_PASSES; pass++) {
    const { layout, captured, rowHeights, dropColumns } = await drafts.layout(flow, tocPages);
    tocPages = withSections(layout, captured);
    if (!layout) break;
    // Буквицы: где кончились строки рядом с ними — с этого знака продолжается абзац (обычно сходится за один проход).
    const drops = refineDropCaps(layout, flow, dropColumns);
    // Пустые полосы — по страницам этого прохода: начальная полоса справа получает пустую перед собой.
    const moved = blanks(captured);
    if (!refineFlow(layout, flow, rowHeights, chapterOf, minLead) && !drops && !moved) break;
  }
  // Итоговая сборка с настоящими фото; её раскладка — виды полос для манифеста (на раскладку влияют только размеры фото).
  // Номера оглавления — из прошлого прохода, а главы могли встать иначе: вёрстку поправили после последнего замера
  // (кончились проходы) или настоящие номера вместо «00» поменяли высоту оглавления. Тогда собираем ещё раз с номерами
  // этой сборки (не больше FINAL_RETRIES раз); не сошлось и так — номера глав для экрана берём из самой сборки.
  // Так же — если начальная полоса главы встала справа (нужна другая пустая полоса перед ней).
  let final: unknown;
  let raw: Buffer;
  let chapters: Record<string, number> = {};
  report?.({ stage: "final" });
  for (let retry = 0; ; retry++) {
    const captured: Record<string, number> = {};
    raw = await renderPdf(
      <InteriorDocument
        content={content}
        options={{ bleedMm: bleed, images, tocPages, flow, links: mode === "reading", onLayout: (l) => (final = l), onChapterPage: (k, p) => (captured[k] = p) }}
      />,
      bundle.book.language,
    );
    chapters = captured;
    const real = withSections(final, captured);
    const moved = blanks(captured);
    const settled = samePages(real, tocPages ?? {}) && !moved;
    tocPages = real;
    if (settled || retry >= FINAL_RETRIES) break;
  }

  const doc = await PDFDocument.load(raw);
  const contentPages = doc.getPageCount();
  const pages = readPages(final);
  if (pages.length !== contentPages) throw new Error(`PDF: layout has ${pages.length} pages, file has ${contentPages}`);
  // Переход к главе (3D-книга, превью) идёт по chapterPages: каждая глава должна указывать на свою начальную полосу
  // (без начальных полос — на первую полосу своего текста или на фото на всю страницу, которым она открывается;
  // альбом свою полосу сохраняет).
  for (const [key, n] of Object.entries(chapters)) {
    const kinds = content.chapterStart && key !== GALLERY_KEY ? ["text", "photo"] : ["opener"];
    if (!kinds.includes(pages[n - 1]?.kind ?? "") || pages[n - 1].chapterKey !== key) throw new Error(`PDF: chapter ${key} starts on page ${n}, which is not its ${kinds.join("/")}`);
  }
  // Начальная полоса слева (content.openersLeft) не сошлась за все проходы — книга всё равно собирается, но это видно в логе.
  if (side) for (const [key, n] of Object.entries(chapters)) if (blankBeforeOpener(side, n) && openers.includes(key)) console.warn(`PDF: opener of ${key} is not on the ${side} page ${n}`);
  const width = mm(content.format.widthMm + bleed * 2);
  const height = mm(content.format.heightMm + bleed * 2);
  let pageCount = contentPages;
  if (mode !== "reading") {
    pageCount = printablePageCount(contentPages);
    for (let i = contentPages; i < pageCount; i++) {
      doc.addPage([width, height]);
      pages.push({ n: i + 1, kind: "pad" });
    }
    for (const page of doc.getPages()) {
      page.setBleedBox(0, 0, width, height);
      page.setTrimBox(mm(bleed), mm(bleed), mm(content.format.widthMm), mm(content.format.heightMm));
    }
  }
  doc.setTitle(content.title);
  doc.setAuthor(content.authorName);
  doc.setProducer("MyBooks");
  const pdf = Buffer.from(await doc.save());
  const entryPages: Record<string, number> = {};
  const blocks = final ? readLayout(final, chapterOf).blocks : [];
  for (const b of blocks) if (b.kind !== "t") entryPages[b.item] = Math.min(entryPages[b.item] ?? Infinity, b.first.page + 1);
  const zones = final ? readZones(final, content, new Set(bundle.questions.map((q) => q.id)), new Map(bundle.photos.map((p) => [p.id, p.questionId])), mm(bleed)) : {};
  return { pdf, pageCount, contentPages, chapterPages: tocPages ?? {}, pages, flow, entryPages, blocks, zones };
}

/** Раскладка экранной сборки — манифест без отпечатка (его считает тот, кто запросил сборку). */
export type ScreenLayout = Omit<BookBuildManifest, "fp">;

/**
 * Экранная сборка — единственная вёрстка, которую показывают предпросмотры (PDF, 3D-книга, превью полос): блок
 * в режиме preview и раскладка его полос. Разбивка та же, что у блока для печати: режимы отличаются только фото.
 */
export async function renderScreenBuild(bundle: BookBundle, report?: RenderReport): Promise<{ pdf: Buffer; layout: ScreenLayout }> {
  const res = await renderInterior(bundle, "preview", report);
  const format = getFormat(bundle.book.format);
  return {
    pdf: res.pdf,
    layout: { pageCount: res.pageCount, contentPages: res.contentPages, trimMm: { w: format.widthMm, h: format.heightMm }, pages: res.pages, chapterPages: res.chapterPages, zones: res.zones },
  };
}

/** Фото для рисунка обложки: data-URL, ужатый до разумного размера (librsvg держит его в памяти целиком). */
async function coverPhotoHref(p: Photo, source: "full" | "thumb") {
  const buf = await getFile(source === "full" ? p.storageKey : p.thumbKey);
  const data = source === "full" ? await sharp(buf).resize(3200, 3200, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 92 }).toBuffer() : buf;
  return `data:image/jpeg;base64,${data.toString("base64")}`;
}

export async function coverBackground(
  bundle: BookBundle,
  geometry: CoverGeometry,
  dpi: number,
  source: "full" | "thumb",
  back: { design: BackDesign; photos: Photo[] },
  layered: CoverDesign | null,
  backSide: CoverBack | null,
) {
  const template = getCoverTemplate(bundle.book.coverTemplate, bundle.book.coverLines ?? true);
  const frames = parseFrames(bundle.book.photoFrames);
  // Свой фон лица из конструктора (base) — вместо рисунка шаблона на всю развёртку; свой фон оборота (over) — поверх.
  const own = ownSpreadArt(layered, backSide, geometry, "c");
  const photos = await Promise.all(
    coverPhotoIds(bundle.book).map(async (id, i): Promise<PhotoSpec | undefined> => {
      const p = id ? bundle.photos.find((x) => x.id === id) : undefined;
      return p ? { href: await coverPhotoHref(p, source), width: p.width, height: p.height, frame: frames[frameKey("cover", i)] } : undefined;
    }),
  );
  // Обложка на снимке (или фактура переплёта): для печати — оригинал, для превью — уменьшенная копия.
  const imageHref = await coverImageHref(template, source === "full" ? undefined : 2400);
  const assetHref = await coverAssets(template, source === "full" ? undefined : 1600);
  const px = dpi / 25.4;
  const sized = (body: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${geometry.width} ${geometry.height}" width="${Math.round(geometry.width * px)}" height="${Math.round(geometry.height * px)}">${body}</svg>`;
  const svg = own.base !== null ? sized(own.base) : renderCoverSvg(template, geometry, { uid: "c", photos, imageHref, assetHref }, { pxPerMm: px, noTexture: true, plainBack: back.design.plainArt });
  const base = await sharp(Buffer.from(svg), { limitInputPixels: false, density: 72 }).flatten({ background: "#ffffff" }).png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
  let img = sharp(base.data, { limitInputPixels: false });
  const layers: OverlayOptions[] = [];
  if (template.texture && own.base === null) layers.push({ input: await textureLayer(template.texture.kind, template.texture.opacity, base.info.width, base.info.height, dpi / 25.4) });
  // Поверх рисунка и его фактуры, как на экране: свой фон оборота и корешка, фото оборота «во всю», затемнение и тени карточек.
  let over = own.over;
  if (geometry.back) {
    const bleed = new Set(back.design.blocks.flatMap((b) => (b.kind === "photo" && b.frame === "bleed" ? [b.slot] : [])));
    const hrefs = await Promise.all(back.photos.map(async (p, i): Promise<PhotoSpec | undefined> => (bleed.has(i) ? { href: await coverPhotoHref(p, source), width: p.width, height: p.height, frame: frames[frameKey("back", i)] } : undefined)));
    over += backArtSvg(back.design, geometry.back, hrefs, "cb");
  }
  if (over) layers.push({ input: await sharp(Buffer.from(sized(over)), { limitInputPixels: false, density: 72 }).png({ compressionLevel: 1 }).toBuffer() });
  if (layers.length) img = sharp(await img.composite(layers).png({ compressionLevel: 1 }).toBuffer(), { limitInputPixels: false });
  return img.jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer();
}

function noise(width: number, height: number) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  return { buf: randomBytes(w * h), w, h };
}

/**
 * Слой фактуры поверх рисунка — та же формула, что у SVG-фильтров grain/linen превью (covers/svg-kit): цвет фильтра
 * (у зерна чёрный, у льна серо-коричневый) с прозрачностью по шуму, умноженной на opacity шаблона. Шум — свой, а не
 * feTurbulence (в 300 dpi это в десятки раз быстрее), но в среднем такой же: тон фона в печати — как на экране.
 * (До 03.11.2026 фактура в печати только умножала фон, и лён на тёмных шаблонах выходил темнее превью.)
 */
async function textureLayer(kind: "grain" | "linen", opacity: number, width: number, height: number, pxPerMm: number) {
  const up = (n: { buf: Buffer; w: number; h: number }) =>
    sharp(n.buf, { raw: { width: n.w, height: n.h, channels: 1 }, limitInputPixels: false }).resize(width, height, { fit: "fill", kernel: "cubic" });
  const alpha = Buffer.alloc(width * height);
  if (kind === "grain") {
    // grainFilter: альфа = 0,85 × шум.
    const cell = Math.max(1, pxPerMm / 3);
    const a = await up(noise(width / cell, height / cell)).raw().toBuffer();
    const k = 0.85 * opacity;
    for (let i = 0; i < alpha.length; i++) alpha[i] = a[i] * k;
  } else {
    // linenFilter: два шума (поперёк и вдоль нити) смешаны умножением — альфа 1 − (1 − a)(1 − b), затем × 0,9.
    const fine = Math.max(1, pxPerMm / 2);
    const coarse = pxPerMm * 12;
    const vertical = await up(noise(width / fine, height / coarse)).raw().toBuffer();
    const horizontal = await up(noise(width / coarse, height / fine)).raw().toBuffer();
    const k = 0.9 * opacity;
    for (let i = 0; i < alpha.length; i++) alpha[i] = (255 - ((255 - vertical[i]) * (255 - horizontal[i])) / 255) * k;
  }
  // Цвет льна в фильтре (0,3 0,25 0,18) задан в линейном RGB (так считают фильтры SVG по умолчанию) — на экране это #958976.
  const color = kind === "linen" ? { r: 149, g: 137, b: 118 } : { r: 0, g: 0, b: 0 };
  return sharp({ create: { width, height, channels: 3, background: color }, limitInputPixels: false })
    .joinChannel(alpha, { raw: { width, height, channels: 1 } })
    .png({ compressionLevel: 1 })
    .toBuffer();
}

/**
 * Задняя сторона: раскладка и снимки, которые на ней стоят (по порядку мест). Фото «во всю» рисуется в фоне. Оборот из
 * слоёв конструктора — без раскладки: только марка, слои рисует CoverDocument.
 */
export async function backSide(bundle: BookBundle, geometry: CoverGeometry, source: "full" | "thumb", template: CoverTemplate, layered: boolean) {
  const b = geometry.back ?? { w: geometry.front.w, h: geometry.front.h };
  if (layered) return { design: layeredBack(template, b.h), photos: [] as Photo[], buffers: [] as (Buffer | null)[] };
  const list = backPhotoIds(bundle.book).flatMap((id) => bundle.photos.filter((x) => x.id === id));
  const design = designBack(template, b.w, b.h, backContent(bundle.book, list.map((p) => ({ width: p.width, height: p.height })), new Date()));
  const cards = new Set(design.blocks.flatMap((x) => (x.kind === "photo" && x.frame !== "bleed" ? [x.slot] : [])));
  const frames = parseFrames(bundle.book.photoFrames);
  // Карточки рисует react-pdf (он не умеет увеличивать и сдвигать снимок): кадр вырезаем в сам файл по пропорциям карточки.
  const area = new Map(design.blocks.flatMap((x) => (x.kind === "photo" && x.frame !== "bleed" ? [[x.slot, { w: x.w - x.mat * 2, h: x.h - x.mat - (x.frame === "polaroid" ? (x.matBottom ?? x.mat) : x.mat) }] as const] : [])));
  const buffers = await Promise.all(
    list.map(async (p, i) => {
      if (!cards.has(i)) return null;
      const file = await getFile(source === "full" ? p.storageKey : p.thumbKey);
      const a = area.get(i);
      return a && a.h > 0 ? bakeFrame(file, a.w / a.h, frames[frameKey("back", i)]) : file;
    }),
  );
  return { design, photos: list, buffers };
}


export function coverText(book: Book) {
  const content = buildBookContent(book, [], [], []);
  return {
    title: content.title,
    subtitle: printableText(book.subtitle.trim()),
    names: coverNames(book),
  };
}

/**
 * Снимки слоёв обложки из конструктора: фото книги (для печати — оригинал) или снимок коллекции, ч/б и кадр — в самом
 * файле (react-pdf не умеет ни того, ни другого). По id слоя.
 */
async function layerImages(bundle: BookBundle, design: Pick<CoverDesign, "layers">, texts: CoverTexts, front: { w: number; h: number }, source: "full" | "thumb") {
  const out = new Map<string, Buffer>();
  for (const l of printedLayers(design, texts)) {
    if (l.kind !== "image") continue;
    const p = l.photoId ? bundle.photos.find((x) => x.id === l.photoId) : undefined;
    let buf: Buffer | null = p ? await getFile(source === "full" ? p.storageKey : p.thumbKey) : null;
    if (!buf && l.stock) buf = await coverPhotoResized(l.stock, source === "full" ? 4000 : 1400);
    if (!buf) continue;
    let img = sharp(buf).rotate();
    if (l.mono) img = img.grayscale();
    buf = await img.jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer();
    const r = layerRect(l, { x: 0, y: 0, w: front.w, h: front.h });
    out.set(l.id, await bakeFrame(buf, r.w / r.h, l.frame));
  }
  return out;
}

export async function renderCover(bundle: BookBundle, pageCount: number, mode: RenderMode, frontOnly = false) {
  ensureFonts();
  const format = getFormat(bundle.book.format);
  const geometry = frontOnly ? coverFrontGeometry(format) : coverSpreadGeometry(format, pageCount);
  const { dpi, source } = modeSettings[mode];
  // Обложка из конструктора: слои поверх фона. Оборот: свой фон и слои или вариант оборота; цвета надписей корешка и
  // оборота — по фону, который на них лежит (templateForCover).
  const layered = bundle.book.coverDesign ? parseCoverDesign(bundle.book.coverDesign) : null;
  const backDesign = frontOnly ? null : parseCoverBack(bundle.book.coverBack);
  const template = templateForCover(getCoverTemplate(bundle.book.coverTemplate, bundle.book.coverLines ?? true), layered, backDesign);
  const back = await backSide(bundle, geometry, source, template, !!backDesign?.layers);
  const background = await coverBackground(bundle, geometry, dpi, source, back, layered, backDesign);
  const named = coverText(bundle.book);
  // Обложка из конструктора печатает то, что автор видит в нём: стёр название — слоя названия нет (и на корешке тоже),
  // без подмены названием по умолчанию. Обложка шаблона без конструктора держит название по умолчанию.
  const text = { ...named, title: printedCoverTitle(bundle.book, !!layered, named.title) };
  const layers = layered ? { design: layered, images: await layerImages(bundle, layered, text, geometry.front, source) } : undefined;
  const backLayers = backDesign?.layers && geometry.back ? { layers: backDesign.layers, images: await layerImages(bundle, { layers: backDesign.layers }, text, geometry.back, source) } : undefined;
  // Оборот «как спереди» повторяет фото, фигуры и украшения лица на тех же местах (снимки — те же файлы: крышки равны).
  const repeated = geometry.back && layers ? repeatedFrontLayers(layered, backDesign) : [];
  const backArt = repeated.length && layers ? { layers: repeated, images: layers.images } : undefined;
  const pdf = await renderPdf(
    <CoverDocument
      template={template}
      geometry={geometry}
      background={background}
      text={text}
      back={{ design: back.design, photos: back.buffers, layers: backLayers, art: backArt }}
      layers={layers}
      title={named.title}
      language={bundle.book.language}
    />,
    bundle.book.language,
  );
  return { pdf: Buffer.from(pdf), geometry };
}

/** Читательская версия: обложка + блок без вылетов, одним файлом. */
export async function renderReadingPdf(bundle: BookBundle, report?: RenderReport) {
  const [interior, cover] = await Promise.all([renderInterior(bundle, "reading", report), renderCover(bundle, 0, "reading", true)]);
  report?.({ stage: "finish" });
  const out = await PDFDocument.create();
  const [coverDoc, interiorDoc] = await Promise.all([PDFDocument.load(cover.pdf), PDFDocument.load(interior.pdf)]);
  const [coverPage] = await out.copyPages(coverDoc, [0]);
  out.addPage(coverPage);
  for (const p of await out.copyPages(interiorDoc, interiorDoc.getPageIndices())) out.addPage(p);
  out.setTitle(coverText(bundle.book).title);
  out.setProducer("MyBooks");
  return Buffer.from(await out.save());
}

/**
 * Каркас для типографии: готовая обложка из cover.pdf (дизайн тот же, что уйдёт в печать) и поверх неё
 * красные рамки картона — задняя крышка, корешок, передняя крышка. Одна страница, масштаб 1:1.
 */
export async function renderLayoutScheme(bundle: BookBundle, pageCount: number, cover: Buffer) {
  const g = coverSpreadGeometry(getFormat(bundle.book.format), pageCount);
  const out = await PDFDocument.create();
  const [page] = await out.copyPages(await PDFDocument.load(cover), [0]);
  out.addPage(page);
  const height = page.getHeight();
  for (const r of [g.back!, g.spine!, g.front]) {
    // У pdf-lib начало координат внизу слева, в геометрии — вверху слева.
    page.drawRectangle({ x: mm(r.x), y: height - mm(r.y + r.h), width: mm(r.w), height: mm(r.h), borderColor: rgb(0.85, 0.15, 0.17), borderWidth: mm(0.35) });
  }
  out.setTitle(`Каркас обложки — ${coverText(bundle.book).title}`);
  out.setProducer("MyBooks");
  return Buffer.from(await out.save());
}

/**
 * Файл обложки для типографии: лицо листа (развёртка с дизайном) и его оборот — разметка картона и корешка (4+1).
 * order — номер заказа для подписи на обороте.
 */
export async function withReverseMarks(bundle: BookBundle, cover: { pdf: Buffer; geometry: CoverGeometry }, pageCount: number, order?: { number: number }) {
  const g = cover.geometry;
  if (!g.back || !g.spine) return cover.pdf;
  const r = (v: number) => (Math.round(v * 10) / 10).toString().replace(".", ",");
  const lines = [
    `${order ? `Заказ №${order.number} · ` : ""}«${coverText(bundle.book).title}»`,
    `Крышка ${r(g.front.w)}×${r(g.front.h)} мм · расстав ${r(print.cover.hingeMm)} мм · корешок ${r(g.spine.w)} мм · ${pageCount} полос`,
  ];
  const labels = { title: "Оборот обложки — разметка", front: "ЛИЦЕВАЯ КРЫШКА", back: "ЗАДНЯЯ КРЫШКА", spine: "КОРЕШОК" };
  const reverse = await renderPdf(<CoverReverseDocument geometry={g} lines={lines} labels={labels} />);
  const out = await PDFDocument.load(cover.pdf);
  const [page] = await out.copyPages(await PDFDocument.load(reverse), [0]);
  out.addPage(page);
  return Buffer.from(await out.save());
}

export interface PrintPackage {
  interior: Buffer;
  cover: Buffer;
  layout: Buffer;
  pageCount: number;
  spineMm: number;
  coverWidthMm: number;
  coverHeightMm: number;
}

export async function renderPrintPackage(bundle: BookBundle, report?: RenderReport, order?: { number: number }): Promise<PrintPackage> {
  const interior = await renderInterior(bundle, "print", report);
  report?.({ stage: "cover" });
  const cover = await renderCover(bundle, interior.pageCount, "print");
  report?.({ stage: "finish" });
  const layout = await renderLayoutScheme(bundle, interior.pageCount, cover.pdf);
  return {
    interior: interior.pdf,
    cover: await withReverseMarks(bundle, cover, interior.pageCount, order),
    layout,
    pageCount: interior.pageCount,
    spineMm: spineWidthMm(interior.pageCount),
    coverWidthMm: Math.round(cover.geometry.width * 10) / 10,
    coverHeightMm: Math.round(cover.geometry.height * 10) / 10,
  };
}

/** Переплёт и материалы по тарифу (deals-d11): «Премиум» печатают на дизайнерской бумаге и кладут в подарочную коробку. */
const PLAN_SPEC: Record<string, { name: string; binding: string }> = {
  hardcover: { name: "Твёрдая обложка", binding: "твёрдый, 7БЦ, шитьё нитками" },
  premium: { name: "Премиум", binding: "твёрдый, 7БЦ, шитьё нитками; дизайнерская бумага, подарочная коробка" },
};

export function printSpecText(bundle: BookBundle, pkg: PrintPackage, order?: { number: number; plan?: string; quantity?: number }) {
  const orderNumber = order?.number;
  const plan = order?.plan ? PLAN_SPEC[order.plan] : undefined;
  const copies = Math.max(1, Math.floor(order?.quantity ?? 1));
  const format = getFormat(bundle.book.format);
  const g = coverSpreadGeometry(format, pkg.pageCount);
  const zones = coverSpreadZones(format, pkg.pageCount);
  const r = (v: number) => (Math.round(v * 10) / 10).toString().replace(".", ",");
  return [
    `ТЕХНИЧЕСКОЕ ЗАДАНИЕ НА ПЕЧАТЬ${orderNumber ? ` — ЗАКАЗ №${orderNumber}` : ""}`,
    ``,
    `Издание: «${coverText(bundle.book).title}»`,
    ...(plan ? [`Тариф: ${plan.name}`] : []),
    `Тираж: ${copies} экз.${copies > 1 ? " — одинаковые" : ""}`,
    `Каркас: layout.pdf — развёртка обложки с дизайном и красными рамками крышек и корешка, 1:1`,
    `Формат блока (обрезной): ${format.widthMm}×${format.heightMm} мм`,
    `Объём блока: ${pkg.pageCount} полос (${pkg.pageCount / 2} листов), 4+4`,
    `Вылеты блока: ${print.bleedMm} мм с каждой стороны (TrimBox/BleedBox заданы в PDF)`,
    `Переплёт: ${(plan ?? PLAN_SPEC.hardcover).binding}`,
    ``,
    `ОБЛОЖКА (развёртка): ${r(g.width)}×${r(g.height)} мм, 4+1 — на обороте листа разметка картона и корешка`,
    `  Отступ по периметру (загиб на картон, включает вылет): ${print.cover.wrapMm} мм`,
    `  Картон крышки: ${r(g.front.w)}×${r(g.front.h)} мм (блок ${format.widthMm}×${format.heightMm} мм)`,
    `  Расставы между сгибами (шарниры): ${print.cover.hingeMm} мм`,
    `  Корешок: ${r(pkg.spineMm)} мм (${pkg.pageCount / 2} л. × ${print.sheetThicknessMm} мм + ${print.cover.spineExtraMm} мм картон и отстав)`,
    `  Порядок слева направо, мм: ${zones.map((z) => r(z.w)).join(" | ")}`,
    `  Координаты сгибов слева направо, мм: ${(g.folds ?? []).map(r).join(" / ")}`,
    ``,
    `Файлы:`,
    `  block.pdf — блок, ${pkg.pageCount} стр., ${format.widthMm + print.bleedMm * 2}×${format.heightMm + print.bleedMm * 2} мм с вылетами`,
    `  cover.pdf — развёртка обложки ${r(g.width)}×${r(g.height)} мм: стр. 1 — лицо листа, стр. 2 — оборот (разметка; лист`,
    `             переворачивается по вертикальной оси, контуры симметричны и совпадают при любом перевороте)`,
    `  layout.pdf — каркас: обложка с рамками крышек и корешка`,
    `Цвет: RGB (sRGB), изображения ${print.dpi} dpi. Шрифты внедрены.`,
  ].join("\n");
}
