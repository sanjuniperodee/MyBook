import { AggregateRoot } from "@/shared/domain";
import type { Locale } from "@/i18n/config";
import { isKnownCover } from "@/lib/book/covers";
import { hasEditionCover, mayEditEdition, mayTransitionEdition, type DesignEdition } from "@/lib/book/covers/openletter-rollout";
import { isEditionInterior } from "@/lib/book/design-edition-ids";
import { formats } from "@/lib/book/formats";
import { DEFAULT_INTERIOR, isInteriorId, parseInteriorStyle } from "@/lib/book/interiors";
import { coverDesignPhotoIds, dropCoverPhoto, parseCoverBack, parseCoverDesign } from "@/lib/book/cover-design";
import { DEFAULT_BACK_LAYOUT, isBackLayout } from "@/lib/book/cover-back";
import { frameKey, parseFrames, type FrameMap } from "@/lib/book/photo-frame";
import { NAMES_ON_COVER_MAX } from "@/lib/book/cover-names";
import { isTocMode, parseTocLines, type TocLines, type TocMode } from "@/lib/book/toc";
import { PAGINATION_REV_2, paginationRevOf, type ChapterSide } from "@/lib/book/layout";
import { getOccasion } from "@/lib/occasions";
import { INVITE_TEXT_MAX } from "@/lib/content/letter-invite";
import { END_TEXT_MAX } from "@/lib/book/end-page";
import { isChapterStart, type ChapterStart } from "@/lib/book/chapter-head";
import { bookKind, CHAPTER_TITLE_MAX, RECORDED_BY_MAX, type BookKind, type RecipientPolicy } from "@/lib/content/kinds";
import { AuthoringError } from "./errors";
import { AuthoringEvents, type BookRef } from "./events";
import { CUSTOM_QUESTION } from "./Question";
import { NEW_BOOK_KEEP_LINES, NEW_BOOK_LAYOUT_REV, NEW_BOOK_PAGINATION_REV } from "./layout-rev";

export type Gender = "m" | "f";

/** Сколько дополнительных мест под фото бывает у обложки или оборота (коллаж из пяти — с запасом). */
export const MAX_EXTRA_PHOTOS = 5;

export interface BookProps {
  userId: string;
  theme: string;
  status: "draft" | "ordered";
  title: string;
  subtitle: string;
  authorName: string;
  authorGender: Gender;
  /** Автобиография: кто записал со слов рассказчика (печатается на обороте титула); у остальных — пусто. */
  recordedBy: string;
  recipientName: string;
  recipientGender: Gender;
  hideRecipientOnCover: boolean;
  /** Своя строка имён на обложке; пусто — «Автор & Получатель». */
  namesOnCover: string;
  coverTemplate: string;
  /** Декоративные линии шаблона обложки; false — без них (src/lib/book/covers/lines.ts). */
  coverLines: boolean;
  coverPhotoId: string | null;
  /** Остальные снимки обложек на несколько фото, по порядку мест (первое — coverPhotoId). */
  coverPhotoExtra: string[];
  backText: string;
  /** Вариант задней стороны: цитата, письмо, фото или лаконично (src/lib/book/cover-back.ts). */
  backLayout: string;
  backPhotoId: string | null;
  /** Остальные снимки оборота «Полароиды» (первый — backPhotoId). */
  backPhotoExtra: string[];
  /** Кадры фото на обложке по местам: масштаб и положение (src/lib/book/photo-frame.ts). */
  photoFrames: FrameMap;
  dedication: string;
  interior: string;
  /** Настройки дизайнера страниц поверх стиля (src/lib/book/interiors/style.ts); {} — стиль как есть. */
  interiorStyle: Record<string, unknown>;
  /** Обложка из слоёв поверх шаблона (src/lib/book/cover-design); null — обложка шаблона. */
  coverDesign: Record<string, unknown> | null;
  /** Оборот: свой фон и слои из конструктора (src/lib/book/cover-design, CoverBack); null — как спереди. */
  coverBack: Record<string, unknown> | null;
  format: string;
  photoPlacement: "chapters" | "end" | "none";
  showToc: boolean;
  /** Оглавление: режим и настройки строк (src/lib/book/toc.ts). */
  tocMode: TocMode;
  tocLines: TocLines;
  /**
   * Правила раскладки фото (domain/layout-rev.ts): 1 — прежние, 2 — у каждого фото одно место. Меняет только перевод
   * книги (application/layout-rev2.ts) прямым SQL: снимок книги (BookRepository.save) её не пишет.
   */
  layoutRev: number;
  /**
   * Полосы глав (lib/book/layout.ts PAGINATION_REV_2): 2 — начальная полоса главы всегда слева (перед ней может встать
   * пустая полоса), 1 — где выпадет. Новые книги — 2; автор переключает в «Страницах» → «Элементы» (setOpenersLeft).
   */
  paginationRev: number;
  /** Строки ответов как набрал автор (lib/book/answer-blocks.ts): новые книги — true, начатые до выпуска — false. */
  keepLines: boolean;
  inviteToken: string | null;
  /** Свой текст приглашения на странице письма близких; пусто — по умолчанию (с «её получит …» у подарка). */
  inviteText: string;
  /** Фраза последней страницы: null — «Продолжение следует…», пусто — без фразы, иначе своя (lib/book/end-page.ts). */
  endText: string | null;
  /** Как начинается глава: своя полоса, название над текстом или чистый лист (lib/book/chapter-head.ts). */
  chapterStart: ChapterStart;
  /** Печатать титульный лист (с оборотом); false — книга начинается с посвящения или оглавления (BookContent.titlePage). */
  titlePage: boolean;
  language: Locale;
  occasion: string | null;
  occasionDate: string | null;
  /** Тариф книги (тарифы v2): лимиты и функции — shared/domain/entitlements.ts; null — без тарифа (до тарифов v2). */
  plan: string | null;
  createdAt: Date;
}

