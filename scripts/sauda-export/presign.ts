/**
 * Подписанная ссылка на объект S3 (AWS SigV4, подпись в query, path-style): по ней импорт Sauda скачивает вложение или
 * чек без ключей. Только подпись на месте — запросов в хранилище нет. Срок SigV4 — не больше 7 суток.
 */
import { createHash, createHmac } from "node:crypto";

export type PresignConfig = { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string; prefix: string };

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const hmac = (key: string | Buffer, s: string) => createHmac("sha256", key).update(s).digest();
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const encPath = (s: string) => s.split("/").map(enc).join("/");

export const PRESIGN_MAX_SEC = 7 * 24 * 3600;

/** Подпись по готовым host и пути (отдельно — чтобы сверить с примером AWS). */
export function presignRaw(o: { host: string; protocol?: string; path: string; region: string; accessKeyId: string; secretAccessKey: string; now: Date; expiresSec: number }): string {
  const ts = o.now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const date = ts.slice(0, 8);
  const scope = `${date}/${o.region}/s3/aws4_request`;
  const query: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${o.accessKeyId}/${scope}`,
    "X-Amz-Date": ts,
    "X-Amz-Expires": String(Math.min(Math.max(1, Math.floor(o.expiresSec)), PRESIGN_MAX_SEC)),
    "X-Amz-SignedHeaders": "host",
  };
  const qs = Object.keys(query)
    .sort()
    .map((k) => `${enc(k)}=${enc(query[k])}`)
    .join("&");
  const path = encPath(o.path);
  const canonical = ["GET", path, qs, `host:${o.host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", ts, scope, sha256(canonical)].join("\n");
  const kDate = hmac(`AWS4${o.secretAccessKey}`, date);
  const kSigning = hmac(hmac(hmac(kDate, o.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", kSigning).update(toSign).digest("hex");
  return `${o.protocol ?? "https:"}//${o.host}${path}?${qs}&X-Amz-Signature=${signature}`;
}

/** Ссылка на ключ хранилища MyBooks (без префикса проекта): https://<endpoint>/<bucket>/<prefix><key>?…подпись. */
export function presignKey(cfg: PresignConfig, key: string, now: Date, expiresSec: number): string {
  const base = new URL(cfg.endpoint);
  if (base.protocol !== "https:") throw new Error("Импорт Sauda скачивает файлы только по HTTPS");
  return presignRaw({ host: base.host, protocol: base.protocol, path: `/${cfg.bucket}/${cfg.prefix}${key}`, region: cfg.region, accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey, now, expiresSec });
}
