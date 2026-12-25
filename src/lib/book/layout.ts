/**
 * Сборка содержимого книги и помощники фотостраниц. Модуль общий для сервера и браузера.
 */
import type { Locale } from "@/i18n/config";
import { applyGender } from "../content/gender";
import { bookKind, type BookKind } from "../content/kinds";
import type { AnswerMedia, Book, BookChapter, BookQuestion, InlinePhotoStyle, Photo } from "@/shared/infrastructure/db/schema";
import { normalizeMedia } from "./answer-media";
import { joinParagraphs, MAX_INLINE_HEIGHT_SHARE, splitParagraphsDetailed } from "./inline-photo";
import { getFormat, type BookFormat } from "./formats";
import { bookInterior, type InteriorDesign } from "./interiors";
import { textArea } from "./page-geometry";
import { GALLERY_KEY, isCustomToc, tocKey, type TocLines, type TocMode } from "./toc";
import type { PhotoCrop } from "./photo-crop";
import { printableText } from "./printable";
import type { ChapterStart } from "./chapter-head";

export interface ContentItem {
  id: string;
  heading: string | null;
  answer: string;
  /** Фото, вставленные в ответ (печатаются после текста). */
  photos?: PhotoItem[];
  /** Видео и музыка — QR-коды с подписью (answer-media.ts); нет — ключа нет (отпечаток кэша прежних книг не меняется). */
  media?: AnswerMedia[];
  /** Автор просил начать историю с новой страницы; нет — ключа нет. */
  pageBreak?: true;
  /** Перед этой частью — фото на всю страницу (под обрез) из той же истории: текст до него — в предыдущей части. */
  photoBefore?: PhotoItem;
  /** Строки ответа — как набрал автор (books.keep_lines); нет — ключа нет: прежние книги собираются как раньше. */
  keepLines?: true;
  /** Продолжение истории после фото на всю страницу: без заголовка и разделителя, в оглавление не идёт. */
  continued?: true;
}

export interface PhotoItem {
  id: string;
  caption: string;
  layout: "full" | "bleed" | "half" | "grid";
  width: number;
  height: number;
  storageKey: string;
  thumbKey: string;
  questionId?: string | null;
  inline?: InlinePhotoStyle | null;
  /** Кадр автора (photo-crop.ts); нет — ключа нет (отпечаток кэша прежних книг не меняется). */
  crop?: PhotoCrop;
  /** Глава, выбранная автором для фото вне историй; нет — по правилу книги. */
  chapter?: string;
  /** Снимок начала этой главы. */
  opener?: true;
}

export interface ContentChapter {
  key: string;
  number: number;
  title: string;
  epigraph?: string;
  items: ContentItem[];
  photos: PhotoItem[];
  /** Снимок на начальной полосе главы — в оформлениях, где глава открывается фото (первое фото главы). */
  openerPhoto?: PhotoItem;
  /** Название главы по книге, если автор переименовал её (title — новое); нет — не переименована. */
  defaultTitle?: string;
  /** Эпиграф главы по книге, если автор написал свой (epigraph — новый); нет — не менялся. */
  defaultEpigraph?: string;
  /**
   * Главы, которые автор убрал (toc.ts, скрытая строка главы): их истории идут дальше в этой главе с ответа at.
   * Нужны редактору оглавления, чтобы главу можно было вернуть. Нет — ничего не убрано.
   */
  folded?: { key: string; title: string; at: number }[];
}

