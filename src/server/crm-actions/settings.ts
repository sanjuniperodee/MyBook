import { z } from "zod";
import { assertStaff, audit } from "@/server/access";
import { container } from "@/server/container";
import { connectionSettings, parseConnectionCode, switchValues, type SaudaSettingKey } from "@/modules/integrations";
import { fromEnv, saveSettings } from "@/modules/workspace";
import { randomToken } from "@/shared/crypto";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Новый токен вебхука: старый адрес перестаёт работать (если он утёк). */
export async function rotateTokenAction(key: "wazzup.webhookToken" | "pbx.token" | "email.webhookToken") {
  const staff = await assertStaff("settings.manage");
  const k = z.enum(["wazzup.webhookToken", "pbx.token", "email.webhookToken"]).parse(key);
  if (fromEnv(k)) throw new Error("Токен задан переменной окружения");
  await saveSettings({ [k]: randomToken() }, staff.user.id);
  await audit(staff, "settings.update", "settings", k, { rotated: true });
}

// ─── Интеграции → Sauda (мост MyBooks ↔ Sauda, src/modules/integrations/sauda/README.md) ────────────────────────────

const SAUDA_ENV_KEYS: SaudaSettingKey[] = ["sauda.baseUrl", "sauda.apiKey", "sauda.apiKeyId", "sauda.webhookSecret", "sauda.provisionSecret"];

/** Состояние моста для страницы: что задано (секреты — маской), флаги и пульсы «Мониторинга» sauda.push / sauda.reconcile. */
export async function saudaStatusAction() {
  await assertStaff("settings.manage");
  const c = container();
  const view = await c.integrations.sauda.status();
  const jobs = (await c.monitoring.health.snapshot()).streams
    .flatMap((s) => s.jobs)
    .filter((j) => j.key.startsWith("sauda."))
    .map((j) => ({ key: j.key, label: j.label, level: j.level, outcome: j.outcome, okAt: j.okAt, error: j.error }));
  return { ...view, jobs, envKeys: SAUDA_ENV_KEYS.filter((k) => fromEnv(k)) };
}

/** «Код подключения» из настройки организации в Sauda: адрес, ключ, секрет вебхука, соответствия. Флаги не трогает. */
export async function saveSaudaConnectionAction(code: string): Promise<Result> {
  const staff = await assertStaff("settings.manage");
  const parsed = parseConnectionCode(z.string().max(200_000).parse(code));
  if (!parsed.ok) return parsed;
  const c = parsed.value;
  const values = Object.fromEntries(Object.entries(connectionSettings(c)).filter(([k]) => !fromEnv(k as SaudaSettingKey)));
  await saveSettings(values, staff.user.id);
  await audit(staff, "settings.update", "settings", "sauda", {
    baseUrl: values["sauda.baseUrl"] ?? null,
    apiKeyId: c.apiKeyId,
    source: c.source,
    stages: Object.keys(c.mapping.stages ?? {}).length,
    members: Object.keys(c.members).length,
  });
  return { ok: true };
}

/** «Проверить соединение»: лёгкий запрос в Sauda ключом моста. */
export async function checkSaudaConnectionAction() {
  await assertStaff("settings.manage");
  return container().integrations.sauda.checkConnection();
}

async function setSaudaFlag(flag: "enabled" | "orderPay", value: boolean): Promise<Result> {
  const staff = await assertStaff("settings.manage");
  const on = z.boolean().parse(value);
  const sw = switchValues(await container().integrations.sauda.status(), flag, on);
  if (!sw.ok) return sw;
  await saveSettings(sw.values, staff.user.id);
  await audit(staff, "settings.update", "settings", "sauda", { [flag]: on });
  return { ok: true };
}

/** Мост вкл/выкл (sauda.enabled; его читают и триггеры БД). Выключение выключает и оплату заказов через Sauda. */
export async function setSaudaEnabledAction(on: boolean): Promise<Result> {
  return setSaudaFlag("enabled", on);
}

/** Оплата заказов кабинета счётом Sauda (sauda.orderPay) — только при включённом мосте. */
export async function setSaudaOrderPayAction(on: boolean): Promise<Result> {
  return setSaudaFlag("orderPay", on);
}
