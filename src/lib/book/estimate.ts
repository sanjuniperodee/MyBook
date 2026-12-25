/**
 * Оценка объёма книги: сколько полос займёт содержимое, не собирая PDF. Модуль общий для сервера и браузера.
 *
 * Высоты считаются по тем же числам, по которым верстает PDF: кегли, интерлиньяж и отбивки — typesetting.ts,
 * блоки набора ответа — answer-blocks.ts, ряды фото — inline-photo.ts. От PDF оценку отличают две вещи: знаков
 * в строке — по средней ширине знака, а не по метрикам шрифта, и запас на полосе вместо переноса по строкам.
 */
import { answerBlocks, listMarkerEm, rowsByBlock, type AnswerBlock } from "./answer-blocks";
import { layoutMedia, mediaCardBox, normalizeMedia, type AnswerMedia } from "./answer-media";
import { MM_TO_PT, type BookFormat } from "./formats";
import { framedBox, layoutInline, normalizeStyle, rowSpaceAbove, splitParagraphsDetailed, type InlinePhotoStyle } from "./inline-photo";
import { dividerDrawing } from "./interior-art";
import type { InteriorDesign } from "./interiors";
import { blankBeforeOpener, chapterRuns, frontPages, openersSide, photoPages, type BookContent, type ContentChapter, type ContentItem, type PhotoItem } from "./layout";
import { chapterHeadHeight } from "./chapter-head";
import { interiorMetrics, textArea } from "./page-geometry";
import { hasToc, bookToc, type TocLine } from "./toc";
import { fontWidth } from "./fonts";
import { ANSWER, DIVIDER, faceLineHeight, HEADING, headingFace, HTML_LINE_HEIGHT, indentEm, INLINE_ROW, interiorSizes, measureInsets, MEDIA_CARD, paraAfter, paraIndent, quoteFace, TOC, tocNumbered, type InteriorSizes } from "./typesetting";

/** Средняя ширина знака основного текста, em: по ней считаем, сколько знаков помещается в строке. */
const AVG_CHAR_EM = 0.5;

/**
 * Запас на каждой полосе текста, pt (чуть больше строки): ряд фото и заголовок с абзацем не делятся между полосами,
 * и остаток внизу пропадает. Любой запас от 10 до 30 pt даёт тот же объём у всех 96 книг набора tests/fixtures.
 */
const PAGE_RESERVE = 18;

/** Шрифты основного текста прежних дизайнов: для них оценка — по общей средней ширине знака, как всегда. */
const LEGACY_BODY = new Set(["ptserif", "lora", "montserrat"]);

/** Размеры набора для оценки, pt: кегли и отбивки оформления, строка основного текста и полоса набора. */
export interface TextMetrics {
  design: InteriorDesign;
  sizes: InteriorSizes;
  /** Масштаб формата относительно A5. */
  scale: number;
  line: number;
  width: number;
  height: number;
  /** Колонка текста (узкая колонка дизайнера уже полосы набора), pt. */
  column: number;
  /** Средняя ширина знака основного текста, заголовков и цитат (лида), em. */
  charEm: number;
  headingEm: number;
  quoteEm: number;
}

export function textMetrics(format: BookFormat, design: InteriorDesign): TextMetrics {
  const scale = interiorMetrics[format.id].scale;
  const sizes = interiorSizes(design, scale);
  const area = textArea(format);
  const width = area.w * MM_TO_PT;
  const inset = measureInsets(design);
  // Дизайнер (свой шрифт, разрядка, узкая колонка) — по ширине знаков шрифта; прежние дизайны — как раньше.
  const own = !!design.text || !LEGACY_BODY.has(design.type.body);
  const charEm = own ? fontWidth(design.type.body) * (AVG_CHAR_EM / 0.52) + (design.text?.tracking ?? 0) : AVG_CHAR_EM;
  const hf = headingFace(design);
  const headingEm = design.heading.face ? fontWidth(hf.font) * (AVG_CHAR_EM / 0.52) * (hf.upper ? 1.22 : 1) + (hf.tracking ?? 0) : AVG_CHAR_EM;
  const qf = quoteFace(design);
  const quoteEm = design.quote?.face ? fontWidth(qf.font) * (AVG_CHAR_EM / 0.52) * (qf.upper ? 1.22 : 1) : charEm;
  return { design, sizes, scale, line: sizes.body * design.type.lineHeight, width, height: area.h * MM_TO_PT, column: width * (1 - inset.left - inset.right), charEm, headingEm, quoteEm };
}

