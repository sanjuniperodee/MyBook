import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

/**
 * Сжатие ответов API (29.11). nginx сервера сжимает только text/html (gzip_types закомментирован), поэтому JSON CRM уходил
 * как есть: доска сделок 983 КБ (br 80), «Заявки» 937 КБ (br 73), «Финансы» 409 КБ (br 33), задачи 315 КБ (br 29).
 * Сжимаем здесь, без зависимостей: brotli (быстрый уровень) или gzip — по Accept-Encoding, в пуле потоков zlib.
 * Не трогаем: потоки (SSE, файлы, Range), уже сжатое, `Cache-Control: no-transform`, мелочь до 1 КБ, 204/206/304, HEAD.
 */
export const MIN_COMPRESS_BYTES = 1024;
const COMPRESSIBLE = /^(application\/(json|javascript|xml|[a-z.+-]+\+json)|text\/(plain|html|css|csv|xml|javascript)|image\/svg\+xml)\b/i;

const br = promisify(brotliCompress);
const gz = promisify(gzip);

export type Encoding = "br" | "gzip";

/** Что просит клиент: brotli лучше, затем gzip; `;q=0` — запрет. */
export function pickEncoding(accept: string | string[] | undefined): Encoding | null {
  const raw = (Array.isArray(accept) ? accept.join(",") : (accept ?? "")).toLowerCase();
  const allowed = (name: string) =>
    raw.split(",").some((part) => {
      const [token, ...params] = part.trim().split(";");
      if (token.trim() !== name) return false;
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return !q || Number(q.slice(2)) > 0;
    });
  if (allowed("br")) return "br";
  if (allowed("gzip")) return "gzip";
  return null;
}

export function compressible(contentType: string | undefined | null, cacheControl?: string | null, contentEncoding?: string | null): boolean {
  if (!contentType || !COMPRESSIBLE.test(contentType)) return false;
  if (contentEncoding && contentEncoding !== "identity") return false;
  return !/\bno-transform\b/i.test(cacheControl ?? "");
}

export function compress(body: Buffer, encoding: Encoding): Promise<Buffer> {
  return encoding === "br"
    ? br(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4, [constants.BROTLI_PARAM_SIZE_HINT]: body.length, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT } })
    : gz(body, { level: 5 });
}

const isWebResponse = (x: unknown): x is Response => typeof x === "object" && x !== null && Object.prototype.toString.call(x) === "[object Response]";
const header = (v: unknown) => (v === undefined || v === null ? null : Array.isArray(v) ? v.join(", ") : String(v));

function addVary(reply: FastifyReply) {
  const vary = header(reply.getHeader("vary"));
  if (!vary) reply.header("vary", "Accept-Encoding");
  else if (!/\baccept-encoding\b|\*/i.test(vary)) reply.header("vary", `${vary}, Accept-Encoding`);
}

async function onSend(req: FastifyRequest, reply: FastifyReply, payload: unknown): Promise<unknown> {
  if (req.method === "HEAD") return payload;
  const encoding = pickEncoding(req.headers["accept-encoding"]);

  // Web Response (Response.json у @SiteRoute): Fastify сам перенесёт статус и заголовки — сжатое тело переносим мы.
  if (isWebResponse(payload)) {
    const h = payload.headers;
    const status = payload.status;
    if (!encoding || payload.body === null || payload.bodyUsed || status === 204 || status === 206 || status === 304) return payload;
    if (!compressible(h.get("content-type"), h.get("cache-control"), h.get("content-encoding"))) return payload;
    const body = Buffer.from(await payload.arrayBuffer());
    reply.code(status);
    for (const [name, value] of h) if (name !== "content-length") reply.header(name, value);
    if (body.length < MIN_COMPRESS_BYTES) return body;
    addVary(reply);
    reply.header("content-encoding", encoding).removeHeader("content-length");
    return compress(body, encoding);
  }

  if (typeof payload !== "string" && !Buffer.isBuffer(payload)) return payload;
  const status = reply.statusCode;
  if (status === 204 || status === 206 || status === 304) return payload;
  if (!compressible(header(reply.getHeader("content-type")), header(reply.getHeader("cache-control")), header(reply.getHeader("content-encoding")))) return payload;
  const body = typeof payload === "string" ? Buffer.from(payload) : payload;
  if (body.length < MIN_COMPRESS_BYTES || !encoding) return payload;
  addVary(reply);
  reply.header("content-encoding", encoding).removeHeader("content-length");
  return compress(body, encoding);
}

export function registerCompression(fastify: FastifyInstance): void {
  fastify.addHook("onSend", onSend);
}
