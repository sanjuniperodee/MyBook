import { MemberMap, parseMapping } from "../domain/mapping";
import type { BridgeSettings } from "./ports";

/** Ключи настроек моста («Интеграции», модуль workspace). */
export const SAUDA_SETTING_KEYS = [
  "sauda.enabled",
  "sauda.baseUrl",
  "sauda.apiKey",
  "sauda.apiKeyId",
  "sauda.webhookSecret",
  "sauda.provisionSecret",
  "sauda.source",
  "sauda.members",
  "sauda.mapping",
  "sauda.orderPay",
  "sauda.reconcileDays",
] as const;
export type SaudaSettingKey = (typeof SAUDA_SETTING_KEYS)[number];

export interface SaudaSettingsSource {
  getMany<T extends SaudaSettingKey>(keys: T[]): Promise<Record<T, string>>;
}

export interface SaudaConnection {
  baseUrl: string;
  apiKey: string;
}

const on = (v: string) => v.trim() === "on";

/** Адрес Sauda без завершающего «/» и без /api/v1 (клиент API добавляет его сам; в настройке допустимы оба вида). */
export function apiBase(raw: string): string {
  return raw.trim().replace(/\/+$/, "").replace(/\/api\/v1$/, "");
}

export function parseSettings(v: Record<SaudaSettingKey, string>): BridgeSettings & SaudaConnection {
  const days = Number(v["sauda.reconcileDays"]);
  const baseUrl = apiBase(v["sauda.baseUrl"]);
  return {
    // Без адреса и ключа мост выключен, что бы ни стояло во флаге.
    enabled: on(v["sauda.enabled"]) && !!baseUrl && !!v["sauda.apiKey"],
    orderPay: on(v["sauda.orderPay"]),
    baseUrl,
    apiKey: v["sauda.apiKey"],
    apiKeyId: v["sauda.apiKeyId"].trim(),
    webhookSecret: v["sauda.webhookSecret"],
    provisionSecret: v["sauda.provisionSecret"],
    source: v["sauda.source"].trim() || "mybooks",
    members: MemberMap.parse(v["sauda.members"]),
    mapping: parseMapping(v["sauda.mapping"]),
    reconcileDays: Number.isFinite(days) && days > 0 ? Math.min(days, 366) : undefined,
  };
}

/** Чтение настроек при каждом обращении (не чаще раза в cacheMs): смена ключа или флага действует без перезапуска. */
export function settingsReader(source: SaudaSettingsSource, cacheMs = 5_000, now: () => number = Date.now) {
  let cached: { at: number; value: BridgeSettings & SaudaConnection } | null = null;
  return async (): Promise<BridgeSettings & SaudaConnection> => {
    if (cached && now() - cached.at < cacheMs) return cached.value;
    const value = parseSettings(await source.getMany([...SAUDA_SETTING_KEYS]));
    cached = { at: now(), value };
    return value;
  };
}