/** Кто смотрит книгу: владелец или сотрудник CRM. */
export interface BookViewer {
  userId: string;
  /** Сотрудник, которому открыты книги клиентов (право clients.view, пройдены IP-allowlist и 2FA). */
  isStaff: boolean;
  /** …и который может их менять (ещё и clients.edit). */
  staffEdits: boolean;
}

/** Книгу видят её владелец и сотрудник. Одно правило для агрегата (Book.isVisibleTo) и read-моделей. */
export const isBookVisibleTo = (ownerId: string, viewer: BookViewer) => viewer.isStaff || viewer.userId === ownerId;

/** Менять книгу могут владелец и сотрудник с правом на правку. */
export const isBookEditableBy = (ownerId: string, viewer: BookViewer) => (viewer.isStaff && viewer.staffEdits) || viewer.userId === ownerId;

/** Настройки книги, которые клиент меняет в редакторе. */
export type BookSettings = Partial<
  Pick<BookProps, "title" | "subtitle" | "authorName" | "authorGender" | "recordedBy" | "recipientName" | "recipientGender" | "hideRecipientOnCover" | "namesOnCover" | "coverTemplate" | "coverLines" | "backText" | "backLayout" | "dedication" | "interior" | "format" | "photoPlacement" | "showToc" | "tocMode" | "occasion" | "occasionDate" | "inviteText" | "endText" | "chapterStart" | "titlePage">
>;

/** Вопрос из банка темы, который копируется в книгу при создании. */
export interface QuestionTemplate {
  chapter: string;
  key: string;
  prompt: string;
  title: string;
  hint: string | null;
}

/** Глава своей книги (тема blank), которая создаётся вместе с книгой. */
export interface ChapterSeed {
  key: string;
  title: string;
  epigraph: string;
}

/** Тема книги на конкретном языке (из банка вопросов). */
export interface ThemeOnLanguage {
  id: string;
  /** Вид книги: подарок, автобиография или своя книга (lib/content/kinds). */
  kind: BookKind;
  /** Получатель: обязателен (подарок), по желанию (своя книга) или его нет (автобиография). */
  recipient: RecipientPolicy;
  recipientGender?: Gender;
  titleSuggestions: string[];
  /** Название первой главы своей книги, если автор не ввёл своё; у тем с банком — пусто. */
  firstChapterTitle: string;
  defaultCover: string;
  /** Оформление страниц новой книги; неизвестное — классика. */
  defaultInterior: string;
  questions: QuestionTemplate[];
  /** Названия глав банка по ключу — при переводе книги в свою книгу главы получают эти названия. */
  chapterTitles?: Record<string, string>;
}

