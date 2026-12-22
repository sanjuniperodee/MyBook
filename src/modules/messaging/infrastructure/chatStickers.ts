import "server-only";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { MessageActionError } from "../application/services";

/** Product upload caps. Pinned GOWA requires 512×512 and ≤500 KiB for pre-animated WebP. */
export async function validateSticker(data: Uint8Array): Promise<void> {
  if (!data.length || data.length > 500 * 1024) throw new MessageActionError("WebP-стикер должен быть не больше 500 КБ");
  const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (b.length < 12 || b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WEBP" || b.readUInt32LE(4) !== b.length - 8) throw new MessageActionError("Нужен файл стикера в формате WebP");
  const meta = await sharp(b, { limitInputPixels: 512 * 512 }).metadata().catch(() => null);
  if (!meta || meta.format !== "webp" || !meta.width || !meta.height) throw new MessageActionError("Не удалось прочитать WebP-стикер");
  const animated = (meta.pages ?? 1) > 1 || meta.loop !== undefined;
  if (animated && (meta.width !== 512 || (meta.pageHeight ?? meta.height) !== 512)) throw new MessageActionError("Анимированный стикер должен быть 512×512");
  if (!animated && (meta.width > 512 || meta.height > 512 || b.length > 100 * 1024)) throw new MessageActionError("Статический стикер: до 512×512 и 100 КБ");
  // Decode the first frame to reject truncated data without expanding all frames of an animation.
  await sharp(b, { limitInputPixels: 512 * 512, failOn: "error" }).raw().toBuffer().catch(() => { throw new MessageActionError("Повреждённый WebP-стикер"); });
}

const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
function digestId(bytes: Buffer) {
  bytes[6] = (bytes[6] & 15) | 128; // application-defined deterministic UUID (v8)
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.subarray(0, 16).toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
/** Stable row per staff/conversation/client intent. A mismatched payload or quote cannot replay that row. */
export function stickerRequest(conversationId: string, authorId: string, clientId: string, replyToId: string | null, data: Uint8Array) {
  if (![conversationId, authorId, clientId].every(x => uuid.test(x)) || (replyToId && !uuid.test(replyToId))) throw new MessageActionError("Некорректный идентификатор отправки");
  const id = digestId(createHash("sha256").update(["sticker-send", conversationId, authorId, clientId].join("/").toLowerCase()).digest());
  const fileId = digestId(createHash("sha256").update([id, replyToId ?? ""].join("/").toLowerCase()).update(data).digest());
  return { id, key: `chat-media/${conversationId}/${fileId}.webp` };
}
