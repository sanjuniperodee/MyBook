import { z } from "zod";
import { parseMapping } from "../domain/mapping";
import { apiBase, type SaudaSettingKey } from "./settings";

/**
 * «Код подключения» Sauda: одна строка, которую настройка организации в Sauda (scripts/sauda-setup) отдаёт владельцу,
 * а он вставляет в «Настройки → Интеграции → Sauda». Формат: `sauda1.` + base64url(JSON) — версия в префиксе, чтобы
 * формат можно было сменить, не путая старые коды. Флаги sauda.enabled и sauda.orderPay код не трогает.
 */
export const SAUDA_CODE_PREFIX = "sauda1.";

const uuid = z.string().uuid();
const ids = z.record(z.string().min(1).max(100), z.string().min(1).max(100));

/** Известные ключи sauda.mapping (domain/mapping.ts, parseMapping); незнакомые сохраняются как есть, мост их не читает. */
const mappingSchema = z
  .object({
    pipelineId: uuid.nullable().optional(),
    stages: z.record(z.string(), uuid).optional(),
    orderStatuses: ids.optional(),
    dealFields: ids.optional(),
    dealCustom: ids.optional(),
    orderFields: ids.optional(),
    orderCustomFields: z.boolean().optional(),
    payForms: ids.optional(),
    products: z.record(z.string(), uuid).optional(),
    lostReasonId: uuid.nullable().optional(),
    cancelReason: z.string().max(500).optional(),
    provisionTagId: uuid.nullable().optional(),
  })
  .passthrough();

export const connectionSchema = z.object({
  baseUrl: z
    .string()
    .trim()
    .max(300)
    .regex(/^https:\/\/[^\s/]+(\/[^\s]*)?$/, "Адрес Sauda должен начинаться с https://"),
  apiKey: z.string().trim().min(16, "Ключ API слишком короткий").max(500),
  apiKeyId: uuid,
  webhookSecret: z.string().trim().min(16, "Секрет вебхука слишком короткий").max(500),
  source: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_-]{1,39}$/, "Метка источника — латиница, цифры, «-» и «_»")
    .default("mybooks"),
  mapping: mappingSchema,
  /** id сотрудника MyBooks → id участника Sauda. */
  members: z.record(uuid, uuid).default({}),
});

export type SaudaConnection = z.output<typeof connectionSchema>;

export type ParsedCode = { ok: true; value: SaudaConnection } | { ok: false; error: string };

/** Разбор кода подключения: префикс версии, base64url, JSON, схема. Ошибка — текстом для владельца. */
export function parseConnectionCode(raw: string): ParsedCode {
  const code = raw.replace(/\s+/g, "");
  if (!code.startsWith(SAUDA_CODE_PREFIX)) return { ok: false, error: `Код подключения начинается с «${SAUDA_CODE_PREFIX}» — скопируйте его целиком` };
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(code.slice(SAUDA_CODE_PREFIX.length), "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "Код подключения повреждён — скопируйте его заново" };
  }
  const parsed = connectionSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue.path.length ? ` (${issue.path.join(".")})` : "";
    return { ok: false, error: `Код подключения: ${issue.message}${where}` };
  }
  return { ok: true, value: parsed.data };
}

/** Обратное преобразование — для тестов и настройки организации (scripts/sauda-setup). */
export function encodeConnectionCode(value: z.input<typeof connectionSchema>): string {
  return SAUDA_CODE_PREFIX + Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

/** Значения настроек из кода подключения (секреты шифрует saveSettings). Флаги не входят. */
export function connectionSettings(c: SaudaConnection): Partial<Record<SaudaSettingKey, string>> {
  return {
    "sauda.baseUrl": apiBase(c.baseUrl),
    "sauda.apiKey": c.apiKey,
    "sauda.apiKeyId": c.apiKeyId,
    "sauda.webhookSecret": c.webhookSecret,
    "sauda.source": c.source,
    "sauda.mapping": JSON.stringify(c.mapping),
    "sauda.members": JSON.stringify(c.members),
  };
}

/** Что из настроек моста задано — для «Интеграции → Sauda». Секреты — только «задан / нет» и маска. */
export interface SaudaSettingsView {
  baseUrl: string;
  apiKeyMask: string;
  apiKeyId: string;
  webhookSecretSet: boolean;
  source: string;
  /** Адрес и ключ заданы: флаг можно включать. */
  configured: boolean;
  enabled: boolean;
  orderPay: boolean;
  pipelineSet: boolean;
  stages: number;
  members: number;
  orderStatuses: number;
  provisionTagSet: boolean;
}

const on = (v: string | undefined) => (v ?? "").trim() === "on";
const count = (raw: string | undefined) => {
  try {
    const v: unknown = JSON.parse(raw || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? Object.keys(v).length : 0;
  } catch {
    return 0;
  }
};

export function settingsView(v: Partial<Record<SaudaSettingKey, string>>): SaudaSettingsView {
  const baseUrl = apiBase(v["sauda.baseUrl"] ?? "");
  const apiKey = v["sauda.apiKey"] ?? "";
  const mapping = parseMapping(v["sauda.mapping"]);
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(v["sauda.mapping"] || "{}") as Record<string, unknown>;
  } catch {
    /* мусор в настройке — как пустая */
  }
  return {
    baseUrl,
    apiKeyMask: apiKey ? `••••${apiKey.slice(-4)}` : "",
    apiKeyId: (v["sauda.apiKeyId"] ?? "").trim(),
    webhookSecretSet: !!v["sauda.webhookSecret"],
    source: (v["sauda.source"] ?? "").trim() || "mybooks",
    configured: !!baseUrl && !!apiKey,
    enabled: on(v["sauda.enabled"]),
    orderPay: on(v["sauda.orderPay"]),
    pipelineSet: !!mapping.pipelineId,
    stages: Object.keys(mapping.stages).length,
    members: count(v["sauda.members"]),
    orderStatuses: raw.orderStatuses && typeof raw.orderStatuses === "object" ? Object.keys(raw.orderStatuses).length : 0,
    provisionTagSet: !!mapping.provisionTagId,
  };
}

/**
 * Переключатели. Включить мост — только с адресом и ключом. Оплату заказов счётом Sauda — только при включённом мосте.
 * Выключение моста выключает и оплату (иначе повторное включение молча вернуло бы и её).
 */
export function switchValues(view: SaudaSettingsView, flag: "enabled" | "orderPay", value: boolean): { ok: true; values: Partial<Record<SaudaSettingKey, string>> } | { ok: false; error: string } {
  if (flag === "enabled") {
    if (value && !view.configured) return { ok: false, error: "Сначала вставьте код подключения: нет адреса Sauda или ключа API" };
    return { ok: true, values: value ? { "sauda.enabled": "on" } : { "sauda.enabled": "off", "sauda.orderPay": "off" } };
  }
  if (value && !(view.enabled && view.configured)) return { ok: false, error: "Оплату заказов через Sauda можно включить только при включённом мосте" };
  return { ok: true, values: { "sauda.orderPay": value ? "on" : "off" } };
}