/** Данные мастера новой книги. */
export interface StartInput {
  userId: string;
  language: Locale;
  authorName: string;
  authorGender: Gender;
  recipientName: string;
  recipientGender: Gender;
  title?: string;
  occasion?: string | null;
  occasionDate?: string | null;
  /** Автобиография: кто записывает со слов рассказчика. */
  recordedBy?: string;
  /** Своя книга: название первой главы (пусто — по умолчанию темы, «Начало»). */
  firstChapterTitle?: string;
  /** Посвящение из мастера (у автобиографии — «кому посвящаете»; получателя у неё нет). */
  dedication?: string;
  /** Тариф из права на книгу (тарифы v2); нет — книга без тарифа. */
  plan?: string | null;
}

const clip = (s: string, max: number) => s.trim().slice(0, max);
/** Посвящение — те же 600 знаков, что у настроек книги. */
const DEDICATION_MAX = 600;

/**
 * Книга — корень агрегата контекста Authoring. Пока книга не заказана, её можно править;
 * после заказа она заблокирована (кроме случаев, когда сотрудник временно откроет её для правок).
 */
export class Book extends AggregateRoot<BookProps> {
  static restore(id: string, props: BookProps) {
    return new Book(id, props);
  }

  /**
   * Новая книга по теме: вопросы копируются из банка, чтобы банк можно было менять, не ломая начатые книги.
   * Получатель — по виду книги: у автобиографии его нет (посвящение пишут в dedication), у своей книги — по желанию,
   * род получателя у обеих не используется. Своя книга (blank) создаётся с первой главой и одним пустым разделом —
   * редактор открывается сразу на нём; ключ главы даёт newKey (uuid).
   */
  static start(id: string, input: StartInput, theme: ThemeOnLanguage, now: Date, newKey?: () => string) {
    // Theme defaults are not an edition-selection flow; do not create a gated ID through a legacy client.
    assertThemeEditionDefaults(theme);
    const occasion = input.occasion && getOccasion(input.occasion) ? input.occasion : null;
    const book = new Book(id, {
      userId: input.userId,
      theme: theme.id,
      status: "draft",
      title: input.title?.trim() || theme.titleSuggestions[0] || "",
      subtitle: "",
      authorName: input.authorName.trim(),
      authorGender: input.authorGender,
      recordedBy: theme.kind === "autobiography" ? clip(input.recordedBy ?? "", RECORDED_BY_MAX) : "",
      recipientName: theme.recipient === "none" ? "" : input.recipientName.trim(),
      recipientGender: theme.recipientGender ?? (theme.recipient === "required" ? input.recipientGender : "m"),
      hideRecipientOnCover: false,
      namesOnCover: "",
      coverTemplate: theme.defaultCover,
      coverLines: true,
      coverPhotoId: null,
      coverPhotoExtra: [],
      backText: "",
      backLayout: DEFAULT_BACK_LAYOUT,
      backPhotoId: null,
      backPhotoExtra: [],
      photoFrames: {},
      dedication: clip(input.dedication ?? "", DEDICATION_MAX),
      interior: isInteriorId(theme.defaultInterior) ? theme.defaultInterior : DEFAULT_INTERIOR,
      interiorStyle: {},
      coverDesign: null,
      coverBack: null,
      format: "a5",
      photoPlacement: "chapters",
      showToc: true,
      tocMode: "chapters",
      tocLines: {},
      layoutRev: NEW_BOOK_LAYOUT_REV,
      paginationRev: NEW_BOOK_PAGINATION_REV,
      keepLines: NEW_BOOK_KEEP_LINES,
      inviteToken: null,
      inviteText: "",
      endText: null,
      chapterStart: "page",
      titlePage: true,
      language: input.language,
      occasion,
      occasionDate: occasion ? input.occasionDate || null : null,
      plan: input.plan ?? null,
      createdAt: now,
    });
    book.record(AuthoringEvents.bookStarted(book.ref()));
    if (theme.kind !== "blank") return { book, questions: theme.questions, chapters: [] as ChapterSeed[] };
    if (!newKey) throw new Error("Book.start: blank book needs a chapter key generator");
    const chapter: ChapterSeed = { key: newKey(), title: clip(input.firstChapterTitle?.trim() || theme.firstChapterTitle, CHAPTER_TITLE_MAX), epigraph: "" };
    const section: QuestionTemplate = { chapter: chapter.key, key: CUSTOM_QUESTION, prompt: "", title: "", hint: null };
    return { book, questions: [section], chapters: [chapter] };
  }