export interface BookContent {
  /** Язык книги: на нём печатаются служебные надписи (оглавление, «Глава N») и расставляются переносы. */
  language: Locale;
  /** Вид книги (lib/content/kinds): от него зависят подписи служебных полос. */
  kind: BookKind;
  format: BookFormat;
  /** Оформление страниц: шрифты, цвета, виньетки, начальные полосы глав. */
  interior: InteriorDesign;
  title: string;
  subtitle: string;
  authorName: string;
  recipientName: string;
  /** Автобиография: кто записал со слов рассказчика — строка на обороте титула; у остальных книг пусто. */
  recordedBy: string;
  dedication: string;
  showToc: boolean;
  /** Оглавление не по умолчанию (toc.ts); по главам без своих строк — ключей нет (отпечаток кэша прежних книг не меняется). */
  tocMode?: TocMode;
  tocLines?: TocLines;
  chapters: ContentChapter[];
  /** Фото, вынесенные в отдельный раздел в конце книги. */
  galleryPhotos: PhotoItem[];
  /**
   * Снимок на начальной полосе альбома в конце (оформления, где глава открывается фото): выбранный автором — фото с
   * альбомом и отметкой фото главы (photos.chapter = GALLERY_KEY, opener). Нет — полоса с названием, как раньше.
   */
  galleryOpenerPhoto?: PhotoItem;
  /** Название раздела фото в конце книги (начальная полоса и строка оглавления) — по виду книги. */
  galleryTitle: string;
  year: number;
  /**
   * Начальная полоса главы и альбома — всегда слева, текст справа, как разворот главы в «Страницах» (PAGINATION_REV_2);
   * где по счёту она выпала бы справа, перед ней пустая полоса. Нет — прежняя вёрстка (отпечаток кэша прежних книг не меняется).
   */
  openersLeft?: true;
  /**
   * Начальная полоса главы и альбома — всегда справа (нечётная), как в изданных книгах (PAGINATION_REV_RIGHT); где по счёту
   * она выпала бы слева, перед ней пустая полоса. Ключ только у таких книг — отпечаток прежних не меняется.
   */
  openersRight?: true;
  /**
   * Своя фраза последней страницы (books.end_text): пусто — без фразы. Нет — «Продолжение следует…» (отпечаток кэша
   * прежних книг не меняется).
   */
  endText?: string;
  /**
   * Глава без начальной полосы (books.chapter_start, chapter-head.ts): inline — с новой страницы сразу с текста, номер и
   * название над ним; none — чистым текстом без названия. Снимка главы нет: фото идут после главы. Альбом свою полосу
   * сохраняет. Нет — у каждой главы своя начальная полоса (отпечаток кэша прежних книг не меняется).
   */
  chapterStart?: Exclude<ChapterStart, "page">;
  /**
   * Без титульного листа (books.title_page = false): не печатаются ни титул, ни его оборот (выходные данные) — две
   * полосы, чтобы чётность не сдвинулась. Нет — титул есть (отпечаток кэша прежних книг не меняется).
   */
  titlePage?: false;
}

/** Страниц перед посвящением: титул и его оборот; без титула — ни одной (BookContent.titlePage). */
export const frontPages = (content: Pick<BookContent, "titlePage">) => (content.titlePage === false ? 0 : 2);

export type QuestionLike = Pick<BookQuestion, "id" | "chapter" | "position" | "title" | "displayText" | "hideHeading" | "answer" | "questionKey"> & {
  media?: readonly Partial<AnswerMedia>[] | null;
  /** «С новой страницы» (book_questions.page_break); нет — как раньше. */
  pageBreak?: boolean | null;
};
export type BookLike = Pick<
  Book,
  | "theme"
  | "language"
  | "title"
  | "subtitle"
  | "authorName"
  | "authorGender"
  | "recordedBy"
  | "recipientName"
  | "recipientGender"
  | "dedication"
  | "interior"
  | "format"
  | "photoPlacement"
  | "showToc"
  | "coverPhotoId"
> &
  /** Оглавление (toc.ts): нет — по главам, без своих строк. */
  Partial<Pick<Book, "tocMode" | "tocLines">> &
  /** Фраза последней страницы (end-page.ts): нет или null — «Продолжение следует…». */
  Partial<Pick<Book, "endText">> &
  /** Строки ответов как набрал автор (answer-blocks.ts, keepLines); нет — прежнее правило. */
  Partial<Pick<Book, "keepLines">> &
  /** Как начинается глава (chapter-head.ts); нет — своей начальной полосой. */
  Partial<Pick<Book, "chapterStart">> &
  /** Титульный лист (books.title_page); нет — есть. */
  Partial<Pick<Book, "titlePage">> &
  /**
   * Правила раскладки фото (LAYOUT_REV_2) и остальные снимки обложки и оборота: правила 2 не ставят их внутрь сами.
   * Полная строка книги их даёт; нет — прежние правила, других снимков обложки нет.
   */
  Partial<Pick<Book, "layoutRev" | "coverPhotoExtra" | "backPhotoId" | "backPhotoExtra">> &
  /** Полосы глав (PAGINATION_REV_2); нет — прежние: начальная полоса главы там, куда выпадет. */
  Partial<Pick<Book, "paginationRev">> & {
    /**
     * Снимки, которые обложка и оборот печатают на самом деле (buildBookContent считает их по полной строке книги);
     * нет — обложкой считаются все выбранные для неё снимки.
     */
    coverPhotos?: CoverPhotos;
    /** Настройки дизайнера страниц (interiors/style.ts): нет — стиль как есть. */
    interiorStyle?: unknown;
  };

/**
 * Снимки, которые печатают обложка (по местам шаблона) и оборот (по варианту, который получится), — cover-photos.ts.
 * Считает сервер: каталог обложек в браузер не грузится.
 */
export interface CoverPhotos {
  front: readonly string[];
  back: readonly string[];
}

/** Ссылки книги на снимки обложки и оборота. */
export type CoverRefs = Partial<Pick<BookLike, "coverPhotoId" | "coverPhotoExtra" | "backPhotoId" | "backPhotoExtra" | "coverPhotos">>;

