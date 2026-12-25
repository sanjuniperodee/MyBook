/**
 * Шаблоны обложек. Графика генерируется в SVG (единицы — миллиметры), поэтому одна и та же
 * функция рисует и превью на сайте, и развёртку для типографии в 300 dpi.
 * Текст (название, имена) накладывается поверх: HTML на сайте и векторный текст в PDF.
 */
import { approvedDesignEditions, availableDesignEditions } from "../approved-design-editions";
import { isEditionCover } from "../design-edition-ids";
import { activeCustomCovers, customCover } from "../cover-registry";
import type { CoverGeometry, Rect } from "../formats";
import { classicTemplates } from "./classic";
import { clientPhotoTemplates } from "./client-photo";
import { collectionTemplates } from "./collection";
import { keepsakeTemplates } from "./keepsake";
import { masterTemplates } from "./masters";
import { photoCollection } from "./photo";
import { withoutLines } from "./lines";
import { APPROVED_DESIGNS_V1, canChooseOpenLetter, OPEN_LETTER_COVER, type DesignEdition } from "./openletter-rollout";
import { grainFilter, linenFilter, n, type ArtContext } from "./svg-kit";
import type { CoverTemplate } from "./types";

export type { ArtContext } from "./svg-kit";
export { stripLines, withoutLines } from "./lines";
export { coverMoods, type CoverMood, type CoverTemplate, type CoverTextContent, type CoverTextStyle } from "./types";

const builtIn = [...classicTemplates, ...collectionTemplates, ...photoCollection, ...masterTemplates, ...keepsakeTemplates, ...clientPhotoTemplates, ...approvedDesignEditions.map((e) => e.cover)];
const byId: Record<string, CoverTemplate> = Object.fromEntries(builtIn.map((t) => [t.id, t]));

/**
 * Рисованные кодом обложки, у которых есть замена — на снимке, на музейной работе (masters) или, у прежних обложек с фото
 * клиента, в настоящих вещах и переплётах (keepsake): из выбора убраны, но книги с ними
 * по-прежнему открываются и печатаются как раньше.
 */
const retired = new Set(["blossom", "sage", "terracotta", "noir", "hearts", "ocean", "terrazzo", "script", "tulips", "mountains", "oyu", "constellation", "linen", "sunrise", "midnight", "herbarium", "deco", "leather", "letter", "lemons", "photo", ...clientPhotoTemplates.map((t) => t.id)]);
for (const id of retired) byId[id] = { ...byId[id], hidden: true };

/** Все встроенные обложки, включая убранные из выбора. */
export const allCoverTemplates: CoverTemplate[] = builtIn.map((t) => byId[t.id]);

/**
 * Встроенные обложки в порядке выбора: сначала на музейных работах и готовых снимках (чередуем
 * настроения), затем с фото клиента (keepsake).
 */
export const coverTemplates: CoverTemplate[] = [
  "artmagnolia", "peony", "artlilies", "sakura", "artmorris", "alatau", "artfern", "artpoppy", "artwave", "artmist", "artvelvet", "artmaple", "artbay", "tenderness", "velvet", "eucalyptus", "milkyway", "flax", "roses", "clouds", "saddle", "lavender",
  "dusk", "marble", "bouquet", "mist", "lights", "dried", "peaks", "party", "postcards", "meadow", "surf", "autumn", "steppe", "mint",
  ...keepsakeTemplates.map((t) => t.id),
].map((id) => byId[id]);

/** Что видит клиент в выборе: опубликованные шаблоны из CRM, затем встроенные. */
export function pickerCovers(edition?: DesignEdition): CoverTemplate[] {
  const custom = activeCustomCovers();
  const base = custom.length ? [...custom, ...coverTemplates] : coverTemplates;
  // Discovery is scoped; used-but-hidden identities still resolve in persisted books and print.
  const letter = canChooseOpenLetter(edition) && !customCover(OPEN_LETTER_COVER);
  if (edition !== APPROVED_DESIGNS_V1 && !letter) return base;
  return [
    ...(edition === APPROVED_DESIGNS_V1 ? availableDesignEditions().map(({ cover }) => ({ ...cover, hidden: false })) : []),
    ...base.flatMap((t) => letter && t.id === "postcards" && !t.custom ? [t, byId[OPEN_LETTER_COVER]] : [t]),
  ];
}

/** Сколько фото клиента нужно обложке: 0 — обложка без фото клиента. */
export function coverPhotoSlots(template: CoverTemplate) {
  return template.requiresPhoto ? Math.max(1, template.photoSlots ?? 1) : 0;
}