  get userId() {
    return this.props.userId;
  }
  get status() {
    return this.props.status;
  }
  get title() {
    return this.props.title;
  }
  get language() {
    return this.props.language;
  }
  get theme() {
    return this.props.theme;
  }
  /** Тариф книги (тарифы v2); null — без тарифа. */
  get plan(): string | null {
    return this.props.plan ?? null;
  }
  /** Тарифы v2: книга упёрлась в лимит своего тарифа — CRM ставит задачу написать клиенту. Без тарифа — ничего. */
  planLimitReached(limit: "pages" | "photos", used: number, max: number) {
    if (!this.props.plan) return;
    this.record(AuthoringEvents.planLimitReached({ bookId: this.id, userId: this.props.userId, plan: this.props.plan, limit, used, max }));
  }
  get kind(): BookKind {
    return bookKind(this.props.theme);
  }
  get coverPhotoId() {
    return this.props.coverPhotoId;
  }
  get backPhotoId() {
    return this.props.backPhotoId;
  }
  get coverPhotoExtra() {
    return this.props.coverPhotoExtra;
  }
  get backPhotoExtra() {
    return this.props.backPhotoExtra;
  }
  get inviteToken() {
    return this.props.inviteToken;
  }
  get interior() {
    return this.props.interior;
  }
  get layoutRev() {
    return this.props.layoutRev;
  }
  get isEditable() {
    return this.props.status === "draft";
  }

  ref(): BookRef {
    const p = this.props;
    return { bookId: this.id, userId: p.userId, theme: p.theme, title: p.title, authorName: p.authorName, recipientName: p.recipientName, occasion: p.occasion, occasionDate: p.occasionDate };
  }

  /** Прогресс книги сдвинулся (удалены раздел или глава с текстом, своя книга пересекла порог по словам). */
  noteProgress() {
    this.record(AuthoringEvents.bookProgressed({ bookId: this.id, userId: this.props.userId }));
  }

  isVisibleTo(viewer: BookViewer) {
    return isBookVisibleTo(this.props.userId, viewer);
  }

  isEditableBy(viewer: BookViewer) {
    return isBookEditableBy(this.props.userId, viewer);
  }

  assertEditable() {
    if (!this.isEditable) throw new AuthoringError("bookLocked");
  }

  /** Existing unknown-client edits cannot silently replace either side of a gated design transition. */
  assertDesignEdition(
    s: Pick<BookSettings, "coverTemplate" | "interior"> & { coverDesign?: unknown; coverBack?: unknown; interiorStyle?: unknown },
    edition?: DesignEdition,
  ) {
    const currentCover = this.props.coverTemplate;
    const currentInterior = this.props.interior;
    if (!mayTransitionEdition("cover", currentCover, s.coverTemplate, edition) ||
        (hasEditionCover(currentCover) && !mayEditEdition("cover", currentCover, edition) && (s.coverDesign !== undefined || s.coverBack !== undefined))) {
      throw new AuthoringError("unknownCover");
    }
    if (!mayTransitionEdition("interior", currentInterior, s.interior, edition) ||
        (isEditionInterior(currentInterior) && !mayEditEdition("interior", currentInterior, edition) && s.interiorStyle !== undefined)) {
      throw new AuthoringError("unknownInterior");
    }
  }