/**
 * Правила раскладки фото «у каждого фото одно место» (books.layout_rev = 2): снимок обложки в ответе печатается,
 * снимки обложки и оборота не попадают внутрь сами, глава открывается только фото, которое выбрал автор.
 * 1 (и книга без версии) — прежние правила.
 */
export const LAYOUT_REV_2 = 2;

/**
 * Полосы глав (books.pagination_rev = 2): начальная полоса главы и альбома всегда слева (чётная), текст — справа, как
 * разворот главы в «Страницах»; где по счёту она выпала бы справа, перед ней пустая полоса. 1 (и книга без версии) —
 * прежние: начальная полоса там, куда выпадет. Заказанные до выпуска книги остаются на 1: их печатные файлы уже собраны.
 */
export const PAGINATION_REV_2 = 2;
/**
 * Полосы глав (books.pagination_rev = 3): начальная полоса главы и альбома всегда справа (нечётная), перед ней при нужде
 * пустая. Своё значение той же колонки, а не новое поле: 1 и 2 у книг не меняются, отпечатки заказанных — тоже.
 */
export const PAGINATION_REV_RIGHT = 3;

/** С какой стороны начальные полосы глав: где выпадет (auto), всегда слева, всегда справа — по books.pagination_rev. */
export const CHAPTER_SIDES = ["auto", "left", "right"] as const;
export type ChapterSide = (typeof CHAPTER_SIDES)[number];
export const chapterSideOf = (paginationRev: number | null | undefined): ChapterSide => (paginationRev === PAGINATION_REV_2 ? "left" : paginationRev === PAGINATION_REV_RIGHT ? "right" : "auto");
export const paginationRevOf = (side: ChapterSide) => (side === "left" ? PAGINATION_REV_2 : side === "right" ? PAGINATION_REV_RIGHT : 1);

/** Сторона начальных полос книги (BookContent): null — где выпадет. */
export const openersSide = (c: Pick<BookContent, "openersLeft" | "openersRight">): "left" | "right" | null => (c.openersLeft ? "left" : c.openersRight ? "right" : null);
/** Нужна ли пустая полоса перед начальной полосой, которая выпала бы на страницу page (с 1): слева — чётные, справа — нечётные. */
export const blankBeforeOpener = (side: "left" | "right" | null, page: number) => (side === "left" ? page % 2 === 1 : side === "right" ? page % 2 === 0 : false);

/** Фото не печатается внутри книги — выбор автора (photos.chapter); у обложки свои снимки. */
export const PHOTO_OFF_KEY = "__off";

/** Снимки лицевой стороны и оборота: видные на них (coverPhotos), а без этих данных — все выбранные для обложки и оборота. */
export function coverPhotosOf(book: CoverRefs): CoverPhotos {
  if (book.coverPhotos) return book.coverPhotos;
  const ids = (list: (string | null | undefined)[]) => list.filter((id): id is string => !!id);
  return { front: ids([book.coverPhotoId, ...(book.coverPhotoExtra ?? [])]), back: ids([book.backPhotoId, ...(book.backPhotoExtra ?? [])]) };
}

/** Снимки обложки и оборота одним набором (у книги без них — пусто). */
export function coverAndBackPhotoIds(book: CoverRefs): Set<string> {
  const { front, back } = coverPhotosOf(book);
  return new Set([...front, ...back]);
}

/** Глава своей книги (book_chapters) для сборки: порядок — порядок списка. У книг с банком список пуст. */
export type ChapterLike = Pick<BookChapter, "key" | "title" | "epigraph">;

/** Ключ собственного вопроса и раздела своей книги — текст автора: род в нём не подставляется. */
export const CUSTOM_KEY = "custom";

type GenderOf = Pick<Book, "authorGender" | "recipientGender">;

/**
 * Тексты вопроса для показа и печати: вопрос, подсказка, заголовок в книге. Шаблоны рода раскрываются только в текстах
 * банка: свой вопрос и раздел своей книги (questionKey = custom) — текст автора, «[Аня|Анна]» в нём остаётся как есть.
 * Заголовок — переписанный автором (displayText), иначе заголовок вопроса.
 */
export function questionTexts(q: Pick<BookQuestion, "questionKey" | "prompt" | "hint" | "title" | "displayText">, book: GenderOf) {
  const g = q.questionKey === CUSTOM_KEY ? (s: string) => s : (s: string) => applyGender(s, book.authorGender, book.recipientGender);
  return { prompt: g(q.prompt), hint: q.hint ? g(q.hint) : null, title: g(q.title), heading: q.displayText ?? g(q.title) };
}

export function questionHeading(q: Pick<BookQuestion, "title" | "displayText" | "questionKey">, book: GenderOf) {
  return q.displayText ?? (q.questionKey === CUSTOM_KEY ? q.title : applyGender(q.title, book.authorGender, book.recipientGender));
}