/** Строк, которые займёт текст в колонке шириной width, набранный кеглем size (средняя ширина знака — em). */
function lines(chars: number, width: number, size: number, em = AVG_CHAR_EM) {
  return Math.max(1, Math.ceil(chars / Math.max(1, Math.floor(width / (size * em)))));
}

/** Высота блока набора ответа вместе с отбивкой после него, pt (ANSWER — как в PDF). */
function blockHeight(b: AnswerBlock, m: TextMetrics, first = true): number {
  const { sizes: S, design, line, width, column, charEm, quoteEm } = m;
  const centered = design.heading.align === "center";
  switch (b.kind) {
    case "para": {
      // Красная строка — несколько знаков в первой строке.
      const indent = paraIndent(design, first) ? indentEm(design) / charEm : 0;
      return lines(b.text.length + indent, column, S.body, charEm) * line + S.body * paraAfter(design);
    }
    case "lede": {
      const size = S.body * ANSWER.lede.size;
      return lines(b.text.length, column, size, quoteEm) * size * ANSWER.lede.lineHeight + S.body * ANSWER.lede.after;
    }
    case "quote": {
      const q = ANSWER.quote;
      const size = S.body * q.size;
      const w = centered ? width * (1 - 2 * q.inset) : width - S.body * q.indent - q.rule;
      return b.lines.reduce((n, l) => n + lines(l.length, w, size, quoteEm), 0) * size * q.lineHeight + S.body * (q.before + q.after);
    }
    case "list": {
      const w = column - S.body * listMarkerEm(b);
      const n = b.items.reduce((sum, it) => sum + lines(it.text.length, w, S.body, charEm), 0);
      return n * line + (b.items.length - 1) * S.body * ANSWER.list.gap + S.body * ANSWER.list.after;
    }
    case "strong":
      return lines(b.text.length, column, S.body, charEm) * line + S.body * (ANSWER.strong.before + ANSWER.strong.after);
    case "verse": {
      const w = centered || b.align === "center" ? column : column * (1 - ANSWER.verse.indent);
      return b.lines.reduce((n, l) => n + lines(l.length, w, S.body, charEm), 0) * line + S.body * (ANSWER.verse.before + ANSWER.verse.after + (b.stanzas?.length ?? 0) * ANSWER.verse.stanza);
    }
  }
}

/**
 * Высота начала ответа, pt: отбивка сверху, заголовок с акцентной линейкой и отбивкой под ним — или разделитель,
 * если заголовка нет. У первого ответа главы нет ни отбивки, ни разделителя: он стоит в верху полосы.
 */
function headingHeight(heading: string | null, first: boolean, m: TextMetrics): number {
  const { sizes: S, design, scale } = m;
  // Пустой заголовок (из одних эмодзи, письмо без подписи) PDF не печатает и ставит разделитель — как без заголовка.
  if (!heading) {
    if (first) return 0;
    // «* * *» — строка основного кегля с естественным интерлиньяжем; глиф или линейка — рисунок со своими отбивками.
    const divider =
      design.divider === "stars"
        ? S.body * HTML_LINE_HEIGHT.stars
        : design.divider === "space"
          ? S.body * 0.8
          : S.body * DIVIDER.before + dividerDrawing(design.ornament, design.divider, design.palette).h + S.body * DIVIDER.after;
    return S.beforeHeadless + divider + S.beforeHeadless;
  }
  const bar = design.heading.bar ? HEADING.bar.thickness + HEADING.bar.after * scale : 0;
  return (first ? 0 : S.beforeHeading) + bar + lines(heading.length, m.column, S.heading, m.headingEm) * S.heading * HEADING.lineHeight + S.afterHeading;
}

type RowPhoto = Pick<PhotoItem, "width" | "height" | "inline"> & Partial<Pick<PhotoItem, "caption">>;

/** Высота ряда фото, pt: отбивки ряда, самая высокая рамка и подпись под фото (у поляроида подпись внутри карточки). */
function rowHeight(row: { p: RowPhoto; style: InlinePhotoStyle }[], m: TextMetrics): number {
  const S = m.sizes;
  const heights = row.map(({ p, style }) => {
    const box = framedBox(p, style, m.width, m.height, row.length);
    const caption = style.frame !== "polaroid" && p.caption ? INLINE_ROW.captionGap + lines(p.caption.length, box.outerW, S.caption) * S.caption * faceLineHeight(quoteFace(m.design)) : 0;
    return box.outerH + caption;
  });
  return S.body * (INLINE_ROW.before + INLINE_ROW.after) + Math.max(...heights);
}

