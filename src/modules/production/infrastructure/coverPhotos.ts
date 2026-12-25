import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { CoverTemplate } from "@/lib/book/covers";
import { materialTint } from "@/lib/book/covers/svg-kit";
import { getFile } from "@/shared/infrastructure/storage";

/**
 * Снимки обложек: встроенные лежат в assets/cover-photos/<имя>.jpg, загруженные в CRM — в хранилище (designs/…).
 * Уменьшенные копии держим в памяти: превью на сайте берут 600–1600 px, печать — оригинал.
 */
const BUILTIN = /^[a-z0-9]+$/;
const STORED = /^designs\/[a-z0-9-]+\/[a-z0-9-]+\.jpg$/;

export function isCoverPhotoKey(key: string) {
  return BUILTIN.test(key) || STORED.test(key);
}

async function coverPhotoOriginal(key: string): Promise<Buffer> {
  if (BUILTIN.test(key)) return readFile(path.join(process.cwd(), "assets", "cover-photos", `${key}.jpg`));
  if (STORED.test(key)) return getFile(key);
  throw new Error("Invalid cover photo key");
}

const cache = new Map<string, Promise<Buffer>>();
const CACHE_MAX = 120;

/** Снимок шириной не больше width (по длинной стороне), JPEG. */
export function coverPhotoResized(key: string, width: number): Promise<Buffer> {
  const id = `${key}@${width}`;
  let hit = cache.get(id);
  if (!hit) {
    hit = coverPhotoOriginal(key).then((buf) =>
      sharp(buf).resize(width, width, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 84, mozjpeg: true }).toBuffer(),
    );
    hit.catch(() => cache.delete(id));
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
    cache.set(id, hit);
  }
  return hit;
}

/**
 * Картинка шаблона для рисунка обложки: снимок, а у обложек на ткани и коже — фактура, уже перекрашенная в цвет шаблона
 * (та же формула, что у фильтра в браузере, — materialTint). undefined — рисунку картинка не нужна.
 */
export async function coverImageHref(template: Pick<CoverTemplate, "photo" | "material">, width?: number): Promise<string | undefined> {
  if (template.photo) return coverPhotoDataUrl(template.photo.photo.key, width);
  if (!template.material) return undefined;
  const { luma, offset } = materialTint(template.material);
  const source = width ? await coverPhotoResized(template.material.key, width) : await coverPhotoOriginal(template.material.key);
  const row: [number, number, number] = [...luma];
  const tinted = await sharp(source).recomb([row, row, row]).linear([1, 1, 1], offset.map((o) => o * 255)).jpeg({ quality: 88 }).toBuffer();
  return `data:image/jpeg;base64,${tinted.toString("base64")}`;
}

/** Картинки шаблона (CoverTemplate.assets) — функцией по ключу для рисунка обложки. */
export async function coverAssets(template: Pick<CoverTemplate, "assets">, width?: number): Promise<((key: string) => string) | undefined> {
  if (!template.assets?.length) return undefined;
  const loaded = new Map(await Promise.all(template.assets.map(async (key) => [key, await coverPhotoDataUrl(key, width)] as const)));
  return (key) => loaded.get(key) ?? "";
}

export async function coverPhotoDataUrl(key: string, width?: number) {
  const buf = width ? await coverPhotoResized(key, width) : await coverPhotoOriginal(key);
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}
