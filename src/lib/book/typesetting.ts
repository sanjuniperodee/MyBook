/**
 * Спецификация набора блока — кегли, интерлиньяж, отбивки и отступы данными, в одном месте.
 * PDF (modules/production/infrastructure/pdf/interior/) и HTML-страницы (book-view/interior/)
 * только переводят эти числа в единицы своей среды: react-pdf — пункты, HTML — PageUnits (px или cqw).
 *
 * Единицы — в описании каждой группы: pt (кегли и отступы даны для A5, «× scale» — умножаются на масштаб
 * формата из interiorMetrics), em — доля кегля основного текста, «доля полосы» — доля ширины полосы набора,
 * мм — от обреза.
 */
import { fontFaces, fontMetrics, fontWidth, naturalLineHeight } from "./fonts";
import type { BookFormat, Rect } from "./formats";
import { frameInner } from "./interior-art/frames";
import type { FrameKind, InteriorDesign, QuoteStyle, TextAlign, TextFace } from "./interiors";
import { interiorMetrics, pageBox, pageSide } from "./page-geometry";

// ─── кегли и отбивки оформления ─────────────────────────────────────────────

/** Кегли и отбивки в pt для конкретного формата — общие для PDF и HTML-превью. */
export interface InteriorSizes {
  body: number;
  heading: number;
  label: number;
  /** Отбивка после подписи «Глава N». */
  kickerGap: number;
  openerTitle: number;
  numeral: number;
  kicker: number;
  epigraph: number;
  /** Отбивка виньетки сверху и снизу. */
  vignetteGap: number;
  title: number;
  subtitle: number;
  dedication: number;
  tocTitle: number;
  end: number;
  caption: number;
  folio: number;
  colophon: number;
  year: number;
  runningHead: number;
  /** Отбивки в тексте: после заголовка, перед заголовком и перед ответом без заголовка. */
  afterHeading: number;
  beforeHeading: number;
  beforeHeadless: number;
}

export function interiorSizes(design: InteriorDesign, scale: number): InteriorSizes {
  const body = design.type.bodySize * scale;
  const { opener } = design;
  return {
    body,
    heading: body * design.heading.size,
    label: design.label.size * scale,
    kickerGap: 14 * scale,
    openerTitle: opener.titleSize * scale,
    numeral: (opener.numeral?.size ?? 56) * scale,
    kicker: (opener.kicker?.size ?? design.label.size) * scale,
    epigraph: 10 * scale,
    vignetteGap: 14 * scale,
    title: (design.titlePage?.size ?? 30) * scale,
    subtitle: 12 * scale,
    dedication: 13 * scale,
    tocTitle: 22 * scale,
    end: 14 * scale,
    caption: 9 * scale,
    folio: 8 * scale,
    colophon: 7.5 * scale,
    year: 7 * scale,
    runningHead: Math.min(design.label.size, 6.6) * scale,
    afterHeading: 8 * scale,
    beforeHeading: 20 * scale,
    beforeHeadless: 10 * scale,
  };
}

/** Длина линеек виньетки, pt: на титуле, в начале главы и в конце книги. */
export const VIGNETTE_RULE = { title: 34, opener: 26, end: 20 } as const;

/** Где по высоте полосы набора начинается блок на парадных полосах. */
export const DISPLAY_TOP = { title: 0.32, dedication: 0.34, end: 0.36 } as const;

/** CSS-трекинг и регистр начертания (для HTML); в PDF те же значения в pt. */
export function trackingPt(face: Pick<TextFace, "tracking">, size: number) {
  return (face.tracking ?? 0) * size;
}

// ─── текст главы ────────────────────────────────────────────────────────────

/**
 * Блоки набора ответа (answer-blocks.ts): кегль, отбивки и отступы — em; линейка цитаты — pt;
 * поля цитаты по центру и отступ стихов — доля полосы.
 */
export const ANSWER = {
  /** Абзац: отбивка после. */
  para: { after: 0.45 },
  /** Лид — курсивом крупнее. */
  lede: { size: 1.08, lineHeight: 1.4, after: 0.7 },
  /** Выделенный короткий ответ: слева — линейка rule и отступ от неё indent, по центру — поля inset. */
  quote: { size: 1.32, lineHeight: 1.42, before: 0.15, after: 0.6, rule: 1.6, indent: 1.1, inset: 0.08 },
  /** Список: отбивка после, между пунктами и ширина колонки маркера (у нумерованного шире). */
  list: { after: 0.45, gap: 0.3, marker: 1.2, orderedMarker: 1.6 },
  /** Стихи: отбивки и отступ слева (по центру — без отступа); stanza — просвет между строфами (пустая строка автора), em. */
  verse: { before: 0.2, after: 0.65, indent: 0.08, stanza: 1.3 },
  /** Выделенная строка (**…**): жирным, после — отбивка в 2–3 строки, чтобы отделить следующий текст (пожелание). */
  strong: { weight: 700, before: 0.3, after: 3.5 },
} as const;