export { printableText };

export function toPhotoItem(p: Pick<Photo, "id" | "caption" | "layout" | "width" | "height" | "storageKey" | "thumbKey" | "questionId" | "inline"> & { crop?: PhotoCrop | null; chapter?: string | null; opener?: boolean }): PhotoItem {
  return {
    id: p.id,
    caption: printableText(p.caption),
    layout: p.layout,
    width: p.width,
    height: p.height,
    storageKey: p.storageKey,
    thumbKey: p.thumbKey,
    questionId: p.questionId,
    inline: p.inline,
    ...(p.crop ? { crop: p.crop } : {}),
    ...(p.chapter && !p.questionId ? { chapter: p.chapter } : {}),
    ...(p.opener && p.chapter && !p.questionId ? { opener: true as const } : {}),
  };
}

export interface LetterLike {
  id: string;
  authorName: string;
  relation: string;
  text: string;
}

export const LETTERS_CHAPTER = "__letters";

/**
 * Ключ главы, у которой могут быть фото главы (снимок начала и страницы фото после неё): не альбом и не «не печатается».
 * Письма близких — тоже глава: с 25.11.2026 (Обращение №21) у неё свои фото, как у остальных (раньше их не было).
 */
export const isChapterPhotoKey = (key: string | null | undefined): key is string => !!key && key !== GALLERY_KEY && key !== PHOTO_OFF_KEY;

/** У кого бывает фото на начальной полосе (photos.opener): у настоящей главы и у альбома в конце. */
export const isOpenerPhotoKey = (key: string | null | undefined): key is string => key === GALLERY_KEY || isChapterPhotoKey(key);

/**
 * Тексты книги, которых нет в ответах: названия и эпиграфы глав (своей книги — из book_chapters, остальных — из темы),
 * «Разное» для главы вне темы, глава писем, название книги и раздела фото по умолчанию. На сервере их даёт bookTexts
 * (book-content.ts: главы книги, тема и словарь языка книги), редактору в браузере — его собственные данные:
 * словари и каталог тем туда не грузятся.
 */
export interface BookTexts {
  /** own — глава автора (book_chapters): название не склоняется, печатается через printableText, пустое — untitledChapter. */
  chapter(key: string): { title: string; epigraph?: string; own?: boolean } | undefined;
  /** Порядок глав своей книги (ключи по позициям); главы вне списка — в конце. Без него — по первому вопросу главы. */
  chapterOrder?: readonly string[];
  misc: string;
  /** Название главы автора, оставленной без названия. */
  untitledChapter: string;
  letters: { title: string; epigraph?: string };
  defaultTitle: string;
  galleryTitle: string;
}

