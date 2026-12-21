import { toPublic, type Locale } from "@/i18n/config";
import { podarokTr } from "./podarok-tr";
import { AD_CREATIVES } from "@/lib/content/ad-skidka";
import { LANDING_META_PIXEL_ID, normalizeCreative } from "@/shared/domain/landing";

/** Слово креатива: латиница или кириллица, цифры, пробел, «-», «_» (как имя объявления в Meta: «Мама дома»). */
const CREATIVE_KEY = /^[\p{L}\p{N}_ -]{1,40}$/u;

/*
 * ─── ЛЕНДИНГ «Книга о тех, кого любишь» (главная и /podarok): ТЕКСТЫ, КРЕАТИВЫ, ПИКСЕЛЬ, ФАЙЛЫ ──────────────────────
 * Значения по умолчанию. Правятся в CRM («Ссылки и каналы» → «Лендинг» → «Настройки»): сохранённое лежит в настройке
 * landing.podarok (JSON) поверх этих значений — сайт берёт итог с API (webLandingConfig). Файлы — в хранилище (S3) под
 * landing/<имя>, отдаёт их /api/v1/site/landing-media/<имя> с вечным кэшем: заменённый файл получает новое имя.
 * Казахский текст — после согласования с владельцем; пока его нет (null) — на /kk та же русская страница.
 */