/** Капитель — начальные слова главы: кегль и разрядка, em. */
export const LEAD_IN = { size: 0.86, tracking: 0.07 } as const;

/**
 * Начальные слова главы для капители: до трёх слов, но не длиннее ~22 знаков и не дальше
 * первого знака препинания. Возвращает [капитель, остаток абзаца].
 */
export function splitLeadIn(paragraph: string): [string, string] {
  const words = paragraph.match(/\S+\s*/g) ?? [];
  const lead: string[] = [];
  for (const w of words) {
    if (lead.length && (lead.length >= 3 || (lead.join("") + w).trim().length > 22)) break;
    lead.push(w);
    if (/[,.;:!?…—)»]$/.test(w.trim())) break;
  }
  // Капитель не обрывается на предлоге или союзе: «МЫ ВСТРЕТИЛИСЬ в самый…», а не «МЫ ВСТРЕТИЛИСЬ В самый…».
  while (lead.length > 1 && lead[lead.length - 1].trim().replace(/[^\p{L}]/gu, "").length <= 2) lead.pop();
  const head = lead.join("").trimEnd();
  return [head, paragraph.slice(head.length)];
}

/**
 * Капитель абзаца: [капитель, остаток] для text — части абзаца с знака skip (у абзаца с буквицей первая буква снята).
 * mark — пометка автора (^^…^^, AnswerBlock.lead: сколько первых знаков абзаца капителью) — в любом месте главы; без неё —
 * начальные слова главы по правилу splitLeadIn, если auto (дизайн с капителью и абзац открывает главу).
 */
export function leadParts(text: string, auto: boolean, mark?: number, skip = 0): [string, string] {
  if (mark) {
    const n = Math.max(0, Math.min(text.length, mark - skip));
    return [text.slice(0, n), text.slice(n)];
  }
  return auto ? splitLeadIn(text) : ["", text];
}

/** Заголовок вопроса: интерлиньяж и акцентная линейка над ним — длина и отбивка после pt × scale, толщина pt. */
export const HEADING = { lineHeight: 1.22, bar: { width: 14, thickness: 1.2, after: 6 } } as const;

/**
 * Сколько места, pt, нужно за заголовком и разделителем, чтобы они не остались последними на полосе
 * (react-pdf minPresenceAhead; в HTML то же правило — break-after: avoid).
 */
export const KEEP_WITH_NEXT = 40;

/** Разделитель-рисунок между ответами без заголовка: отбивка сверху и добавка к отбивке снизу (beforeHeadless), em. */
export const DIVIDER = { before: 0.3, after: 0.2 } as const;

/**
 * Ряд фото внутри ответа (inline-photo.ts): отбивки ряда — em; толщина рамки полароида и «линии» — pt;
 * подпись под фото — отбивка, pt; подпись в поле полароида — от низа карточки, доля нижнего поля.
 */
export const INLINE_ROW = { before: 0.5, after: 1, polaroidBorder: 0.5, lineBorder: 1, captionGap: 6, polaroidCaption: 0.22 } as const;

/**
 * Карточка видео или музыки в ответе (answer-media.ts): QR-код слева, справа — вид («Видео · YouTube»), подпись
 * и подсказка «наведите камеру». Сторона кода (≈ 21 мм — уверенно читается с бумаги), поля, промежуток и скругление —
 * pt × scale, рамка — pt; отбивки карточки — em; подпись — доля кегля основного текста, не длиннее двух строк;
 * значок вида — доля кегля служебной надписи; отбивки внутри колонки текста — pt × scale.
 */
export const MEDIA_CARD = {
  qr: 60,
  pad: 7,
  gap: 11,
  radius: 5,
  border: 0.5,
  before: 0.5,
  after: 1,
  title: { size: 1.06, lineHeight: 1.25, maxLines: 2 },
  icon: 1.15,
  labelGap: 4,
  noteGap: 3.5,
} as const;