  /** Настройки из редактора: каталоги обложек, оформлений, форматов и поводов проверяются здесь. */
  applySettings(s: BookSettings, edition?: DesignEdition) {
    this.assertEditable();
    this.assertDesignEdition(s, edition);
    if (s.coverTemplate !== undefined && !isKnownCover(s.coverTemplate)) throw new AuthoringError("unknownCover");
    if (s.interior !== undefined && !isInteriorId(s.interior)) throw new AuthoringError("unknownInterior");
    if (s.backLayout !== undefined && !isBackLayout(s.backLayout)) throw new AuthoringError("unknownBackLayout");
    if (s.format !== undefined && !(s.format in formats)) throw new AuthoringError("unknownFormat");
    if (s.occasion && !getOccasion(s.occasion)) throw new AuthoringError("unknownOccasion");
    if (s.tocMode !== undefined && !isTocMode(s.tocMode)) throw new AuthoringError("unknownTocMode");
    const clean = Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)) as BookSettings;
    // Поля по виду книги: «кто записал» — только у автобиографии, получателя у неё нет, его рода нет и у своей книги.
    const kind = this.kind;
    if (clean.recordedBy !== undefined) {
      if (kind === "autobiography") clean.recordedBy = clip(clean.recordedBy, RECORDED_BY_MAX);
      else delete clean.recordedBy;
    }
    if (clean.namesOnCover !== undefined) clean.namesOnCover = clip(clean.namesOnCover, NAMES_ON_COVER_MAX);
    if (clean.inviteText !== undefined) clean.inviteText = clip(clean.inviteText, INVITE_TEXT_MAX);
    if (typeof clean.endText === "string") clean.endText = clip(clean.endText, END_TEXT_MAX);
    if (clean.chapterStart !== undefined && !isChapterStart(clean.chapterStart)) delete clean.chapterStart;
    if (kind === "autobiography") delete clean.recipientName;
    if (kind !== "gift") delete clean.recipientGender;
    this.props = { ...this.props, ...clean };
  }

  /** Фото обложки (принадлежность фото книге проверяет сервис). */
  setCoverPhoto(photoId: string | null) {
    this.assertEditable();
    const before = this.slotIds("cover");
    this.props.coverPhotoId = photoId;
    this.dropChangedFrames("cover", before);
  }

  /** Фото на задней стороне (принадлежность фото книге проверяет сервис). */
  setBackPhoto(photoId: string | null) {
    this.assertEditable();
    const before = this.slotIds("back");
    this.props.backPhotoId = photoId;
    this.dropChangedFrames("back", before);
  }

  /** Остальные места под фото на обложке и обороте (принадлежность фото книге проверяет сервис). */
  setExtraPhotos(side: "cover" | "back", photoIds: string[]) {
    this.assertEditable();
    const before = this.slotIds(side);
    this.props[side === "cover" ? "coverPhotoExtra" : "backPhotoExtra"] = photoIds.slice(0, MAX_EXTRA_PHOTOS);
    this.dropChangedFrames(side, before);
  }

  /** Снимки по местам стороны обложки: первое — основное фото, дальше — остальные. */
  private slotIds(side: "cover" | "back") {
    const p = this.props;
    return side === "cover" ? [p.coverPhotoId, ...p.coverPhotoExtra] : [p.backPhotoId, ...p.backPhotoExtra];
  }

  /** На месте теперь другое фото — прежний кадр (масштаб и сдвиг) к нему не подходит. */
  private dropChangedFrames(side: "cover" | "back", before: (string | null)[]) {
    const after = this.slotIds(side);
    const frames = { ...this.props.photoFrames };
    for (let i = 0; i < Math.max(before.length, after.length); i++) if ((before[i] ?? null) !== (after[i] ?? null)) delete frames[frameKey(side, i)];
    this.props.photoFrames = frames;
  }

  /** Свои названия и скрытые строки оглавления: принимаются только ключи строк и названия в пределах длины. */
  setTocLines(raw: unknown) {
    this.assertEditable();
    this.props.tocLines = parseTocLines(raw);
  }

  /** «Глава всегда с левой страницы»: включено — полосы глав 2 (пустая полоса перед главой, если нужна), выключено — 1. */
  setOpenersLeft(on: boolean) {
    this.assertEditable();
    this.props.paginationRev = on ? PAGINATION_REV_2 : 1;
  }

  /** Сторона начальных полос глав: где выпадет (1), всегда слева (2), всегда справа (3) — books.pagination_rev. */
  setChapterSide(side: ChapterSide) {
    this.assertEditable();
    this.props.paginationRev = paginationRevOf(side);
  }

  /** Настройки дизайнера страниц: принимаются только известные поля, числа — в допустимых пределах, цвета — #RRGGBB. */
  setInteriorStyle(raw: unknown) {
    this.assertEditable();
    this.props.interiorStyle = parseInteriorStyle(raw) as Record<string, unknown>;
  }

  /**
   * Обложка из слоёв (null — вернуться к обложке шаблона). Слои проверяются и ограничиваются; фото слоёв должны
   * принадлежать книге — это проверяет сервис (coverDesignPhotos).
   */
  setCoverDesign(raw: unknown) {
    this.assertEditable();
    this.props.coverDesign = raw === null ? null : (parseCoverDesign(raw) as unknown as Record<string, unknown> | null);
  }

  /** Фото, которые стоят в слоях обложки. */
  coverDesignPhotos(raw: unknown = this.props.coverDesign): string[] {
    const design = raw ? parseCoverDesign(raw) : null;
    return design ? coverDesignPhotoIds(design) : [];
  }

  /** Оборот: свой фон и слои (null — как спереди, вариант оборота из «Шаблон и текст»). Фото слоёв проверяет сервис. */
  setCoverBack(raw: unknown) {
    this.assertEditable();
    this.props.coverBack = parseCoverBack(raw) as unknown as Record<string, unknown> | null;
  }

  /** Фото, которые стоят в слоях оборота. */
  coverBackPhotos(raw: unknown = this.props.coverBack): string[] {
    const back = parseCoverBack(raw);
    return back?.layers ? coverDesignPhotoIds({ layers: back.layers }) : [];
  }

  /** Кадры фото на обложке (масштаб и положение по местам). Принимаются только известные места и допустимые числа. */
  setPhotoFrames(raw: unknown) {
    this.assertEditable();
    this.props.photoFrames = parseFrames(raw);
  }

  /** Использует ли обложка (лицо или оборот) это фото. */
  usesPhoto(photoId: string) {
    const p = this.props;
    return p.coverPhotoId === photoId || p.backPhotoId === photoId || p.coverPhotoExtra.includes(photoId) || p.backPhotoExtra.includes(photoId) || this.coverDesignPhotos().includes(photoId) || this.coverBackPhotos().includes(photoId);
  }

  /** Удалённое фото не должно оставаться на обложке — ни спереди, ни сзади. */
  forgetPhoto(photoId: string) {
    const coverBefore = this.slotIds("cover");
    const backBefore = this.slotIds("back");
    if (this.props.coverPhotoId === photoId) this.props.coverPhotoId = null;
    if (this.props.backPhotoId === photoId) this.props.backPhotoId = null;
    this.props.coverPhotoExtra = this.props.coverPhotoExtra.filter((id) => id !== photoId);
    this.props.backPhotoExtra = this.props.backPhotoExtra.filter((id) => id !== photoId);
    this.dropChangedFrames("cover", coverBefore);
    this.dropChangedFrames("back", backBefore);
    // Слой обложки с этим фото остаётся местом под снимок — без фото (его можно заполнить другим).
    if (this.props.coverDesign && this.coverDesignPhotos().includes(photoId)) {
      const design = parseCoverDesign(this.props.coverDesign);
      if (design) this.props.coverDesign = dropCoverPhoto(design, photoId) as unknown as Record<string, unknown>;
    }
    if (this.coverBackPhotos().includes(photoId)) {
      const back = parseCoverBack(this.props.coverBack);
      if (back?.layers) this.props.coverBack = { ...back, layers: dropCoverPhoto({ layers: back.layers }, photoId).layers } as unknown as Record<string, unknown>;
    }
  }

  /**
   * Смена языка: стандартные вопросы и заголовки из банка заменяются переводом (возвращаем
   * тексты по ключам), ответы и свои вопросы не трогаем. Название меняем, только если это был
   * один из предложенных вариантов.
   */
  switchLanguage(language: Locale, from: ThemeOnLanguage, to: ThemeOnLanguage): Map<string, { prompt: string; title: string; hint: string | null }> {
    this.assertEditable();
    if (language === this.props.language) return new Map();
    const suggestion = from.titleSuggestions.indexOf(this.props.title.trim());
    if (suggestion >= 0) this.props.title = to.titleSuggestions[suggestion] ?? this.props.title;
    this.props.language = language;
    return new Map(to.questions.map((q) => [q.key, { prompt: q.prompt, title: q.title, hint: q.hint }]));
  }

  /**
   * Смена темы (сотрудник поправляет книгу, начатую не по той теме), в том числе в свою книгу и обратно. Название, обложка и оформление по умолчанию прежней темы
   * становятся умолчаниями новой, свои — остаются; получатель и «записано со слов» — по правилам новой темы
   * (обязательный получатель без имени — recipientRequired). Вопросы переставляет сервис (QuestionRepository.switchTheme).
   */
  changeTheme(from: ThemeOnLanguage, to: ThemeOnLanguage, recipient?: { name?: string; gender?: Gender }) {
    this.assertEditable();
    if (to.id === this.props.theme) return;
    const p = this.props;
    const suggestion = from.titleSuggestions.indexOf(p.title.trim());
    if (suggestion >= 0 || !p.title.trim()) p.title = to.titleSuggestions[Math.max(0, suggestion)] ?? to.titleSuggestions[0] ?? p.title;
    if (p.coverTemplate === from.defaultCover && mayTransitionEdition("cover", p.coverTemplate, to.defaultCover)) p.coverTemplate = to.defaultCover;
    if (p.interior === from.defaultInterior && isInteriorId(to.defaultInterior) && mayTransitionEdition("interior", p.interior, to.defaultInterior)) p.interior = to.defaultInterior;
    if (to.kind !== "autobiography") p.recordedBy = "";
    const name = recipient?.name?.trim();
    if (to.recipient === "none") p.recipientName = "";
    else if (name) p.recipientName = name;
    if (to.recipient === "required" && !p.recipientName.trim()) throw new AuthoringError("recipientRequired");
    p.recipientGender = to.recipientGender ?? (to.recipient === "required" ? (recipient?.gender ?? p.recipientGender) : "m");
    p.theme = to.id;
  }

  /** Приём писем от близких по публичной ссылке. */
  setLetterInvite(enabled: boolean, regenerate: boolean, newToken: () => string): string | null {
    this.assertEditable();
    this.props.inviteToken = enabled ? (regenerate || !this.props.inviteToken ? newToken() : this.props.inviteToken) : null;
    return this.props.inviteToken;
  }

  /** Письмо от близкого принимается только пока книга пишется. */
  assertAcceptsLetters() {
    if (!this.props.inviteToken) throw new AuthoringError("letterClosed");
    if (!this.isEditable) throw new AuthoringError("letterPrinted");
  }
}

