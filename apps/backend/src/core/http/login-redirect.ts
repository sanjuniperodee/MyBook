import type { FastifyRequest } from "fastify";
import { localizePath } from "@/i18n/config";
import { header, requestLocale } from "./request";

/**
 * Человек открыл закрытый адрес в браузере без входа (ссылку на PDF книги вставили в Safari, открыли из WhatsApp):
 * вместо голого JSON 401 — страница входа, а после входа — обратно сюда (next; `/api/…` не переводится на язык,
 * safeNextPath его пропускает). Запросы сайта и приложений (fetch, API) по-прежнему получают 401.
 */
export class LoginRedirect extends Error {
  constructor(readonly location: string) {
    super("loginRedirect");
  }
}

/** Переход браузера на адрес (адресная строка, ссылка), а не fetch страницы или приложения. */
export function isPageNavigation(req: FastifyRequest): boolean {
  if (req.method !== "GET") return false;
  const mode = header(req, "sec-fetch-mode");
  if (mode) return mode === "navigate";
  // Браузеры без Sec-Fetch-*: страницу они просят с text/html, fetch по умолчанию — с */*.
  return /\btext\/html\b/.test(header(req, "accept") ?? "");
}

/** Страница входа на языке посетителя с возвратом на запрошенный адрес. */
export function loginLocation(req: FastifyRequest): string {
  return localizePath(`/login?next=${encodeURIComponent(req.url)}`, requestLocale(req));
}