/** Содержимое книги для вёрстки — то, что печатается: главы с ответами и фото, галерея, письма. */
export function assembleBookContent(
  book: BookLike,
  questions: QuestionLike[],
  photos: PhotoItem[],
  texts: BookTexts,
  year = new Date().getFullYear(),
  letters: LetterLike[] = [],
): BookContent {
  const sorted = [...questions].sort((a, b) => a.position - b.position);
  const chapterOrder: string[] = [];
  const byChapter = new Map<string, ContentItem[]>();
  // Правила раскладки фото: 1 (и книга без версии) — прежние, 2 — у каждого фото одно место (LAYOUT_REV_2).
  const rev2 = book.layoutRev === LAYOUT_REV_2;
  const everyNewPage = !!bookInterior(book).questionPage;
  // Фото, вставленные в конкретные ответы. Прежние правила прячут снимок обложки и в ответе, правила 2 — печатают.
  const inline = new Map<string, PhotoItem[]>();
  for (const p of photos) {
    if (!p.questionId || (!rev2 && p.id === book.coverPhotoId)) continue;
    inline.set(p.questionId, [...(inline.get(p.questionId) ?? []), p]);
  }
  for (const q of sorted) {
    const qPhotos = inline.get(q.id) ?? [];
    const media = normalizeMedia(q.media).map((m) => ({ ...m, title: printableText(m.title) }));
    if (!q.answer.trim() && !qPhotos.length && !media.length) continue;
    if (!byChapter.has(q.chapter)) {
      byChapter.set(q.chapter, []);
      chapterOrder.push(q.chapter);
    }
    byChapter.get(q.chapter)!.push(
      ...splitAtPagePhotos({
        id: q.id,
        heading: q.hideHeading ? null : printableText(questionHeading(q, book)),
        answer: printableText(q.answer.trim()),
        photos: qPhotos,
        ...(media.length ? { media } : {}),
        ...(q.pageBreak || everyNewPage ? { pageBreak: true as const } : {}),
        ...(book.keepLines ? { keepLines: true as const } : {}),
      }),
    );
  }

  // Своя книга — главы в порядке оглавления автора (пустые не печатаются), главы вне него — в конце.
  const order = texts.chapterOrder;
  const keys = order ? [...order.filter((k) => byChapter.has(k)), ...chapterOrder.filter((k) => !order.includes(k))] : chapterOrder;
  const chapters: ContentChapter[] = keys.map((key, i) => {
    const def = texts.chapter(key);
    // Название главы автора — его текст: без подстановки рода, без эмодзи, пустое — «Без названия».
    const title = def?.own ? printableText(def.title.trim()) || texts.untitledChapter : applyGender(def?.title ?? texts.misc, book.authorGender, book.recipientGender);
    const epigraph = def?.own ? printableText(def.epigraph?.trim() ?? "") || undefined : def?.epigraph;
    return { key, number: i + 1, title, epigraph, items: byChapter.get(key)!, photos: [] };
  });
  // Главы по-своему: переименованные и убранные автором (их истории — в предыдущей главе) — до раздачи фото по главам.
  foldChapters(chapters, book.tocLines ?? {});

  // Фото обложки не дублируем внутри книги. Фото на всю страницу из истории — тоже в ней: splitAtPagePhotos вынес его
  // из photos в photoBefore следующей части, и без него снимок печатался второй раз — на фотостранице главы.
  const placedInAnswers = new Set(chapters.flatMap((c) => c.items.flatMap((it) => [...(it.photos ?? []), ...(it.photoBefore ? [it.photoBefore] : [])].map((p) => p.id))));
  // Фото, которым автор выбрал главу, — в ней (глава убрана — в той, куда влиты её истории), даже снимок обложки.
  const hostOf = new Map<string, ContentChapter>();
  for (const ch of chapters) for (const key of [ch.key, ...(ch.folded ?? []).map((f) => f.key)]) hostOf.set(key, ch);
  // Письма близких — последняя глава, она добавляется ниже; её фото (снимок начала и страницы после писем) выбраны
  // автором и в раздачу по правилу книги не идут. Писем в книге нет — фото раздаются, как фото без места.
  const letterItems = letters.filter((l) => l.text.trim());
  const letterPhotos = letterItems.length ? photos.filter((p) => p.chapter === LETTERS_CHAPTER && !placedInAnswers.has(p.id)) : [];
  const chosen = photos.filter((p) => p.chapter && hostOf.has(p.chapter) && !placedInAnswers.has(p.id));
  for (const p of chosen) hostOf.get(p.chapter!)!.photos.push(p);
  // Альбом в конце и «не печатается» — места, выбранные автором, при любых правилах: альбом печатается и при «не печатать»,
  // раньше фото, разложенных по правилу книги. До правил 2 таких фото нет — прежние книги собираются как раньше.
  const pinnedToGallery = photos.filter((p) => p.chapter === GALLERY_KEY && !placedInAnswers.has(p.id));
  // Снимки обложки сами внутрь не идут: по прежним правилам — только основное фото обложки (даже у шаблона без фото),
  // по правилам 2 — все снимки, которые обложка и оборот печатают (coverPhotos; выбранные, но не видные — внутри).
  const onCover = rev2 ? coverAndBackPhotoIds(book) : new Set([book.coverPhotoId]);
  const innerPhotos = photos.filter((p) => !onCover.has(p.id) && !placedInAnswers.has(p.id) && !chosen.includes(p) && !letterPhotos.includes(p) && p.chapter !== GALLERY_KEY && p.chapter !== PHOTO_OFF_KEY);
  let galleryPhotos: PhotoItem[] = [];
  // «Не печатать» (none): фото вне историй в книгу не идут — ни по главам, ни в конце (у обложки свои снимки).
  if (book.photoPlacement === "none") galleryPhotos = [];
  else if (book.photoPlacement === "end" || chapters.length === 0) {
    galleryPhotos = innerPhotos;
  } else {
    innerPhotos.forEach((p, i) => {
      const idx = Math.min(chapters.length - 1, Math.floor((i * chapters.length) / innerPhotos.length));
      chapters[idx].photos.push(p);
    });
  }
  if (pinnedToGallery.length) galleryPhotos = [...pinnedToGallery, ...galleryPhotos];

  // Оформление, где глава открывается фото. Прежние правила: снимок, отмеченный автором, иначе первое фото главы.
  // Правила 2: только отмеченный автором — своей главы или влитой в неё (своей — раньше, дальше — первый по порядку);
  // без него глава открывается полосой с названием.
  // Стиль из каталога с настройками дизайнера книги (interiors/style.ts).
  const interior = bookInterior(book);
  // Без начальных полос снимку главы встать негде: отмеченные фото остаются в главе (страницы фото после неё).
  const chapterStart = book.chapterStart === "inline" || book.chapterStart === "none" ? book.chapterStart : undefined;
  // Оформление без фото главы: глава открывается снимком, только если автор так решил у этой главы (tocLines openerPhoto)
  // и отметил снимок — правила те же, что у правил 2; рамка — по умолчанию (photo-pages, OPENER_PHOTO_FALLBACK).
  const chosenOpener = (key: string) => !!book.tocLines?.[tocKey.chapter(key)]?.openerPhoto;
  if (!interior.opener.photo && !chapterStart)
    for (const ch of chapters) {
      if (!chosenOpener(ch.key)) continue;
      const keys = [ch.key, ...(ch.folded ?? []).map((f) => f.key)];
      const marked = ch.photos.filter((p) => p.opener && keys.includes(p.chapter!));
      const pick = marked.find((p) => p.chapter === ch.key) ?? marked[0];
      if (pick) ch.openerPhoto = ch.photos.splice(ch.photos.indexOf(pick), 1)[0];
    }
  if (interior.opener.photo && !chapterStart)
    for (const ch of chapters) {
      if (!rev2) {
        const marked = ch.photos.findIndex((p) => p.opener && p.chapter === ch.key);
        ch.openerPhoto = marked >= 0 ? ch.photos.splice(marked, 1)[0] : ch.photos.shift();
        continue;
      }
      const keys = [ch.key, ...(ch.folded ?? []).map((f) => f.key)];
      const marked = ch.photos.filter((p) => p.opener && keys.includes(p.chapter!));
      const pick = marked.find((p) => p.chapter === ch.key) ?? marked[0];
      if (pick) ch.openerPhoto = ch.photos.splice(ch.photos.indexOf(pick), 1)[0];
    }
  // Альбом открывается фото, выбранным автором (только правила 2), — если в альбоме остаются и другие фото: иначе
  // альбома нет, и снимок печатается в нём самом, как раньше.
  let galleryOpenerPhoto: PhotoItem | undefined;
  if (interior.opener.photo && rev2) {
    const pick = galleryPhotos.find((p) => p.opener && p.chapter === GALLERY_KEY);
    if (pick && galleryPhotos.length > 1) {
      galleryOpenerPhoto = pick;
      galleryPhotos = galleryPhotos.filter((p) => p !== pick);
    }
  }

  // Письма близких — последняя глава, после распределения фото. Её фото — выбранные автором (letterPhotos): снимок начала —
  // отмеченный, если глава открывается фото (как у остальных глав по правилам 2), остальные — страницы фото после писем.
  if (letterItems.length) {
    const opener = !chapterStart && ((interior.opener.photo && rev2) || (!interior.opener.photo && chosenOpener(LETTERS_CHAPTER))) ? letterPhotos.find((p) => p.opener) : undefined;
    chapters.push({
      key: LETTERS_CHAPTER,
      number: chapters.length + 1,
      title: texts.letters.title,
      epigraph: texts.letters.epigraph,
      items: letterItems.map((l) => ({ id: l.id, heading: printableText(l.relation.trim() ? `${l.authorName.trim()}, ${l.relation.trim()}` : l.authorName.trim()), answer: printableText(l.text.trim()), ...(book.keepLines ? { keepLines: true as const } : {}) })),
      photos: letterPhotos.filter((p) => p !== opener),
      ...(opener ? { openerPhoto: opener } : {}),
    });
    foldChapters(chapters, book.tocLines ?? {}, LETTERS_CHAPTER);
  }

  const kind = bookKind(book.theme);
  return {
    language: book.language,
    kind,
    format: getFormat(book.format),
    interior,
    title: printableText(book.title.trim()) || texts.defaultTitle,
    subtitle: printableText(book.subtitle.trim()),
    authorName: book.authorName.trim(),
    recipientName: book.recipientName.trim(),
    recordedBy: kind === "autobiography" ? printableText(book.recordedBy.trim()) : "",
    dedication: printableText(book.dedication.trim()),
    showToc: book.showToc,
    ...tocSettings(book),
    chapters,
    galleryPhotos,
    galleryTitle: texts.galleryTitle,
    ...(galleryOpenerPhoto ? { galleryOpenerPhoto } : {}),
    year,
    ...(book.paginationRev === PAGINATION_REV_2 ? { openersLeft: true as const } : {}),
    ...(book.paginationRev === PAGINATION_REV_RIGHT ? { openersRight: true as const } : {}),
    ...(book.endText != null ? { endText: printableText(book.endText.trim()) } : {}),
    ...(chapterStart ? { chapterStart } : {}),
    ...(book.titlePage === false ? { titlePage: false as const } : {}),
  };
}