/** Концовка главы: отбивка перед виньеткой — доля отбивки перед заголовком. */
export const CHAPTER_TAIL = { before: 1.1 } as const;

/**
 * Отбивки блока набора ответа, pt: сверху и снизу — те же, что у PDF (pdf/interior/text-block.tsx). HTML-превью по ним
 * складывает соседние отбивки, как react-pdf (у него поля не схлопываются, а браузер берёт большее из двух).
 */
export function blockSpace(design: InteriorDesign, sizes: Pick<InteriorSizes, "body">, kind: "para" | "lede" | "quote" | "list" | "verse" | "strong"): { before: number; after: number } {
  const b = sizes.body;
  switch (kind) {
    case "para":
      return { before: 0, after: b * paraAfter(design) };
    case "lede":
      return { before: 0, after: b * ANSWER.lede.after };
    case "list":
      return { before: 0, after: b * ANSWER.list.after };
    case "quote":
      return { before: b * ANSWER.quote.before, after: b * ANSWER.quote.after };
    case "verse":
      return { before: b * ANSWER.verse.before, after: b * ANSWER.verse.after };
    case "strong":
      return { before: b * ANSWER.strong.before, after: b * ANSWER.strong.after };
  }
}

/**
 * Сколько текста должно стоять под заголовком на той же полосе, pt (около трёх строк): меньше — доводка начинает ответ
 * с новой полосы (flow-decisions.ts, minLead). Одно число у PDF и превью.
 */
export const flowMinLead = (design: InteriorDesign, sizes: Pick<InteriorSizes, "body">) => sizes.body * design.type.lineHeight * 2.6;

/**
 * Проходов доводки вёрстки не больше: за проход — не больше одного решения на кусок главы, и длинной книге нужно больше
 * (118 полос — 14 проходов, 194 — 24). Считаем проходы, не время: иначе вёрстка зависела бы от нагрузки.
 */
export const FLOW_PASSES = 40;

// ─── дизайнер: основной текст, цитаты, заголовки, буквица ───────────────────
// Без настроек дизайнера (design.text, quote, heading.face, dropCap) всё ниже возвращает прежние значения.

/** Выключка основного текста. */
export const bodyAlign = (design: InteriorDesign): TextAlign => design.text?.align ?? "justify";

/** Отбивка после абзаца, em. */
export const paraAfter = (design: InteriorDesign) => design.text?.paraGap ?? ANSWER.para.after;

/** Красная строка, em (0 — нет). */
export const indentEm = (design: InteriorDesign) => design.text?.indent ?? 0;
/** Красная строка у абзаца: у первого блока ответа — только если автор включил «и у первого абзаца». */
export const paraIndent = (design: InteriorDesign, first: boolean) => !first || design.text?.indentFirst === true;
/**
 * Номера глав в оглавлении («1. …»): нет, когда автор убрал номер главы («Номер главы» — «Без номера») — тогда
 * номер, если нужен, автор пишет в самом названии главы, и оглавление его не дублирует.
 */
export const tocNumbered = (design: InteriorDesign) => design.opener.number !== "none";

/** Насыщенность основного текста. */
export const bodyWeight = (design: InteriorDesign) => design.text?.weight ?? 400;

/**
 * Узкая колонка текста: поля слева и справа внутри полосы набора, доли её ширины. Текст влево — колонка у левого края
 * (асимметричная вёрстка), вправо — у правого, иначе — по центру.
 */
export function measureInsets(design: InteriorDesign): { left: number; right: number } {
  const m = design.text?.measure ?? 1;
  if (m >= 1) return { left: 0, right: 0 };
  const side = 1 - m;
  const align = bodyAlign(design);
  if (align === "left") return { left: 0, right: side };
  if (align === "right") return { left: side, right: 0 };
  return { left: side / 2, right: side / 2 };
}

/** Начертание цитат, лида, эпиграфов, посвящения и подзаголовка: своё или курсив основного шрифта. */
export const quoteFace = (design: InteriorDesign): TextFace => design.quote?.face ?? { font: design.type.body, weight: 400, italic: true };

/** Вид выделенной цитаты; по умолчанию — как раньше: по центру у центрованных заголовков, иначе с линейкой. */
export const quoteStyle = (design: InteriorDesign): QuoteStyle => design.quote?.style ?? (design.heading.align === "center" ? "center" : "rule");

/** Крупная кавычка у цитаты «mark»: кегль и сдвиг, em кегля цитаты. */
export const QUOTE_MARK = { size: 2.6, lineHeight: 0.9, after: -0.2 } as const;

