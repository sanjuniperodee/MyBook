import { createHash } from "node:crypto";
import { coverPhotoIds, getCoverTemplate } from "./covers";
import { BACK_PHOTO_SLOTS, BACK_TEXT_MAX, backPhotoIds, DEFAULT_BACK_LAYOUT, isBackLayout, resolveBackLayout } from "./cover-back";
import { parseCoverBack } from "./cover-design/parse";
import { frameKey, parseFrames } from "./photo-frame";
import { printableText } from "./printable";

/**
 * Версия и адрес картинки обложки — чистые функции без рисования: адрес с версией отдают ответы API (оба HTTP-процесса,
 * ADR 0014), версия — ключ хранилища и ETag картинки (src/server/cover-image.ts).
 */

/** Ширины картинки обложки: миниатюра полки и крупная обложка (экраны @3x). */
export const COVER_IMAGE_WIDTHS = [240, 480, 900] as const;
export type CoverImageWidth = (typeof COVER_IMAGE_WIDTHS)[number];

export type CoverBook = {
  id: string;
  language: string;
  photoFrames: unknown;
  coverTemplate: string;
  coverDesign: unknown;
  coverLines?: boolean | null;
  coverPhotoId: string | null;
  coverPhotoExtra?: string[] | null;
  title: string;
  subtitle: string;
  format: string;
  theme: string;
  authorName: string;
  recipientName: string;
  hideRecipientOnCover: boolean;
  namesOnCover?: string | null;
  // Оборот (side: "back"): вариант, текст, фото, своё оформление, год праздника.
  backText?: string;
  backLayout?: string;
  backPhotoId?: string | null;
  backPhotoExtra?: string[] | null;
  coverBack?: unknown;
  occasionDate?: string | null;
};

/** Что рисовать: лицо книги как есть, лицо с другим шаблоном (предпросмотр выбора, в книгу не пишется) или оборот. */
export interface CoverImageOptions {
  template?: string;
  /** spread — вся развёртка с корешком под pages страниц (3D-книга); ширина картинки — ширина лица в ней. */
  side?: "front" | "back" | "spread";
  pages?: number;
}

// Keep the external 12-hex version shape while separating all pre-fix immutable entries.
const COVER_CACHE_SCHEMA = 2;

function slotFrames(raw: unknown, side: "cover" | "back", ids: readonly (string | null)[]) {
  const frames = parseFrames(raw);
  return ids.map((id, i) => id ? frames[frameKey(side, i)] ?? null : null);
}

/** Версия картинки: язык книги, данные обложки и именно те кадры, которые читает печатный шаблон. */
export function coverImageVersion(b: CoverBook): string {
  const template = getCoverTemplate(b.coverTemplate, b.coverLines ?? true);
  const visible = [
    COVER_CACHE_SCHEMA, b.coverTemplate, template.rev ?? null, b.language, b.coverDesign, b.coverLines ?? null,
    b.coverPhotoId, b.coverPhotoExtra ?? null, slotFrames(b.photoFrames, "cover", coverPhotoIds(b)),
    b.title, b.subtitle, b.format, b.theme, b.authorName, b.recipientName, b.hideRecipientOnCover,
    b.namesOnCover ?? null, process.env.COVER_ART_VERSION ?? "",
  ];
  return createHash("sha1").update(JSON.stringify(visible)).digest("hex").slice(0, 12);
}

/** Оборот/развёртка зависят также от кадров оборота и года, когда он печатается рядом с именами. */
export function coverBackVersion(b: CoverBook): string {
  const ids = backPhotoIds({ backPhotoId: b.backPhotoId ?? null, backPhotoExtra: b.backPhotoExtra });
  const text = printableText(b.backText ?? "").trim().slice(0, BACK_TEXT_MAX);
  const layout = resolveBackLayout(isBackLayout(b.backLayout) ? b.backLayout : DEFAULT_BACK_LAYOUT, text, ids.length);
  const layered = !!parseCoverBack(b.coverBack)?.layers;
  const frames = layered ? [] : slotFrames(b.photoFrames, "back", ids.slice(0, BACK_PHOTO_SLOTS[layout] ?? 0));
  const showsYear = !layered && (layout === "minimal" || (!text && (layout === "fullPhoto" || layout === "polaroids")));
  const year = showsYear ? (b.occasionDate ? Number(b.occasionDate.slice(0, 4)) : new Date().getFullYear()) : null;
  const visible = [b.backLayout ?? null, b.backText ?? null, b.backPhotoId ?? null, b.backPhotoExtra ?? null, b.coverBack ?? null, frames, year, coverImageVersion(b)];
  return createHash("sha1").update(JSON.stringify(visible)).digest("hex").slice(0, 12);
}

/** Версия картинки по тому, что рисуется: лицо, лицо с другим шаблоном или оборот (ключ хранилища и ETag). */
export const coverVersion = (b: CoverBook, o: CoverImageOptions) =>
  o.side === "spread" ? `spread-${o.pages ?? 0}-${coverBackVersion(b)}` : (o.side === "back" ? `back-${coverBackVersion(b)}` : o.template ? `t-${o.template}-${coverImageVersion({ ...b, coverTemplate: o.template, coverDesign: null })}` : coverImageVersion(b));

/** Адрес картинки обложки для ответов API: версия в адресе — кэш не устаревает. */
export const coverImagePath = (b: CoverBook, width: CoverImageWidth) => `/api/books/${b.id}/cover-image?w=${width}&v=${coverImageVersion(b)}`;

/** Адрес картинки оборота (ширину ?w= подставляет клиент): версия оборота в адресе. */
export const coverBackImagePath = (b: CoverBook) => `/api/books/${b.id}/cover-image?side=back&v=${coverBackVersion(b)}`;

/** Existing back/editor URLs may carry the bare back revision (the rest of their request URL already names side/pages). */
export function versionedCoverRequest(queryVersion: string | null, version: string, o: CoverImageOptions): boolean {
  if (queryVersion === version) return true;
  return (o.side === "back" || o.side === "spread") && version.slice(version.lastIndexOf("-") + 1) === queryVersion;
}