/**
 * Главы по-своему (настройки строк глав, toc.ts): своё название — во всей книге (начальная полоса, колонтитул,
 * оглавление); скрытая глава убирается, а её истории идут дальше в предыдущей. Первую главу убрать некуда — у неё
 * скрытие действует только на оглавление. only — применить только к этой главе (письма добавляются позже остальных).
 * Номера глав — заново по порядку.
 */
function foldChapters(chapters: ContentChapter[], lines: Readonly<Record<string, { title?: string; hidden?: boolean; epigraph?: string }>>, only?: string) {
  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    if (only && ch.key !== only) continue;
    const s = lines[`c:${ch.key}`];
    const title = s?.title ? printableText(s.title.trim()) : "";
    if (title && title !== ch.title) {
      ch.defaultTitle = ch.title;
      ch.title = title;
    }
    // Свой эпиграф — на начальной полосе главы вместо эпиграфа темы.
    const epigraph = s?.epigraph ? printableText(s.epigraph.trim()) : "";
    if (epigraph && epigraph !== ch.epigraph) {
      ch.defaultEpigraph = ch.epigraph ?? "";
      ch.epigraph = epigraph;
    }
    if (!s?.hidden || i === 0) continue;
    const prev = chapters[i - 1];
    prev.folded = [...(prev.folded ?? []), { key: ch.key, title: ch.defaultTitle ?? ch.title, at: prev.items.length }, ...(ch.folded ?? []).map((f) => ({ ...f, at: f.at + prev.items.length }))];
    prev.items = [...prev.items, ...ch.items];
    prev.photos = [...prev.photos, ...(ch.openerPhoto ? [ch.openerPhoto] : []), ...ch.photos];
    chapters.splice(i, 1);
    i -= 1;
  }
  chapters.forEach((ch, i) => (ch.number = i + 1));
}