/** Начертание заголовков разделов. */
export const headingFace = (design: InteriorDesign): TextFace =>
  design.heading.face ?? { font: design.type.heading, weight: design.type.headingWeight, italic: design.type.headingItalic };

/** План буквицы: кегль, отступ сверху (PDF и HTML считают базовую линию по-разному), промежуток до текста и высота. */
export interface DropCapPlan {
  style: "drop" | "raised";
  lines: number;
  face: TextFace;
  color: string;
  /** Кегль буквицы, pt. */
  size: number;
  /** Интерлиньяж строки буквицы (множитель): строка высотой с выносной элемент — базовая линия на её нижнем крае. */
  lineHeight: number;
  /**
   * Сдвиг буквицы от верха абзаца, pt (react-pdf ставит базовую линию на ascent от верха строки; HTML — так же, со
   * сдвигом строки pdfLineCss).
   */
  top: number;
  /** Промежуток между буквицей и текстом, pt. */
  gap: number;
  /** Высота строк рядом с буквицей, pt (lines строк основного текста). */
  height: number;
}

/** Буквица в начале главы по дизайну; нет буквицы — null. */
export function dropCapPlan(design: InteriorDesign, sizes: InteriorSizes): DropCapPlan | null {
  const dc = design.dropCap;
  if (!dc) return null;
  const face = dc.face ?? design.display;
  const color = dc.color === "ink" ? design.palette.ink : design.palette.accent;
  const lines = Math.min(4, Math.max(2, Math.round(dc.lines)));
  const S = sizes.body;
  const lineH = S * design.type.lineHeight;
  const cap = fontMetrics(face.font);
  const body = fontMetrics(design.type.body);
  if (dc.style === "raised") {
    const size = S * (1.5 + 0.55 * (lines - 1));
    // Строка с буквицей выше обычной ровно на выносной элемент буквы: react-pdf ставит базовую линию на ascent от верха
    // строки, и следующая строка должна стоять на обычном интерлиньяже от неё, а не прижиматься.
    const lineHeight = (cap.ascent * size + lineH - body.ascent * S) / size;
    return { style: "raised", lines, face, color, size, lineHeight, top: 0, gap: 0, height: lineH };
  }
  // Верх прописной буквицы — на высоте прописных первой строки, базовая линия — на базовой линии строки lines.
  const size = ((lines - 1) * lineH + body.cap * S) / cap.cap;
  const pdfBase = (lines - 1) * lineH + body.ascent * S;
  return {
    style: "drop",
    lines,
    face,
    color,
    size,
    lineHeight: cap.ascent,
    top: pdfBase - cap.ascent * size,
    gap: S * 0.35,
    height: lines * lineH,
  };
}

/**
 * Оценка, сколько знаков встанет в строки рядом с опущенной буквицей, — для первого прохода вёрстки: дальше место
 * продолжения берётся из настоящей раскладки (flow.dropSplit). Одна для PDF (pdf/interior/text-block.tsx) и превью:
 * от неё зависит первый проход, а решения доводки копятся с него.
 */
export function estimateDropSplit(text: string, design: InteriorDesign, sizes: Pick<InteriorSizes, "body">, plan: DropCapPlan, columnWidthPt: number) {
  const S = sizes.body;
  const capW = plan.size * fontWidth(plan.face.font) * 1.3 + plan.gap;
  const width = columnWidthPt - capW;
  const perLine = Math.max(8, Math.floor(width / (S * fontWidth(design.type.body))));
  let pos = 0;
  for (let line = 0; line < plan.lines && pos < text.length; line++) {
    const end = Math.min(text.length, pos + perLine);
    const space = end >= text.length ? text.length : text.lastIndexOf(" ", end);
    pos = space > pos ? space + 1 : end;
  }
  return pos;
}

/** Буква для буквицы и остаток абзаца; абзац начинается не с буквы или цифры (тире, кавычка) — буквицы нет. */
export function splitInitial(text: string): [string, string] | null {
  const m = /^[\p{L}\p{N}]/u.exec(text);
  return m ? [m[0], text.slice(m[0].length)] : null;
}

// ─── подписи к снимкам на фотостранице ──────────────────────────────────────

/** Начертание подписи; label — служебной надписью оформления (разрядка — от её базового кегля, как у колонтитула). */
export interface PhotoCaptionFace {
  face: TextFace;
  label: boolean;
  lineHeight: number;
  color: string;
}

