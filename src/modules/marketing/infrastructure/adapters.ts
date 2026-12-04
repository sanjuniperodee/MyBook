import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { site } from "@/config/site";
import { env } from "@/config/env";
import { formatDate } from "@/lib/dates";
import type { SettingsReader } from "@/shared/application";
import { appLink } from "@/shared/infrastructure/mail";
import { normalizePhone } from "@/shared/domain/phone";
import type { AppLinks, MarketingSettings } from "../application";
import { MAX_CHAT_DISCOUNT, parseAdLabels } from "../domain";
import { LANDING_MEDIA_PREFIX, parseLandingConfig } from "@/lib/content/podarok";
import { fileExists, openStoredFile, putFile } from "@/shared/infrastructure/storage";
import type { LandingMediaStore } from "../application";

/** Настройки CRM, которые читает маркетинг: предел скидки из чата, номер WhatsApp для рекламных ссылок, подписи объявлений Meta. */
export type MarketingSettingKey = "crm.maxDiscount" | "crm.whatsappNumber" | "marketing.adLabels" | "landing.podarok";

export const crmMarketingSettings = (settings: SettingsReader<MarketingSettingKey>): MarketingSettings => ({
  // Лимита скидки в CRM нет (с 04.12): промокод из чата — до потолка самого промокода.
  maxDiscount: async () => MAX_CHAT_DISCOUNT,
  /** Номер WhatsApp магазина: из настроек CRM или контактов сайта; «8 701…», сохранённый раньше, — как 77011234567 (wa.me). */
  async whatsappNumber() {
    const fromSettings = normalizePhone(await settings.get("crm.whatsappNumber"));
    return fromSettings || site.contacts.whatsapp.replace(/\D/g, "");
  },
  adLabels: async () => parseAdLabels(await settings.get("marketing.adLabels")),
  landingConfig: async () => parseLandingConfig(await settings.get("landing.podarok")),
});

/** Файлы лендинга в хранилище (S3): landing/<имя>. */
export const storageLandingMedia: LandingMediaStore = {
  exists: (name) => fileExists(`${LANDING_MEDIA_PREFIX}${name}`),
  put: (name, data) => putFile(`${LANDING_MEDIA_PREFIX}${name}`, data),
  open: (name, req) => openStoredFile(`${LANDING_MEDIA_PREFIX}${name}`, req),
  key: (name) => `${LANDING_MEDIA_PREFIX}${name}`,
};

export const personalPromoCode = () => `MB-${randomBytes(4).toString("hex").toUpperCase().slice(0, 6)}`;

export const siteLinks: AppLinks = {
  get appUrl() {
    return env.appUrl;
  },
  link: (path, locale) => appLink(path, locale),
  formatDate: (d, locale) => formatDate(d, true, locale),
};

/** Отпечаток файла лендинга для имени: новое содержимое — новое имя (файлы отдаются с вечным кэшем). */
export const landingMediaHash = (data: Buffer) => createHash("sha256").update(data).digest("hex");

/** Файл лендинга по умолчанию с сайта (раньше лежали в public/lp/podarok) — для переноса в хранилище. */
export async function downloadSiteLandingFile(name: string): Promise<Buffer | null> {
  const res = await fetch(`${env.appUrl}/lp/podarok/${name}`, { signal: AbortSignal.timeout(60_000) });
  return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
}