/** Настройки оглавления для содержимого: только не по умолчанию; свои названия — без эмодзи, как весь текст книги. */
function tocSettings(book: Pick<BookLike, "tocMode" | "tocLines">): Pick<BookContent, "tocMode" | "tocLines"> {
  const mode = book.tocMode ?? "chapters";
  // «Без фото главы» (noOpenerPhoto) и «фото главы в оформлении без него» (openerPhoto) — не настройки оглавления: строка
  // только с ними не делает оглавление «своим». openerPhoto в содержимое идёт снимком начала главы (chapters[].openerPhoto).
  const raw = Object.fromEntries(Object.entries(book.tocLines ?? {}).filter(([, s]) => Object.keys(s).some((k) => k !== "noOpenerPhoto" && k !== "openerPhoto") || !Object.keys(s).length));
  if (!isCustomToc(mode, raw)) return {};
  const lines: TocLines = {};
  for (const [key, s] of Object.entries(raw)) {
    const title = s.title ? printableText(s.title.trim()) : "";
    const epigraph = s.epigraph ? printableText(s.epigraph.trim()) : "";
    if (title || s.hidden || epigraph) lines[key] = { ...(title ? { title } : {}), ...(s.hidden ? { hidden: true } : {}), ...(epigraph ? { epigraph } : {}) };
  }
  return { tocMode: mode, tocLines: lines };
}

/** Пустая часть истории: ни заголовка, ни текста, ни фото, ни QR — например, между двумя фото на всю страницу. */
export const isEmptyItem = (it: ContentItem) => !it.heading && !it.answer && !it.photos?.length && !it.media?.length;

/**
 * Фото «на всю страницу» в истории (inline.page): история делится в месте фото. Часть до фото — как была (заголовок,
 * абзацы, фото и QR до этого места), следующая — продолжение без заголовка (continued) с этим фото перед собой
 * (photoBefore, под обрез). Фото перед текстом — страница с ним идёт перед историей (у первой части photoBefore).
 * Места остальных фото и QR (anchor — номер абзаца) пересчитываются от начала своей части.
 */