/**
 * Подпись по design.photos.caption: от руки — Caveat цветом текста, прописными — служебной надписью,
 * курсивом — основным шрифтом. Интерлиньяж — и в вёрстке, и в оценке высоты подписи (photo-pages.ts).
 */
export function photoCaptionFace(design: InteriorDesign): PhotoCaptionFace {
  const P = design.palette;
  if (design.photos.captionFace) return { face: design.photos.captionFace, label: false, lineHeight: 1.3, color: P.muted };
  if (design.photos.caption === "hand") return { face: { font: "caveat", weight: 500 }, label: false, lineHeight: 1.15, color: P.ink };
  if (design.photos.caption === "label") return { face: design.label, label: true, lineHeight: 1.3, color: P.muted };
  return { face: { font: design.type.body, weight: 400, italic: true }, label: false, lineHeight: 1.3, color: P.muted };
}

/** Кегль подписи на фотостранице, pt. */
export function photoCaptionSize(design: InteriorDesign, S: InteriorSizes) {
  // Своё начертание подписи: рукописное — крупнее, как подпись от руки, остальные — кеглем подписи.
  if (design.photos.captionFace) return fontFaces[design.photos.captionFace.font].category === "script" ? S.caption * 1.4 : S.caption;
  return design.photos.caption === "hand" ? S.caption * 1.5 : design.photos.caption === "label" ? S.caption * 0.8 : S.caption;
}

// ─── колонтитул и колонцифра ────────────────────────────────────────────────

/** Колонтитул: строка и линейка — на доле верхнего поля от обреза; толщина линейки, pt. */
export const RUNNING_HEAD = { top: 0.36, ruleTop: 0.62, rule: 0.4 } as const;

/**
 * Колонцифра: на drop мм ниже середины нижнего поля; кегль, когда она набрана служебной надписью, — доля кегля колонцифры;
 * на полосе с рамкой — на frameGap мм выше её внутреннего края.
 */
export const FOLIO = { drop: 2, labelSize: 0.85, frameGap: 2, reserve: 14 } as const;

/** Верх строки колонтитула от верхнего обреза, мм. */
export function runningHeadTop(format: BookFormat) {
  return interiorMetrics[format.id].marginTop * RUNNING_HEAD.top;
}

/** Верх линейки колонтитула от верхнего обреза, мм. */
export function runningRuleTop(format: BookFormat) {
  return interiorMetrics[format.id].marginTop * RUNNING_HEAD.ruleTop;
}

/** Низ строки колонцифры от нижнего обреза, мм. */
export function folioBottom(format: BookFormat) {
  return interiorMetrics[format.id].marginBottom / 2 - FOLIO.drop;
}

/** Низ строки колонцифры на полосе с рамкой frame (посвящение, финал, начальная полоса): внутри рамки, не на её линиях. */
export function folioBottomIn(format: BookFormat, frame: FrameKind) {
  const inner = frameInner(frame, pageBox(format, 0));
  return inner ? Math.max(folioBottom(format), inner + FOLIO.frameGap) : folioBottom(format);
}

/**
 * Плашка под колонцифрой, когда низ полосы закрыт снимком: бумага полосы с непрозрачностью opacity, поля padX/padY
 * и запас строки band (по нему ищется, закрыто ли место номера), мм.
 */
export const FOLIO_PLATE = { opacity: 0.88, padX: 2.2, padY: 0.9, band: 7 } as const;

/**
 * Цвет плашки колонцифры: бумага полосы (#RRGGBB) с прозрачностью — номер на ней остаётся непрозрачным. solid — без
 * прозрачности: плашка не видна, а линия нижней графики полосы прерывается вокруг номера («—— 4 ——»).
 */
