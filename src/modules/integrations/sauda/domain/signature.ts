import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Подпись Sauda (вебхуки организации и блок сценария call_webhook — одна схема, API-004):
 * `X-Sauda-Signature: v1=<hex(HMAC-SHA256(secret, timestamp + "." + сырое тело))>`, `X-Sauda-Timestamp` — unix-секунды.
 * Получатель сверяет подпись по сырому телу и отвергает метку старше окна (повтор старого запроса).
 */
export const SAUDA_SIGNATURE_WINDOW_SEC = 300;

export const SAUDA_HEADERS = {
  eventId: "x-sauda-event-id",
  eventType: "x-sauda-event-type",
  timestamp: "x-sauda-timestamp",
  signature: "x-sauda-signature",
} as const;

export type SignatureCheck = "ok" | "missing" | "bad_signature" | "stale";

const bodyBuffer = (body: string | Uint8Array) => (typeof body === "string" ? Buffer.from(body, "utf8") : Buffer.from(body));

/** Подпись тела: `v1=<hex>`. */
export function signSauda(secret: string, timestamp: string, body: string | Uint8Array): string {
  const mac = createHmac("sha256", secret).update(Buffer.concat([Buffer.from(`${timestamp}.`), bodyBuffer(body)])).digest("hex");
  return `v1=${mac}`;
}

/**
 * Проверка входящего запроса. Сначала подпись (за постоянное время), потом окно времени: неверная подпись со старой
 * меткой — bad_signature, а не stale (чужому не подсказываем, что метка устарела). Пустой секрет — всегда отказ.
 */
export function verifySauda(secret: string, timestamp: string | null | undefined, signature: string | null | undefined, body: string | Uint8Array, nowMs: number): SignatureCheck {
  if (!secret || !timestamp || !signature) return "missing";
  if (!/^\d{9,11}$/.test(timestamp)) return "bad_signature";
  const given = signature.trim().replace(/^v1=/i, "");
  if (!/^[0-9a-f]{64}$/i.test(given)) return "bad_signature";
  const expected = signSauda(secret, timestamp, body).slice(3);
  if (!timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(given.toLowerCase(), "hex"))) return "bad_signature";
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > SAUDA_SIGNATURE_WINDOW_SEC) return "stale";
  return "ok";
}