const ru = {
  metaTitle: "Книга о тех, кого любишь",
  metaDescription: "Расскажите о близком человеке — ответьте на вопросы и добавьте фото. Мы соберём из этого настоящую книгу в твёрдой обложке. Получите скидку в WhatsApp.",
  nav: [
    { href: "#video", label: "Видео-отзывы" },
    { href: "#reviews", label: "Отзывы" },
    { href: "#live", label: "Книга вживую" },
    { href: "#how", label: "Как это работает" },
  ],
  badge: "✦ 1000+ историй уже стали книгами",
  titleStart: "Книга о тех,",
  titleMid: "кого",
  titleAccent: "любишь",
  lead: "Расскажите о близком человеке — ответьте на вопросы и добавьте фото. Мы соберём из этого настоящую книгу в твёрдой обложке, которую хочется хранить всю жизнь.",
  /** Короче — для телефона, где текст лежит поверх видео. */
  leadShort: "Ответьте на вопросы о близком человеке и добавьте фото — мы напечатаем настоящую книгу в твёрдой обложке.",
  booksCap: "Книги наших клиентов",
  ctaShort: "Получить скидку",
  ctaLong: "Получить скидку в WhatsApp",
  /** Кнопки, если задан размер скидки ({discount} — «10%»). */
  dealLongWith: "Получить скидку {discount} в WhatsApp",
  dealShortWith: "Скидка {discount}",
  ctaNote: "Откроется WhatsApp с готовым сообщением — менеджер расскажет об условиях скидки",
  reviewsLink: "Смотреть отзывы",
  heroTag: "Реакция на подарок",
  facts: [
    { title: "Настоящая книга", text: "Формат A5, твёрдый переплёт, 80–200 страниц. На русском или казахском языке." },
    { title: "Макет до печати", text: "Сначала вы видите готовую книгу и вносите правки — только потом печатаем." },
    { title: "Готово за неделю", text: "Заполнить можно за 1 день. Печать 3–5 дней, доставка 1–4 дня — в подарочной коробке." },
  ],
  marquee: ["1000+ книг создано", "Твёрдая обложка", "Ваши фото внутри", "Доставка по Казахстану", "На русском или казахском", "QR-коды с видео и песнями", "ИИ-помощник для текста", "Макет до печати"],
  video: { eyebrow: "Видео-отзывы", title: "Снимают, как", accent: "получают книгу", text: "Настоящие эмоции настоящих людей — без сценария и постановки.", label: "Видео-отзыв" },
  reviews: { eyebrow: "Отзывы", title: "Пишут нам", accent: "после подарка", text: "Более 1000 семей уже получили свои книги. Вот что они пишут нам в WhatsApp.", withSound: "Со звуком" },
  live: {
    eyebrow: "Живой обзор",
    title: "Посмотрите книгу",
    accent: "вживую",
    text: "Как выглядят обложка, страницы и фотографии — без фильтров, прямо в руках.",
    points: [
      { title: "Твёрдая обложка", text: "Книга, которую хранят годами и передают детям" },
      { title: "Ваши фото внутри", text: "Загружаете с телефона — мы аккуратно вставим в макет" },
      { title: "Макет до печати", text: "Сначала видите готовую книгу — потом печатаем" },
    ],
    cta: "Хочу такую книгу",
  },
  features: {
    eyebrow: "Больше, чем книга",
    title: "Книга, которую можно",
    accent: "услышать",
    text: "Голос, любимая песня и видео-поздравления — прямо на страницах.",
    voice: { tag: "Можно голосом", title: "Не нужно печатать — просто расскажите", text: "Надиктуйте ответы голосом, как сообщение в WhatsApp, — текст появится сам. Удобно заполнять прямо с телефона.", badge: "✦ Голос → текст" },
    ai: {
      tag: "ИИ-помощник",
      title: "Поможет найти нужные слова",
      text: "Напишите пару строк — помощник разовьёт мысль, сделает текст длиннее или короче и проверит ошибки. История остаётся вашей.",
      chapter: "Глава 1 · Как всё начиналось",
      chips: { long: "✦ Сделать длиннее", short: "Короче", fix: "Проверить ошибки" },
    },
    qr: { tag: "QR-код прямо в книге", title: "Песня, видео или голос — на странице", text: "Добавьте любимую песню, видео-поздравление или голосовое сообщение. Наведите камеру телефона на код — и воспоминание оживает.", note: "Наведите камеру — и заиграет песня" },
    cabinet: {
      tag: "Личный кабинет",
      title: "Заполнять удобно с телефона и компьютера",
      points: [
        ["160 готовых вопросов", "по главам — подскажут, о чём писать"],
        ["3D-макет сразу", "— видите, как будет выглядеть страница"],
        ["Своя обложка", "— ваше фото или один из 20+ дизайнов"],
        ["Персональный менеджер", "— рядом на каждом этапе"],
      ],
    },
  },
  books: { eyebrow: "Примеры", title: "Каждая книга —", accent: "о ком-то одном", text: "Маме, любимому, другу. Обложку подберём вместе — нажмите на книгу, чтобы рассмотреть." },
  how: {
    eyebrow: "Как это работает",
    title: "Писать не нужно уметь —",
    accent: "хватит одного дня",
    text: "Книга создаётся в формате интервью: вопрос — ответ. Мы рядом на каждом этапе, а вы остаётесь автором.",
    steps: [
      { title: "Оплата и доступ", text: "Открываем личный кабинет на mybooks.love и присылаем пароль." },
      { title: "Интервью", text: "160 вопросов — достаточно заполнить на 80 страниц. Можно голосом, ИИ-помощник проверит текст." },
      { title: "Оформление", text: "20+ дизайнов, своё фото на обложке и свои названия глав." },
      { title: "Персональный менеджер", text: "Сопровождает на всех этапах и подсказывает, если возникнут трудности." },
      { title: "Утверждение", text: "После редактуры присылаем электронную версию. Вы вносите правки и оплачиваете остаток." },
      { title: "Печать и доставка", text: "Печать 3–5 дней, доставка 1–4 дня по Казахстану — в подарочной коробке." },
    ],
  },
  final: {
    eyebrow: "Начните сегодня",
    title: "Подарите книгу",
    titleEnd: "о том,",
    accent: "кого любите",
    text: "Напишите нам в WhatsApp — подскажем тему и обложку, а перед печатью покажем готовый макет.",
    trust: ["1000+ историй уже стали книгами", "Твёрдая обложка", "Доставка по Казахстану"],
  },
  footerTag: "Книги о тех, кого любишь",
  legal: { offer: "Публичная оферта", privacy: "Политика конфиденциальности" },
  sticky: "Книга в подарок",
  close: "Закрыть",
  prev: "Назад",
  next: "Вперёд",
  /** Примеры для анимаций «голос → текст» и ИИ-помощника. */
  voiceSamples: ["Мы познакомились летом, у фонтана в парке. Ты смеялась громче всех…", "Мама, помнишь, как ты пекла баурсаки каждое воскресенье?"],
  aiSamples: [
    "Мы встретились зимой.",
    "Мы встретились зимой, в первый снегопад. Ты опоздала на полчаса, а я так и не признался, что ждал с самого утра.",
    "Мы встретились зимой, в первый снегопад, — и я ждал тебя с самого утра.",
  ],
};

export type PodarokCopy = typeof ru;

export interface PodarokVideo {
  src: string;
  poster: string;
}

/** Файлы лендинга — имена в хранилище (landing/<имя>): видео mp4 (H.264, 540×960), картинки JPEG/WebP до 1000 px. */
export interface PodarokMedia {
  hero: PodarokVideo;
  /** Обложки 3D-книг: на первом экране — все, в «Примерах» — первые три, в финале — веером (2-я, 4-я, 1-я). */
  covers: { src: string; title: string; who: string }[];
  /** Видео-реакции: играют без звука, пока карточка на экране; по нажатию — крупно. Имя и город — подпись (можно пусто). */
  reactions: (PodarokVideo & { name: string; city: string })[];
  /** Отзывы: скриншот переписки (img), короткая цитата и подпись; с video — голосовой отзыв со звуком. */
  reviews: { img: string; video: string; poster: string; text: string; name: string }[];
  live: PodarokVideo;
  qr: string;
  cabinet: { questions: string; covers: string };
}