/** Фото лицевой стороны по местам шаблона: основное (coverPhotoId) и остальные; пустое место — null. */
export function coverPhotoIds(book: { coverTemplate: string; coverPhotoId: string | null; coverPhotoExtra?: string[] | null }): (string | null)[] {
  const slots = coverPhotoSlots(getCoverTemplate(book.coverTemplate));
  const ids = [book.coverPhotoId, ...(book.coverPhotoExtra ?? [])];
  return Array.from({ length: slots }, (_, i) => ids[i] ?? null);
}

/** Сколько обложек показывать в выборе сразу (выбранная — всегда среди них), остальные — по «Показать все». Сайт и приложение. */
export const PICKER_SHOWN = 12;

/** Шаблон по id; lines = false — без декоративных линий (books.cover_lines): тот же объект на каждый вызов. */
export function getCoverTemplate(id: string, lines = true): CoverTemplate {
  const template = (isEditionCover(id) ? customCover(id) : undefined) ?? (Object.hasOwn(byId, id) ? byId[id] : customCover(id)) ?? byId.linen;
  return lines ? template : withoutLines(template);
}

/** Шаблон существует (встроенный — даже убранный из выбора — или из CRM). */
export function isKnownCover(id: string): boolean {
  return Object.hasOwn(byId, id) || !!customCover(id);
}

/** Название обложки на языке страницы: встроенные — из словаря, из CRM — своё. */
export function coverLabel(template: CoverTemplate, names: Record<string, string>, locale: string): string {
  const own = template.name?.[locale as "ru" | "kk"] ?? template.name?.ru;
  return (template.custom && isEditionCover(template.id) ? own : undefined) ?? names[template.id] ?? own ?? template.id;
}

/**
 * Задняя крышка повторяет композицию лица — плашку, рамку, марку: тот же рисунок, построенный так,
 * будто лицо — это задняя крышка, и обрезанный по ней. Узоры во весь холст совпадают и стыкуются
 * без шва, а свои рисунки задней крышки шаблона этим слоем закрываются.
 */
function backMirror(template: CoverTemplate, g: CoverGeometry, ctx: ArtContext): string {
  if (!g.back || !template.back.mirror) return "";
  const b = g.back;
  const id = `${ctx.uid}bk`;
  const art = template.art({ width: g.width, height: g.height, front: b }, { uid: id, layer: "decor" });
  return `<clipPath id="${id}c"><rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}"/></clipPath><g clip-path="url(#${id}c)">${art}</g>`;
}

export function renderCoverSvg(
  template: CoverTemplate,
  g: CoverGeometry,
  ctx: ArtContext,
  /** plainBack — оборот без повтора композиции лица (под карточками «Полароидов»). */
  opts: { pxPerMm?: number; noTexture?: boolean; plainBack?: boolean } = {},
): string {
  let texture = "";
  if (template.texture && !opts.noTexture) {
    const id = `${ctx.uid}tx`;
    const filter = template.texture.kind === "linen" ? linenFilter(id) : grainFilter(id);
    texture = `<defs>${filter}</defs><rect x="0" y="0" width="${n(g.width)}" height="${n(g.height)}" filter="url(#${id})" opacity="${template.texture.opacity}"/>`;
  }
  const size = opts.pxPerMm
    ? ` width="${Math.round(g.width * opts.pxPerMm)}" height="${Math.round(g.height * opts.pxPerMm)}"`
    : ` preserveAspectRatio="xMidYMid slice"`;
  // Пустые места под фото — снимками-примерами, если вызывающий умеет их загрузить (sampleHref).
  const art = template.samples && ctx.sampleHref && !ctx.samples ? { ...ctx, samples: template.samples.map(ctx.sampleHref) } : ctx;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${n(g.width)} ${n(g.height)}"${size}>${template.art(g, art)}${opts.plainBack ? "" : backMirror(template, g, ctx)}${texture}</svg>`;
}

/**
 * Обрезает развёртку обложки до нужной стороны, чтобы браузер растрировал только её.
 * Фильтры фактуры заданы как «100% области просмотра» — после обрезки это размер стороны, а не развёртки,
 * и фактура пропадает на куске справа и снизу, поэтому размер области фильтра задаётся явно.
 */
export function cropSvg(svg: string, r: Rect, spread: { w: number; h: number }) {
  return svg
    .replace(/viewBox="[^"]*"/, `viewBox="${r.x} ${r.y} ${r.w} ${r.h}"`)
    .replace(/preserveAspectRatio="[^"]*"/, 'preserveAspectRatio="none"')
    .replace(/(<filter [^>]*?)width="100%" height="100%"/g, `$1width="${spread.w}" height="${spread.h}"`);
}