/** Run before claiming an entitlement and creating any book records. */
export function assertThemeEditionDefaults(theme: Pick<ThemeOnLanguage, "defaultCover" | "defaultInterior">) {
  if (hasEditionCover(theme.defaultCover)) throw new AuthoringError("unknownCover");
  if (isEditionInterior(theme.defaultInterior)) throw new AuthoringError("unknownInterior");
}

/** Вопрос книги для смены темы: что в нём написано. */
export interface ThemeSwitchRow {
  id: string;
  key: string | null;
  chapter: string;
  position: number;
  /** Ответ, свои файлы или привязанные фото — такой вопрос при смене темы не удаляется. */
  written: boolean;
}

/**
 * Порядок вопросов после смены темы: вопросы новой темы по банку; написанный прежний с тем же ключом занимает место
 * шаблона (текст вопроса — новой темы), остальные написанные — в конец своей главы, если она есть в новой теме, иначе в
 * конец последней; написанное в своих главах книги (ownChapters) остаётся в них, в конце книги. id null — новый вопрос
 * из шаблона t; remove — пустые прежние.
 */
export function themeSwitchPlan(rows: readonly ThemeSwitchRow[], templates: readonly QuestionTemplate[], ownChapters: readonly string[] = []) {
  const kept = [...rows].filter((r) => r.written).sort((a, b) => a.position - b.position);
  const remove = rows.filter((r) => !r.written).map((r) => r.id);
  const chapters = [...new Set(templates.map((t) => t.chapter))];
  const byKey = new Map<string, ThemeSwitchRow>();
  for (const r of kept) if (r.key && r.key !== CUSTOM_QUESTION && !byKey.has(r.key)) byKey.set(r.key, r);
  const used = new Set<string>();
  const order: { id: string | null; chapter: string; t?: QuestionTemplate }[] = [];
  const take = (r: ThemeSwitchRow, chapter: string, t?: QuestionTemplate) => {
    used.add(r.id);
    order.push({ id: r.id, chapter, t });
  };
  for (const ch of chapters) {
    for (const t of templates) {
      if (t.chapter !== ch) continue;
      const r = byKey.get(t.key);
      if (r && !used.has(r.id)) take(r, ch, t);
      else order.push({ id: null, chapter: ch, t });
    }
    for (const r of kept) if (!used.has(r.id) && r.chapter === ch) take(r, ch);
  }
  const last = chapters.at(-1) ?? kept[0]?.chapter ?? "main";
  // Свои главы (book_chapters) остаются своими: после глав темы, в прежнем порядке.
  for (const r of kept) if (!used.has(r.id) && !ownChapters.includes(r.chapter)) take(r, last);
  for (const r of kept) if (!used.has(r.id)) take(r, r.chapter);
  return { order, remove, chapters, kept: kept.length };
}