export interface PodarokConfig {
  copy: { ru: PodarokCopy; kk: PodarokCopy | null };
  /** Размер скидки на кнопках: «10%» или «5 000 ₸»; пусто — кнопки «Получить скидку» без цифры. */
  discount: string;
  /** Первое сообщение в WhatsApp без креатива в адресе (?c=) или с неизвестным. */
  defaultText: { ru: string; kk: string };
  /** Креативы рекламы: слово из адреса (?c=, латиница в нижнем регистре) → фраза первого сообщения. */
  creatives: { key: string; ru: string; kk: string }[];
  /** Meta Pixel лендинга (PageView, Lead). */
  pixelId: string;
  media: PodarokMedia;
}

const reviewText = (img: string, text: string, name: string) => ({ img, video: "", poster: "", text, name });

export const PODAROK_DEFAULTS: PodarokConfig = {
  copy: { ru, kk: null },
  discount: "",
  defaultText: { ru: "Здравствуйте! Хочу получить скидку на книгу", kk: "" },
  creatives: Object.entries(AD_CREATIVES).map(([key, p]) => ({ key, ru: p.ru, kk: p.kk ?? "" })),
  pixelId: LANDING_META_PIXEL_ID,
  media: {
    hero: { src: "hero-v2.mp4", poster: "hero-v2.webp" },
    covers: [
      { src: "cover1-v2.webp", title: "С любовью", who: "Василий & Анжела" },
      { src: "cover2-v2.webp", title: "Ты — наше счастье", who: "Галия & Рамиль" },
      { src: "cover3-v2.webp", title: "It Started With a Handshake", who: "Daniyal & Lema" },
      { src: "cover4-v2.webp", title: "Ты — моё всё", who: "Альтайыр & Инкар" },
    ],
    reactions: [1, 2, 3, 4, 5].map((n) => ({ src: `reaction${n}-v2.mp4`, poster: `reaction${n}-v2.webp`, name: "", city: "" })),
    reviews: [
      reviewText("review1-v2.webp", "Открыл, почитал — очень красиво оформили, красивая книга прям капец. Вы очень молодцы!", "Книга «Тепло твоих рук»"),
      { img: "", video: "voice-review-v2.mp4", poster: "voice-review-v2.webp", text: "Голосовой отзыв клиента — включите звук", name: "Отзыв в WhatsApp" },
      reviewText("review2-v2.webp", "Книга просто отпад 😍 Всем так понравилось и всех так тронуло. Качество отличное, всё так аккуратно и красиво.", "Книга «Наша история»"),
      reviewText("review3-v2.webp", "Книга получилась именно такой, как я хотела. Получательнице тоже очень понравилась — она осталась в восторге!", "Отзыв в WhatsApp"),
      reviewText("review4-v2.webp", "Всё очень удобно: через телефон полностью заполняю и текст, и фото. По макету сразу вижу, как это будет выглядеть.", "Отзыв в WhatsApp"),
    ],
    live: { src: "live-v2.mp4", poster: "live-v2.webp" },
    qr: "qr-in-book-v2.webp",
    cabinet: { questions: "cabinet-questions-v2.webp", covers: "cabinet-covers-v2.webp" },
  },
};

/** Все имена файлов настроек (для переноса в хранилище и проверок). */
export function podarokMediaFiles(m: PodarokMedia): string[] {
  const all = [m.hero.src, m.hero.poster, m.live.src, m.live.poster, m.qr, m.cabinet.questions, m.cabinet.covers, ...m.covers.map((c) => c.src), ...m.reactions.flatMap((v) => [v.src, v.poster]), ...m.reviews.flatMap((r) => [r.img, r.video, r.poster])];
  return [...new Set(all.filter(Boolean))];
}

/** Имя файла лендинга в хранилище: латиница, цифры, «-», «_», одна точка и расширение. */
export const LANDING_MEDIA_NAME = /^[a-z0-9][a-z0-9_-]{0,80}\.(mp4|jpg|jpeg|png|webp)$/;
export const isLandingMediaName = (v: unknown): v is string => typeof v === "string" && LANDING_MEDIA_NAME.test(v);
export const LANDING_MEDIA_PREFIX = "landing/";
export const landingMediaMime = (name: string) =>
  name.endsWith(".mp4") ? "video/mp4" : name.endsWith(".png") ? "image/png" : name.endsWith(".webp") ? "image/webp" : "image/jpeg";