function splitAtPagePhotos(item: ContentItem): ContentItem[] {
  const pagePhotos = (item.photos ?? []).filter((p) => p.inline?.page);
  if (!pagePhotos.length) return [item];
  const { paragraphs, breaks } = splitParagraphsDetailed(item.answer);
  const n = paragraphs.length;
  // После какого абзаца стоит фото или QR: -1 — перед текстом, n − 1 — в конце (как в layoutInline).
  const after = (anchor: number | null | undefined) => (anchor === null || anchor === undefined || anchor >= n - 1 ? n - 1 : Math.max(-1, anchor));
  const cuts = [...pagePhotos].sort((a, b) => after(a.inline?.anchor) - after(b.inline?.anchor));
  const photos = (item.photos ?? []).filter((p) => !p.inline?.page);
  const media = item.media ?? [];
  const parts: ContentItem[] = [];
  let from = 0;
  for (let i = 0; i <= cuts.length; i++) {
    const end = i < cuts.length ? after(cuts[i].inline?.anchor) + 1 : n;
    // Фото и QR этой части — после её абзацев (у первой — и перед текстом). Стоящие там же, где фото на всю
    // страницу, — до него, в этой части. Место — от начала части.
    const mine = (a: number) => a >= (i === 0 ? -1 : from) && a <= end - 1;
    const shift = (a: number) => (a < from ? -1 : a - from);
    const partPhotos = photos.filter((p) => mine(after(p.inline?.anchor))).map((p) => ({ ...p, inline: p.inline ? { ...p.inline, anchor: shift(after(p.inline.anchor)) } : p.inline }));
    const partMedia = media.filter((m) => mine(after(m.anchor))).map((m) => ({ ...m, anchor: shift(after(m.anchor)) }));
    const part: ContentItem = {
      id: i === 0 ? item.id : `${item.id}-p${i}`,
      heading: i === 0 ? item.heading : null,
      answer: joinParagraphs(paragraphs, breaks, from, end),
      photos: partPhotos,
      ...(partMedia.length ? { media: partMedia } : {}),
      ...(i === 0 && item.pageBreak ? { pageBreak: true as const } : {}),
      ...(item.keepLines ? { keepLines: true as const } : {}),
      ...(i > 0 ? { photoBefore: { ...cuts[i - 1], layout: "bleed" as const }, continued: true as const } : {}),
    };
    parts.push(part);
    from = end;
  }
  // Пустая первая часть (фото перед текстом): заголовок, id и «с новой страницы» — у следующей, страница фото — перед ней.
  if (parts.length > 1 && isEmptyItem({ ...parts[0], heading: null })) {
    const [head, next] = parts;
    const merged: ContentItem = { ...next, id: head.id, heading: head.heading, ...(head.pageBreak ? { pageBreak: true as const } : {}) };
    delete merged.continued;
    parts.splice(0, 2, merged);
  }
  // Пустая последняя часть без фото перед собой не нужна.
  return parts.filter((p, i) => i === 0 || !isEmptyItem(p) || p.photoBefore);
}

/**
 * Глава по кускам сплошного текста: между ними — фото на всю страницу из историй (photoBefore следующей части).
 * Кусок без единой непустой истории — только страница с фото (например, фото перед текстом первой истории главы).
 */
export function chapterRuns(items: readonly ContentItem[]): { items: ContentItem[]; photo?: PhotoItem }[] {
  const runs: { items: ContentItem[]; photo?: PhotoItem }[] = [];
  let current: ContentItem[] = [];
  for (const it of items) {
    if (it.photoBefore) {
      runs.push({ items: current, photo: it.photoBefore });
      current = [];
    }
    if (!isEmptyItem(it)) current.push(it);
  }
  runs.push({ items: current });
  return runs.filter((r) => r.items.length || r.photo);
}

/** Сколько фото «сеткой» помещается на страницу. */
export const GRID_PER_PAGE = 4;

/** Группирует фото в страницы: «половинки» объединяются по две, «сетка» — до четырёх. */
export function photoPages<T extends Pick<PhotoItem, "layout">>(photos: T[]): T[][] {
  const pages: T[][] = [];
  let pendingHalf: T | null = null;
  let grid: T[] = [];
  for (const p of photos) {
    if (p.layout === "grid") {
      grid.push(p);
      if (grid.length === GRID_PER_PAGE) {
        pages.push(grid);
        grid = [];
      }
    } else if (p.layout === "half") {
      if (pendingHalf) {
        pages.push([pendingHalf, p]);
        pendingHalf = null;
      } else pendingHalf = p;
    } else pages.push([p]);
  }
  if (pendingHalf) pages.push([pendingHalf]);
  if (grid.length) pages.push(grid);
  return pages;
}

export function countWords(text: string) {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Эффективное разрешение фото при печати: contain — вписать, cover — заполнить. */
export function effectiveDpi(px: { width: number; height: number }, areaMm: { w: number; h: number }, fit: "contain" | "cover") {
  const rx = px.width / areaMm.w;
  const ry = px.height / areaMm.h;
  return Math.round((fit === "contain" ? Math.max(rx, ry) : Math.min(rx, ry)) * 25.4);
}

/** Размер области под фото на странице для заданного макета, мм. */
export function photoAreaMm(format: BookFormat, layout: PhotoItem["layout"] | "inline") {
  const area = textArea(format);
  if (layout === "bleed") return { w: format.widthMm, h: format.heightMm };
  if (layout === "half") return { w: area.w, h: area.h / 2 - 12 };
  if (layout === "grid") return { w: area.w / 2 - 3, h: area.h / 2 - 8 };
  if (layout === "inline") return { w: area.w, h: area.h * MAX_INLINE_HEIGHT_SHARE };
  return { w: area.w, h: area.h - 14 };
}
