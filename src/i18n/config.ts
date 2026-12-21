/**
 * Языки сайта. Русский — по умолчанию и без префикса в адресе, казахский — под /kk/…, кыргызский — под /ky/…, узбекский (латиница) — под /uz/…, английский — под /en/…, турецкий — под /tr/…
 * (отдельные адреса нужны поисковикам: hreflang и индексация всех версий).
 * Модуль общий для сервера, браузера и proxy — без зависимостей.
 */
export const locales = ["ru", "kk", "ky", "uz", "en", "tr"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "ru";

/**
 * Языки публичных текстов: лендинг-статьи, /kniga, инструменты, рекламные страницы. Кыргызского и турецкого здесь пока нет
 * (интерфейс и банк вопросов переведены, а статьи и инструменты — ещё нет): toPublic(ky/tr) отдаёт русский текст,
 * hreflang и карта сайта неподготовленные версии этих страниц не объявляют. Для этих адресов нужен собственный переведённый контент.
 */
export const publicLocales = locales.filter((l) => l !== "ky" && l !== "tr") as readonly Exclude<Locale, "ky" | "tr">[];
export type PublicLocale = Exclude<Locale, "ky" | "tr">;
/** Язык публичного текста (когда языка нет в публичных текстах, показывается русский). */
export const toPublic = (locale: Locale): PublicLocale => (locale === "ky" || locale === "tr" ? "ru" : locale);
/** Префикс адреса, под которым живёт язык (русский — без префикса). */
const PREFIX: Record<Exclude<Locale, "ru">, string> = { kk: "/kk", ky: "/ky", uz: "/uz", en: "/en", tr: "/tr" };
/** Языковая версия пути без префикса. Не создаём турецкие URL для непереведённых статей и рекламных страниц. */
export const hasLocalePath = (path: string, locale: Locale) => path.startsWith("/") && locales.includes(locale) &&
  (locale !== "tr" || !/^\/(?:blog|kniga|instrumenty|podarok|skidka|rossiya|love)(?:[/?#]|$)/.test(path));

/** Выбор пользователя; proxy по нему возвращает человека на его язык. */
export const LOCALE_COOKIE = "mb_locale";
/** Заголовок, которым proxy сообщает серверу язык запроса. */
export const LOCALE_HEADER = "x-mb-locale";

export const localeMeta: Record<Locale, { label: string; short: string; intl: string; og: string; speech: string }> = {
  ru: { label: "Русский", short: "Рус", intl: "ru-RU", og: "ru_RU", speech: "ru-RU" },
  kk: { label: "Қазақша", short: "Қаз", intl: "kk-KZ", og: "kk_KZ", speech: "kk-KZ" },
  ky: { label: "Кыргызча", short: "Кыр", intl: "ky-KG", og: "ky_KG", speech: "ky-KG" },
  uz: { label: "Oʻzbekcha", short: "Oʻz", intl: "uz-UZ", og: "uz_UZ", speech: "uz-UZ" },
  tr: { label: "Türkçe", short: "TR", intl: "tr-TR", og: "tr_TR", speech: "tr-TR" },
  en: { label: "English", short: "En", intl: "en-GB", og: "en_GB", speech: "en-US" },
};

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (locales as readonly string[]).includes(v);
}

/** Пути, которые не локализуются (API, CRM, служебные страницы, файлы). */
const UNLOCALIZED = /^\/(api|admin|print|_next)(\/|$)|\.[a-z0-9]+$/i;

/** Адрес страницы на нужном языке: «/books» → «/kk/books». Внешние ссылки и якоря не трогает. */
export function localizePath(href: string, locale: Locale): string {
  if (!hasLocalePath(href, locale) || locale === defaultLocale || !href.startsWith("/") || href.startsWith("//") || UNLOCALIZED.test(href.split(/[?#]/)[0])) return href;
  const prefix = PREFIX[locale as Exclude<Locale, "ru">];
  if (href === prefix || href.startsWith(`${prefix}/`) || href.startsWith(`${prefix}?`) || href.startsWith(`${prefix}#`)) return href;
  return href === "/" ? prefix : href.startsWith("/?") || href.startsWith("/#") ? `${prefix}${href.slice(1)}` : `${prefix}${href}`;
}

/** Разбирает адрес из браузера: «/kk/books» → { locale: "kk", path: "/books" }. */
export function splitLocale(pathname: string): { locale: Locale; path: string } {
  for (const l of ["kk", "ky", "uz", "en", "tr"] as const) {
    const prefix = PREFIX[l];
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return { locale: l, path: pathname.slice(prefix.length) || "/" };
  }
  return { locale: defaultLocale, path: pathname };
}

/** Язык открытой страницы в браузере (для кода вне React: fetch-обёртки, диктовка). */
export function clientLocale(): Locale {
  if (typeof document === "undefined") return defaultLocale;
  const lang = document.documentElement.lang;
  return isLocale(lang) ? lang : defaultLocale;
}
