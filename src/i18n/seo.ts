import { hasLocalePath, localizePath, type Locale } from "./config";

/** canonical и hreflang для публичной страницы: все языковые версии ссылаются друг на друга. */
export function alternates(path: string, locale: Locale) {
  return {
    canonical: localizePath(path, locale),
    languages: { ru: path, kk: localizePath(path, "kk"), ky: localizePath(path, "ky"), uz: localizePath(path, "uz"), en: localizePath(path, "en"), ...(hasLocalePath(path, "tr") ? { tr: localizePath(path, "tr") } : {}), "x-default": path },
  };
}