/** Высота карточки видео или музыки с отбивками, pt: она не зависит от подписи (та не длиннее двух строк). */
export function mediaCardHeight(m: TextMetrics) {
  return mediaCardBox(m.width, m.scale).height + m.sizes.body * (MEDIA_CARD.before + MEDIA_CARD.after);
}

/**
 * Кусок ответа в вёрстке по порядку: высота, pt; brk — ряд фото «с новой страницы»; keep — ряд с отступом автора:
 * не помещается на полосе — переходит на следующую целиком (как в PDF, wrap={false}).
 */
interface EntryPart {
  h: number;
  brk?: boolean;
  keep?: boolean;
}

/** Ответ по порядку вёрстки: начало (заголовок), блоки текста, ряды фото и карточки QR-кодов между ними. first — первый ответ главы. */
function entryParts(heading: string | null, answer: string, photos: RowPhoto[], media: readonly Partial<AnswerMedia>[], first: boolean, m: TextMetrics, keepLines?: boolean): EntryPart[] {
  const { paragraphs, breaks } = splitParagraphsDetailed(answer);
  const blocks = answerBlocks(paragraphs, { plain: m.design.plainAnswers, breaks, keepLines });
  const rows = rowsByBlock(blocks, layoutInline(photos.map((p) => ({ p, style: normalizeStyle(p.inline) })), paragraphs.length));
  const cards = rowsByBlock(blocks, layoutMedia(normalizeMedia(media), paragraphs.length));
  const parts: EntryPart[] = [{ h: headingHeight(heading, first, m) }];
  const done = new Set<number>();
  // В одном месте текста сначала фото, потом QR-коды (как в PDF).
  const at = (key: number) => {
    done.add(key);
    for (const row of rows.get(key) ?? []) {
      const space = rowSpaceAbove(row, m.width, m.height);
      parts.push({ h: rowHeight(row, m) + space, brk: !!row[0].style.breakBefore, keep: space > 0 });
    }
    for (let i = (cards.get(key) ?? []).length; i > 0; i--) parts.push({ h: mediaCardHeight(m) });
  };
  if (blocks.length) at(-1);
  blocks.forEach((b, i) => {
    parts.push({ h: blockHeight(b, m, i === 0) });
    if (i < blocks.length - 1) at(i);
  });
  at(Number.POSITIVE_INFINITY);
  // Ряды и карточки без места в тексте (ответ без текста с местом «перед текстом») — в конец: высота не теряется.
  for (const key of new Set([...rows.keys(), ...cards.keys()])) if (!done.has(key)) at(key);
  return parts;
}

/** Высота ответа в вёрстке главы, pt: начало, блоки текста, ряды фото и карточки QR-кодов. first — первый ответ главы. */
function entryHeight(heading: string | null, answer: string, photos: RowPhoto[], media: readonly Partial<AnswerMedia>[], first: boolean, m: TextMetrics, keepLines?: boolean): number {
  return entryParts(heading, answer, photos, media, first, m, keepLines).reduce((sum, p) => sum + p.h, 0);
}

/**
 * Высота куска текста главы с разрывами «с новой страницы», pt: перед такой историей (или рядом фото) занятое
 * добивается до конца полосы, ряд с отступом автора, не поместившийся внизу полосы, — тоже. starts — где начинается
 * каждая история (pt от начала куска).
 */
function runHeight(items: readonly ContentItem[], m: TextMetrics, lead = 0) {
  const page = m.height - PAGE_RESERVE;
  // lead — заголовок главы над текстом (книга без начальных полос): с ним кусок занимает полосу, даже пустой.
  let used = lead;
  // Допуск на дробную полосу: занятое ровно до конца полосы — уже начало следующей.
  const nextPage = () => (used = Math.ceil(used / page - 1e-6) * page);
  const starts = items.map((it, i) => {
    const breaks = i > 0 && !!it.pageBreak;
    if (breaks) nextPage();
    const at = used;
    for (const part of entryParts(it.heading, it.answer, it.photos ?? [], it.media ?? [], i === 0 || breaks || !!it.continued, m, it.keepLines)) {
      const top = used - Math.floor(used / page + 1e-6) * page;
      if (top > 0.5 && (part.brk || (part.keep && top + part.h > page))) nextPage();
      used += part.h;
    }
    return at;
  });
  return { height: used, starts, pages: items.length || lead ? Math.max(1, Math.ceil(used / page)) : 0 };
}