export function folioPlateColor(paper: string, solid = false) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(paper.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${solid ? 1 : FOLIO_PLATE.opacity})`;
}

/** Закрывает ли прямоугольник (мм от верхнего левого угла обреза) место колонцифры — тогда номер ставится на плашку. */
export function folioCovered(format: BookFormat, rect: { y: number; h: number }, frame: FrameKind = "none") {
  const bottom = format.heightMm - folioBottomIn(format, frame) + FOLIO_PLATE.padY;
  const top = bottom - FOLIO_PLATE.band;
  return rect.y < bottom && rect.y + rect.h > top;
}

/**
 * Сторона колонцифры: по оформлению (по центру или у внешнего края; recto — правая полоса). avoid — орнамент внизу
 * полосы (редакция оформления): если номер встал бы на него, он уходит — из центра к внешнему краю, от края в центр.
 * reserve — сколько места по ширине держать под номер с плашкой, мм.
 */
export function folioSide(format: BookFormat, align: "center" | "outer", recto: boolean, avoid?: Rect | null, frame: FrameKind = "none"): "left" | "center" | "right" {
  const outer = recto ? ("right" as const) : ("left" as const);
  const order = align === "outer" ? [outer, "center" as const] : ["center" as const, outer];
  if (!avoid || !folioCovered(format, avoid, frame)) return order[0];
  const side = pageSide(format), w = format.widthMm, half = FOLIO.reserve / 2;
  const span = { left: [side, side + FOLIO.reserve], center: [w / 2 - half, w / 2 + half], right: [w - side - FOLIO.reserve, w - side] } as const;
  return order.find((at) => span[at][1] <= avoid.x || span[at][0] >= avoid.x + avoid.w) ?? order[0];
}

/**
 * Колонцифра начальной полосы: "shot" — её место закрыл снимок главы (плашка из бумаги книги, цвет книги);
 * "plate" — закрыла пластина или полоса материала (плашка из бумаги заливки, цвет подписей полосы); "plain" — как есть.
 */
export function openerFolio(format: BookFormat, frame: FrameKind, shot: { y: number; h: number } | null, layers: ({ y: number; h: number } | null | undefined)[]) {
  if (shot && folioCovered(format, shot, frame)) return "shot" as const;
  return layers.some((r) => r && folioCovered(format, r, frame)) ? ("plate" as const) : ("plain" as const);
}

// ─── парадные полосы ────────────────────────────────────────────────────────

/**
 * Начальная полоса главы: цифра номера (интерлиньяж; отбивка — доля её кегля), название и эпиграф
 * (интерлиньяж, наибольшая ширина), рамка карточки снимка, pt. В HTML снимок в карточке отсчитывается
 * от внутреннего края рамки — сдвиг cardInsetHtml, мм (≈ толщина рамки).
 */
export const OPENER = {
  numeral: { lineHeight: 1, after: 0.12 },
  title: { lineHeight: 1.15, maxWidth: "90%" },
  epigraph: { lineHeight: 1.55, maxWidth: { left: "85%", center: "78%" } },
  cardBorder: 0.4,
  cardInsetHtml: 0.14,
} as const;

/**
 * Композиции титула (titlePage.layout): акцентная линейка «влево» — длина pt × scale и толщина pt; «крупный набор» —
 * отступ сверху (доля полосы набора), кегль относительно названия, интерлиньяж и толщина линейки над выходными строками, pt.
 */
export const TITLE_LAYOUT = { bar: 24, barThickness: 1.2, stackTop: 0.04, stackScale: 1.45, stackLineHeight: 1.02, stackSubtitle: 0.22, ruleThickness: 0.6 } as const;

/** Титул, оборот титула, посвящение и финал: интерлиньяж, наибольшая ширина и отбивки (pt). */
export const FRONT = {
  title: { lineHeight: 1.15 },
  subtitle: { before: 10 },
  colophon: { lineHeight: 1.6 },
  dedication: { lineHeight: 1.6, maxWidth: "85%" },
  endYear: { before: 16 },
} as const;

/** Оглавление: отбивки заголовка и строк — pt × scale; отточие — толщина и поля, pt; наибольшая ширина названия главы. */
export const TOC = {
  title: { before: 20, after: 26 },
  /** indent — отступ строки раздела под главой (режим «главы и заголовки»), pt. */
  entry: { after: 7, maxWidth: "82%", indent: 14 },
  leader: { width: 0.6, side: 5, bottom: 3 },
} as const;

/**
 * Интерлиньяж строк, которым в PDF он не задан: react-pdf ставит их строками высотой по метрикам шрифта
 * (ascent − descent + lineGap) — так же их ставит и HTML (naturalLineHeight). Здесь — только то, что метрикой шрифта
 * не выражается: у «* * *» в PDF шрифта нет (встроенный Helvetica: ascent 900, descent −200).
 */
export const HTML_LINE_HEIGHT = {
  stars: 1.1,
  polaroidCaption: 1.1,
} as const;

/** Высота строки без интерлиньяжа у начертания дизайна — как у react-pdf (множитель кегля). */
export const faceLineHeight = (f: Pick<TextFace, "font" | "weight" | "italic">) => naturalLineHeight(f.font, f.weight, !!f.italic);