/** Адрес файла лендинга на API (вечный кэш). Полный адрес (https://…) или путь (/…) — как есть. */
export const landingMediaUrl = (apiOrigin: string, name: string) => (/^(https?:)?\//.test(name) ? name : `${apiOrigin.replace(/\/+$/, "")}/api/v1/site/landing-media/${name}`);

/**
 * Сохранённое в CRM поверх значений по умолчанию: берётся только то, что совпадает по виду (строка — строкой, список —
 * списком, объект — по ключам по умолчанию); лишнее и битое отбрасывается. Списки заменяются целиком, их элементы —
 * по образцу первого элемента списка по умолчанию.
 */
export function mergeLanding<T>(def: T, raw: unknown): T {
  if (typeof def === "string") return (typeof raw === "string" ? raw : def) as T;
  if (Array.isArray(def)) {
    if (!Array.isArray(raw)) return def;
    const sample = def[0];
    if (sample === undefined) return raw.filter((x) => typeof x === "string") as T;
    return raw.map((x) => mergeLanding(sample, x)).filter((x) => x !== undefined) as T;
  }
  if (def && typeof def === "object") {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return def;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(def)) out[k] = mergeLanding(v, (raw as Record<string, unknown>)[k]);
    return out as T;
  }
  return def;
}

/** Настройки лендинга из JSON CRM (пусто или битое — по умолчанию). */
export function parseLandingConfig(json: string | null | undefined): PodarokConfig {
  let raw: unknown = null;
  try {
    raw = json ? JSON.parse(json) : null;
  } catch {
    raw = null;
  }
  return landingConfigFrom(raw);
}

/** Настройки лендинга из присланного (API, форма CRM): то же, что parseLandingConfig, но из готового объекта. */
export function landingConfigFrom(raw: unknown): PodarokConfig {
  if (!raw || typeof raw !== "object") return PODAROK_DEFAULTS;
  const r = raw as Record<string, unknown>;
  const copy = (r.copy ?? {}) as Record<string, unknown>;
  const merged = mergeLanding({ ...PODAROK_DEFAULTS, copy: { ru: PODAROK_DEFAULTS.copy.ru, kk: PODAROK_DEFAULTS.copy.ru } }, { ...r, copy: { ru: copy.ru, kk: copy.kk } });
  return {
    ...merged,
    copy: { ru: merged.copy.ru, kk: copy.kk && typeof copy.kk === "object" ? merged.copy.kk : null },
    creatives: merged.creatives.map((c) => ({ ...c, key: normalizeCreative(c.key) })).filter((c) => CREATIVE_KEY.test(c.key) && c.ru.trim()),
    pixelId: /^\d{5,20}$/.test(merged.pixelId.trim()) ? merged.pixelId.trim() : "",
    // На первом экране и в финале нужны четыре обложки.
    media: { ...merged.media, covers: merged.media.covers.length >= 4 ? merged.media.covers : PODAROK_DEFAULTS.media.covers },
  };
}

/** Тексты страницы по языку: казахские, если заданы, иначе русские. */
export const podarokCopy = (c: PodarokConfig, locale: Locale): PodarokCopy => (locale === "tr" ? podarokTr : toPublic(locale) === "kk" && c.copy.kk ? c.copy.kk : c.copy.ru);

/** Первое сообщение в WhatsApp: фраза креатива (?c=) на языке страницы, иначе фраза по умолчанию. */
export function podarokWhatsappText(c: PodarokConfig, creative: string | null | undefined, locale: Locale): string {
  if (locale === "tr") return "Merhaba! Kitap için sunulan indirim hakkında bilgi almak istiyorum.";
  const kk = toPublic(locale) === "kk";
  const key = normalizeCreative(creative);
  const hit = key ? c.creatives.find((x) => x.key === key) : undefined;
  if (hit) return (kk && hit.kk) || hit.ru;
  return (kk && c.defaultText.kk) || c.defaultText.ru;
}

/** Подпись кнопки со скидкой: с размером, если он задан. */
export function dealLabel(c: PodarokCopy, kind: "short" | "long", discount = ""): string {
  if (!discount) return kind === "long" ? c.ctaLong : c.ctaShort;
  return kind === "long" ? `${c.dealLongWith.replace("{discount}", discount)}` : c.dealShortWith.replace("{discount}", discount);
}

/** Файлы настроек, которых не может быть в хранилище (не имя файла лендинга и не адрес): для проверки перед сохранением. */
export const badLandingMedia = (m: PodarokMedia) => podarokMediaFiles(m).filter((n) => !isLandingMediaName(n) && !/^(https:\/\/|\/lp\/)/.test(n));