/**
 * Полос в главе: начальная, текст (всё, что на полосе не помещается, переходит на следующую) и фотостраницы.
 * Текст — кусками между фото на всю страницу из историй (chapterRuns), каждое такое фото — своя полоса.
 */
type HeadChapter = Partial<Pick<ContentChapter, "number" | "title" | "epigraph">>;

/** Как начинается глава без начальной полосы (BookContent.chapterStart); нет — своей полосой. */
type Start = BookContent["chapterStart"];

/** inline — номер и название главы над текстом первого куска: их высота, pt. */
const headLead = (ch: HeadChapter, m: TextMetrics, start: Start) => (start === "inline" ? chapterHeadHeight(m.design, m.sizes, { title: ch.title ?? "", epigraph: ch.epigraph, number: ch.number ?? null }, m.width) : 0);

/**
 * Кусок, над которым номер и название главы (inline): первый с текстом — глава, начинающаяся с фото на всю страницу,
 * открывается фото, заголовок над текстом после него (как в PDF). Текста нет — над первым куском.
 */
const leadRun = (runs: ReturnType<typeof chapterRuns>) => Math.max(0, runs.findIndex((r) => r.items.length));

export function estimateChapterPages(ch: Pick<ContentChapter, "items" | "photos"> & HeadChapter, m: TextMetrics, start?: Start): number {
  const runs = chapterRuns(ch.items);
  const lead = headLead(ch, m, start);
  const first = leadRun(runs);
  const text = runs.reduce((sum, r, i) => sum + runHeight(r.items, m, i === first ? lead : 0).pages + (r.photo ? 1 : 0), 0);
  return (start ? 0 : 1) /* начальная полоса */ + text + photoPages(ch.photos).length;
}

/**
 * Полос оглавления. По главам без своих строк — по 18 строк на полосу (так оценка сходится с PDF у всех книг набора).
 * Иначе — по высоте строк: длинное название переносится, строка не делится между полосами (как в PDF).
 */
export function estimateTocPages(content: BookContent, m: TextMetrics): number {
  if (!hasToc(content)) return 0;
  if (!content.tocMode && !content.tocLines) return Math.ceil(content.chapters.length / 18);
  const parts = tocParts(content, m);
  return (parts.at(-1) ?? 0) + 1;
}

/** На какой полосе оглавления (с 0) стоит каждая его строка — по порядку bookToc. */
export function tocParts(content: BookContent, m: TextMetrics): number[] {
  const { sizes: S, scale, width, height } = m;
  const title = S.tocTitle * faceLineHeight(m.design.display) + (TOC.title.before + TOC.title.after) * scale;
  // Название — не шире TOC.entry.maxWidth (82%); справа отточие и номер страницы.
  const labelWidth = width * 0.82;
  let part = 0;
  let used = title;
  return bookToc(content).map((line) => {
    const chars = line.label.length + (line.number && tocNumbered(m.design) ? String(line.number).length + 2 : 0);
    const h = lines(chars, labelWidth - (line.level ? TOC.entry.indent * scale : 0), S.body) * S.body * faceLineHeight({ font: m.design.type.body, weight: 400 }) + TOC.entry.after * scale;
    if (used + h > height) {
      part += 1;
      used = 0;
    }
    used += h;
    return part;
  });
}

/**
 * С какой полосы главы (от начальной, 0) начинается каждый её ответ — для номеров страниц разделов в превью,
 * где книгу не верстают: по той же высоте ответов, что и объём главы.
 */
export function sectionPageOffsets(ch: Pick<ContentChapter, "items"> & HeadChapter, m: TextMetrics, start?: Start): number[] {
  const page = m.height - PAGE_RESERVE;
  const offsets = new Map<ContentItem, number>();
  let base = start ? 0 : 1; // начальная полоса главы
  const lead = headLead(ch, m, start);
  const runs = chapterRuns(ch.items);
  const first = leadRun(runs);
  for (const [i, run] of runs.entries()) {
    const r = runHeight(run.items, m, i === first ? lead : 0);
    run.items.forEach((it, i) => offsets.set(it, base + Math.floor(r.starts[i] / page)));
    base += r.pages + (run.photo ? 1 : 0);
  }
  // Пустые части (только фото перед собой) — на полосе следующей непустой.
  let next = base;
  return [...ch.items].reverse().map((it) => (next = offsets.get(it) ?? next)).reverse();
}

/** Доля текста главы (0…1), после которой начинается каждый ответ: 3D-книга переводит её в полосу по своему замеру. */
export function sectionShares(ch: Pick<ContentChapter, "items">, m: TextMetrics): number[] {
  const { starts, total } = sectionStarts(ch, m);
  return starts.map((used) => (total ? used / total : 0));
}

/** Высота текста главы до каждого ответа и всего, pt. */
function sectionStarts(ch: Pick<ContentChapter, "items">, m: TextMetrics) {
  let total = 0;
  const starts = ch.items.map((it, i) => {
    const before = total;
    total += entryHeight(it.heading, it.answer, it.photos ?? [], it.media ?? [], i === 0, m);
    return before;
  });
  return { starts, total };
}

/**
 * Страница начальной полосы главы или альбома, если следующая свободная — next (с 1). У книги с openersLeft начальная
 * полоса всегда слева, на чётной: нечётная следующая уходит под пустую полосу (как в PDF, flow-decisions.ts refineBlanks).
 */
export const openerPage = (content: Pick<BookContent, "openersLeft" | "openersRight">, next: number) => (blankBeforeOpener(openersSide(content), next) ? next + 1 : next);

/** Оценка количества страниц в готовой книге (до добивки до кратности). */
export function estimatePages(content: BookContent): number {
  const m = textMetrics(content.format, content.interior);
  let pages = frontPages(content); // титульный лист + оборот (без титула — ни того, ни другого)
  if (content.dedication) pages += 1;
  // Оглавление — в начале, после посвящения, или в конце (дизайн: tocAtEnd), перед финальной страницей.
  const toc = estimateTocPages(content, m);
  if (!content.interior.tocAtEnd) pages += toc;
  // Перед начальной полосой — пустая, если она должна встать слева, а выпала бы справа.
  // Без начальных полос глава начинается с новой страницы, где выпадет (пустых полос перед ней нет).
  for (const ch of content.chapters) pages = content.chapterStart ? pages + estimateChapterPages(ch, m, content.chapterStart) : openerPage(content, pages + 1) - 1 + estimateChapterPages(ch, m);
  if (content.galleryPhotos.length) pages = openerPage(content, pages + 1) + photoPages(content.galleryPhotos).length;
  if (content.interior.tocAtEnd) pages += toc;
  pages += 1; // финальная страница
  return pages;
}

/**
 * Страницы с содержанием (лимит тарифов v2): главы — начальные полосы, текст, фото — и альбом фото. Не считаются титул и
 * его оборот, посвящение, оглавление, пустые полосы перед главами и финальная страница.
 */
export function estimateContentPages(content: BookContent): number {
  const m = textMetrics(content.format, content.interior);
  const chapters = content.chapters.reduce((sum, ch) => sum + (content.chapterStart ? estimateChapterPages(ch, m, content.chapterStart) : estimateChapterPages(ch, m)), 0);
  const gallery = content.galleryPhotos.length ? 1 + photoPages(content.galleryPhotos).length : 0;
  return chapters + gallery;
}

/** Оценка для одного ответа: сколько страниц он займёт посреди главы (для индикатора в редакторе). */
export function estimateAnswerPages(heading: string | null, answer: string, photos: RowPhoto[], m: TextMetrics, media: readonly Partial<AnswerMedia>[] = [], keepLines?: boolean) {
  return entryHeight(heading, answer, photos, media, false, m, keepLines) / m.height;
}

/** Передние полосы книги для номеров полос превью: до оглавления, само оглавление (строки) и его полос по оценке. Оглавление в конце книги передних полос не занимает — его здесь нет. */
export interface FrontMatter {
  /** Титул и его оборот, посвящение. */
  before: number;
  /** Оглавление: строки и номера глав; нет — оглавления нет. */
  toc: { lines: TocLine[]; numbered: boolean; estimate: number } | null;
}

export function frontMatter(content: BookContent): FrontMatter {
  return {
    before: frontPages(content) + (content.dedication ? 1 : 0),
    toc: hasToc(content) && !content.interior.tocAtEnd ? { lines: bookToc(content), numbered: tocNumbered(content.interior), estimate: estimateTocPages(content, textMetrics(content.format, content.interior)) } : null,
  };
}

/**
 * Номер первой полосы первой главы (её начальной полосы или, без начальных полос, первой полосы текста): титул и его
 * оборот, посвящение, оглавление — как их ставит PDF (InteriorDocument). tocPages — полос оглавления (нет — по оценке).
 */
export function firstChapterPage(content: BookContent, tocPages?: number | null): number {
  const f = frontMatter(content);
  return f.before + (f.toc ? (tocPages ?? f.toc.estimate) : 0) + 1;
}
