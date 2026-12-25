/**
 * Обложки с фото клиента: снимок в настоящих вещах и переплётных приёмах — медальон, дагеротипный футляр,
 * вклейка в углубление на льне и коже, шёлк и ткань Морриса. Нарисованного кодом «золота», скотча и венков здесь нет:
 * только снимки материалов (assets) и тонкие тени, которые дают углубление и толщину.
 */
import type { CoverGeometry, Rect } from "../../formats";
import type { FontKey } from "../../fonts";
import { cloth, faceBleed, n, photoSlot, toneFilter, type ArtContext, type CoverMaterial } from "../svg-kit";
import type { CoverTemplate, CoverTextStyle } from "../types";
import { daguerreotype, locket, velvetPad, type KeepsakeObject } from "./objects";

type Art = CoverTemplate["art"];

// ─── приёмы ─────────────────────────────────────────────────────────────────

const HINGE = 7;
const WRAP = 20;
const rect = (r: Rect, attrs: string) => `<rect x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}" ${attrs}/>`;
const grow = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + d * 2, h: r.h + d * 2 });
const href = (ctx: ArtContext, key: string) => (ctx.assetHref?.(key) ?? `/api/cover-photos/${key}?w=1600`).replace(/&/g, "&amp;");
/** Место в долях крышки. */
const at = (f: Rect, x: number, y: number, w: number, h: number): Rect => ({ x: f.x + f.w * x, y: f.y + f.h * y, w: f.w * w, h: f.h * h });
/** Прямоугольник пропорции ratio (ширина к высоте), вписанный в место и стоящий по его центру. */
function fitIn(r: Rect, ratio: number): Rect {
  const w = Math.min(r.w, r.h * ratio);
  const h = w / ratio;
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}

/** Полосы градиента вдоль сторон: тень или блик без размытия — в 300 dpi оно считается секундами. */
function edges(id: string, r: Rect, d: number, sides: { side: "top" | "left" | "bottom" | "right"; color: string; opacity: number }[]) {
  return sides
    .map(({ side, color, opacity }) => {
      const [x1, y1, x2, y2] = side === "top" ? [0, 0, 0, 1] : side === "left" ? [0, 0, 1, 0] : side === "bottom" ? [0, 1, 0, 0] : [1, 0, 0, 0];
      const box = side === "top" ? { ...r, h: d } : side === "bottom" ? { ...r, y: r.y + r.h - d, h: d } : side === "left" ? { ...r, w: d } : { ...r, x: r.x + r.w - d, w: d };
      return `<linearGradient id="${id}${side}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient>${rect(box, `fill="url(#${id}${side})"`)}`;
    })
    .join("");
}

/** Тень предмета, лежащего на ткани: слои с растущим отступом вместо размытия. */
function restingShadow(d: string, transform: string, spread: number) {
  let out = "";
  for (let i = 7; i >= 1; i--) out += `<path d="${d}" transform="translate(${n(i * 0.16)} ${n(0.5 + i * 0.36)}) ${transform}" fill="#000" fill-opacity="0.075" stroke="#000" stroke-opacity="0.075" stroke-width="${(i * spread).toFixed(4)}" stroke-linejoin="round"/>`;
  return out;
}

/**
 * Вклейка: снимок лежит в тиснёном углублении переплёта. Дно темнее ткани, сверху и слева — тень кромки, снизу и
 * справа — свет на ней; снимок чуть меньше углубления.
 */
function tipIn(ctx: ArtContext, slot: number, r: Rect, opts: { scene?: number; gap?: number; id?: string } = {}) {
  const id = `${ctx.uid}t${opts.id ?? slot}`;
  const well = grow(r, opts.gap ?? 1.3);
  let out = rect(grow(well, 0.35), `fill="none" stroke="#000" stroke-opacity="0.16" stroke-width="0.7"`);
  out += rect(well, `fill="#000" fill-opacity="0.26"`);
  out += `<path d="M${n(well.x)},${n(well.y + well.h + 0.18)} H${n(well.x + well.w + 0.18)} V${n(well.y)}" fill="none" stroke="#FFFFFF" stroke-opacity="0.38" stroke-width="0.3"/>`;
  out += photoSlot(ctx, slot, r, { scene: opts.scene ?? slot });
  out += edges(`${id}i`, well, 2.6, [
    { side: "top", color: "#000000", opacity: 0.42 },
    { side: "left", color: "#000000", opacity: 0.3 },
  ]);
  return out;
}

/** Слепое тиснение рамкой — без краски, только тень и свет на кромке. */
function blindRule(r: Rect, dark = 0.3, light = 0.32) {
  return rect(r, `fill="none" stroke="#000" stroke-opacity="${dark}" stroke-width="0.45"`) + rect({ ...r, x: r.x + 0.4, y: r.y + 0.4 }, `fill="none" stroke="#FFF" stroke-opacity="${light}" stroke-width="0.25"`);
}

/** Паспарту: плотный картон с окном, скос выреза светлый снизу и справа. */
function mat(ctx: ArtContext, slot: number, sheet: Rect, win: Rect, color: string, scene: number) {
  const id = `${ctx.uid}m${slot}`;
  const path = `M${n(sheet.x)},${n(sheet.y)} h${n(sheet.w)} v${n(sheet.h)} h${n(-sheet.w)}Z`;
  let out = restingShadow(path, "", 0.8) + rect(sheet, `fill="${color}"`) + edges(`${id}s`, sheet, 5, [{ side: "bottom", color: "#6B5A3C", opacity: 0.1 }]);
  const bevel = grow(win, 0.9);
  out += rect(bevel, `fill="#FFFFFF"`) + `<path d="M${n(bevel.x)},${n(bevel.y + bevel.h)} V${n(bevel.y)} H${n(bevel.x + bevel.w)} L${n(win.x + win.w)},${n(win.y)} H${n(win.x)} V${n(win.y + win.h)}Z" fill="#CFC6B4"/>`;
  out += photoSlot(ctx, slot, win, { scene });
  return out + edges(`${id}w`, win, 1.8, [{ side: "top", color: "#000000", opacity: 0.28 }, { side: "left", color: "#000000", opacity: 0.18 }]);
}

/** Предмет на переплёте: картинка по контуру, тень под ним и снимок клиента в окне. */
function keepsake(ctx: ArtContext, o: KeepsakeObject, place: Rect, slot: number | null, scene = 0) {
  const r = fitIn(place, o.ratio);
  const id = `${ctx.uid}k${o.key}`;
  const tr = `translate(${n(r.x)} ${n(r.y)}) scale(${r.w.toFixed(3)} ${r.h.toFixed(3)})`;
  let out = restingShadow(o.outline, tr, 0.9 / r.w);
  out += `<clipPath id="${id}"><path d="${o.outline}" transform="${tr}"/></clipPath><g clip-path="url(#${id})"><image id="${id}i" href="${href(ctx, o.key)}" x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}" preserveAspectRatio="none"/></g>`;
  if (slot === null || !o.window) return out;
  const w = o.window;
  const [cx, cy, rx, ry] = [r.x + w.cx * r.w, r.y + w.cy * r.h, w.rx * r.w, w.ry * r.h];
  const oval = `M${n(cx - rx)},${n(cy)} a${n(rx)},${n(ry)} 0 1 0 ${n(rx * 2)},0 a${n(rx)},${n(ry)} 0 1 0 ${n(-rx * 2)},0Z`;
  out += photoSlot(ctx, slot, { x: cx - rx, y: cy - ry, w: rx * 2, h: ry * 2 }, { clip: oval, scene });
  // Кромка оправы отбрасывает тень на снимок сверху; по краю стекла — лёгкое затемнение.
  out += `<radialGradient id="${id}v" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${n(cx)} ${n(cy + ry * 0.03)}) scale(${n(rx * 1.02)} ${n(ry * 1.03)})"><stop offset="0.86" stop-color="#140C06" stop-opacity="0"/><stop offset="1" stop-color="#140C06" stop-opacity="0.5"/></radialGradient><path d="${oval}" fill="url(#${id}v)"/>`;
  return out;
}

/** Ткань картинкой на лице и на обороте: корешок — тоном, поэтому крышки не зеркалят друг друга и узор не двоится у шва. */
function fabric(g: CoverGeometry, ctx: ArtContext, key: string, spine: string) {
  const cover = (r: Rect, left: number, id: string) =>
    `<image id="${ctx.uid}${id}" href="${href(ctx, key)}" x="${n(r.x - left)}" y="${n(r.y - WRAP)}" width="${n(r.w + WRAP + HINGE)}" height="${n(r.h + WRAP * 2)}" preserveAspectRatio="xMidYMid slice"/>`;
  return rect({ x: 0, y: 0, w: g.width, h: g.height }, `fill="${spine}"`) + cover(g.front, HINGE, "ff") + (g.back ? cover(g.back, WRAP, "fb") : "");
}

/** Наклейка с текстом на обороте — бумага на ткани. */
const label = (ctx: ArtContext, r: Rect, color: string, rule: string) =>
  restingShadow(`M${n(r.x)},${n(r.y)} h${n(r.w)} v${n(r.h)} h${n(-r.w)}Z`, "", 0.7) + rect(r, `fill="${color}"`) + rect(grow(r, -2.2), `fill="none" stroke="${rule}" stroke-width="0.3"`);

// ─── шаблоны ────────────────────────────────────────────────────────────────

const caps = (color: string, size = 0.023, tracking = 0.3): CoverTextStyle => ({ font: "montserrat", size, color, weight: 500, upper: true, tracking });

interface Spec {
  id: string;
  samples: string[];
  swatch: string;
  material?: CoverMaterial;
  assets?: string[];
  art: Art;
  textArea: Rect;
  justify?: CoverTemplate["justify"];
  align?: CoverTemplate["align"];
  namesFirst?: boolean;
  font: FontKey;
  title: Omit<CoverTextStyle, "font" | "color"> & { font?: FontKey };
  ink: string;
  soft: string;
  line?: string;
  back?: Partial<CoverTemplate["back"]>;
  spine?: string;
}

const BACK: Rect = { x: 0.17, y: 0.3, w: 0.66, h: 0.38 };

function make(s: Spec): CoverTemplate {
  return {
    id: s.id,
    mood: "photo",
    requiresPhoto: true,
    photoSlots: s.samples.length,
    samples: s.samples,
    swatch: s.swatch,
    material: s.material,
    assets: s.assets,
    art: s.art,
    textArea: s.textArea,
    justify: s.justify ?? "center",
    align: s.align,
    namesFirst: s.namesFirst,
    title: { lineHeight: 1.08, weight: 500, ...s.title, font: s.title.font ?? s.font, color: s.ink },
    subtitle: { font: s.font, size: 0.043, color: s.soft, italic: true },
    names: caps(s.soft),
    ornament: s.line ? { kind: "line", color: s.line } : undefined,
    spine: { color: s.spine ?? s.ink, font: s.font },
    back: { color: s.ink, font: s.font, area: BACK, ...s.back },
  };
}

/** Ткань на всю развёртку, на обороте — слепое тиснение рамкой вокруг текста. */
function bound(material: CoverMaterial, front: (f: Rect, ctx: ArtContext, g: CoverGeometry) => string, light?: number): Art {
  return (g, ctx) => cloth(g, ctx, material) + front(g.front, ctx, g) + (g.back ? blindRule(grow(g.back, -9), light && light > 0.4 ? 0.16 : 0.3, light ?? 0.3) : "");
}

const linen: CoverMaterial = { key: "flax", color: "#D9CCB2" };
const navy: CoverMaterial = { key: "flax", color: "#1F2E48" };
const wine: CoverMaterial = { key: "saddle", color: "#561A22" };
const sage: CoverMaterial = { key: "flax", color: "#7F8C72" };
const brown: CoverMaterial = { key: "saddle", color: "#2E1D14" };
const black: CoverMaterial = { key: "flax", color: "#1A1A1B" };
const clay: CoverMaterial = { key: "flax", color: "#A5523A" };
const ivory: CoverMaterial = { key: "flax", color: "#EFE8DB" };
const slate: CoverMaterial = { key: "flax", color: "#39424A" };

const PAPER = "#F6F0E2";

export const keepsakeTemplates: CoverTemplate[] = [
  make({
    id: "phlinen", samples: ["weddingbeach"], swatch: linen.color, material: linen, font: "cormorant",
    art: bound(linen, (f, ctx) => tipIn(ctx, 0, fitIn(at(f, 0.13, 0.09, 0.74, 0.56), 0.82)), 0.5),
    textArea: { x: 0.1, y: 0.69, w: 0.8, h: 0.24 }, title: { size: 0.112 }, ink: "#3A2C1C", soft: "#5E4B34", line: "#7A6344",
  }),
  make({
    id: "phcase", samples: ["couple"], swatch: brown.color, material: brown, assets: [daguerreotype.key, velvetPad.key], font: "cormorant",
    art: (g, ctx) => cloth(g, ctx, brown) + keepsake(ctx, daguerreotype, at(g.front, 0.12, 0.075, 0.76, 0.62), 0) + (g.back ? keepsake(ctx, velvetPad, at(g.back, 0.08, 0.045, 0.84, 0.81), null) : ""),
    textArea: { x: 0.1, y: 0.735, w: 0.8, h: 0.215 }, title: { size: 0.1 }, ink: "#EBD3A2", soft: "#D2B680", line: "#A98650",
    back: { color: "#FFF6E6", area: { x: 0.3, y: 0.3, w: 0.4, h: 0.28 }, brand: "#D2B680" },
  }),
  make({
    id: "phlocket", samples: ["mamahug"], swatch: "#1C0610", assets: [locket.key, "velvet"], font: "cormorant",
    art: (g, ctx) => fabric(g, ctx, "velvet", "#1C0610") + rect({ x: 0, y: 0, w: g.width, h: g.height }, `fill="#14040A" fill-opacity="0.34"`) + keepsake(ctx, locket, at(g.front, 0.14, 0.035, 0.72, 0.64), 0),
    textArea: { x: 0.1, y: 0.715, w: 0.8, h: 0.225 }, title: { size: 0.108, italic: true }, ink: "#F3DDB4", soft: "#E0C48F", line: "#C49E5E",
  }),
  make({
    id: "phnavy", samples: ["sunsetwalk"], swatch: navy.color, material: navy, font: "cormorant",
    art: bound(navy, (f, ctx) => tipIn(ctx, 0, at(f, 0.09, 0.075, 0.82, 0.44)), 0.16),
    textArea: { x: 0.09, y: 0.57, w: 0.82, h: 0.34 }, title: { size: 0.138 }, ink: "#E6CF9F", soft: "#CDB785", line: "#A88F5C",
  }),
  make({
    id: "phwine", samples: ["weddingstairs"], swatch: wine.color, material: wine, font: "cormorant",
    art: bound(wine, (f, ctx) => blindRule(grow(f, -9), 0.34, 0.16) + tipIn(ctx, 0, fitIn(at(f, 0.18, 0.11, 0.64, 0.5), 0.78)), 0.16),
    textArea: { x: 0.12, y: 0.655, w: 0.76, h: 0.25 }, title: { size: 0.108, italic: true }, ink: "#F0D9AC", soft: "#DDBF86", line: "#B98F54",
  }),
  make({
    id: "phsilk", samples: ["bouquethands"], swatch: "#DCCCB2", assets: ["artsilk"], font: "cormorant",
    art: (g, ctx) => {
      const f = g.front;
      const sheet = at(f, 0.14, 0.1, 0.72, 0.8);
      return fabric(g, ctx, "artsilk", "#7E3340") + mat(ctx, 0, sheet, { x: sheet.x + sheet.w * 0.1, y: sheet.y + sheet.w * 0.1, w: sheet.w * 0.8, h: sheet.h * 0.6 }, "#FBF7EC", 0) + (g.back ? label(ctx, at(g.back, 0.16, 0.3, 0.68, 0.36), "#FBF7EC", "#B98A82") : "");
    },
    textArea: { x: 0.18, y: 0.675, w: 0.64, h: 0.2 }, title: { size: 0.082, italic: true }, ink: "#5E2432", soft: "#7C4650", line: "#B98A82", spine: "#F7E9DC",
    back: { area: { x: 0.22, y: 0.335, w: 0.56, h: 0.29 }, brandPaper: "#FBF7EC" },
  }),
  make({
    id: "phmorris", samples: ["autumnlove"], swatch: "#2F4A4E", assets: ["artmorris"], font: "cormorant",
    art: (g, ctx) => {
      const sheet = at(g.front, 0.12, 0.085, 0.76, 0.83);
      return fabric(g, ctx, "artmorris", "#1D3336") + mat(ctx, 0, sheet, { x: sheet.x + sheet.w * 0.09, y: sheet.y + sheet.w * 0.09, w: sheet.w * 0.82, h: sheet.h * 0.63 }, PAPER, 1) + (g.back ? label(ctx, at(g.back, 0.16, 0.3, 0.68, 0.36), PAPER, "#9A7B4C") : "");
    },
    textArea: { x: 0.16, y: 0.695, w: 0.68, h: 0.2 }, title: { size: 0.086, weight: 600 }, ink: "#1F3437", soft: "#4D5B57", line: "#9A7B4C", spine: "#EADFC6",
    back: { area: { x: 0.22, y: 0.335, w: 0.56, h: 0.29 }, brandPaper: PAPER },
  }),
  make({
    id: "phmaple", samples: ["laughter"], swatch: "#C9A66C", assets: ["artmaplepage"], font: "cormorant",
    art: (g, ctx) => {
      const f = g.front;
      return fabric(g, ctx, "artmaplepage", "#7E2A1C") + tipIn(ctx, 0, at(f, 0.17, 0.27, 0.66, 0.4), { gap: 0.9 });
    },
    textArea: { x: 0.1, y: 0.71, w: 0.8, h: 0.22 }, title: { size: 0.104, weight: 600 }, ink: "#4A1B12", soft: "#5F2D1D", line: "#8E2A1B", spine: "#F6E6C6",
    back: { area: { x: 0.15, y: 0.5, w: 0.7, h: 0.34 }, brand: "#4A1B12" },
  }),
  make({
    id: "phhalf", samples: ["friends"], swatch: clay.color, material: clay, font: "playfair",
    art: (g, ctx) => {
      const f = g.front;
      const p = faceBleed(g, f.y + f.h * 0.69);
      const x = f.x + f.w * 0.17;
      const r = { x, y: p.y, w: p.x + p.w - x, h: p.h };
      // Ткань заходит на лицо у корешка и снизу: у кромки снимка — тень его толщины.
      return cloth(g, ctx, clay) + photoSlot(ctx, 0, r, { scene: 0 }) + edges(`${ctx.uid}hs`, { x: r.x, y: r.y + r.h, w: r.w, h: 1.4 }, 1.4, [{ side: "top", color: "#000000", opacity: 0.4 }]) + rect({ x: r.x - 0.35, y: r.y, w: 0.35, h: r.h + 0.35 }, `fill="#000" fill-opacity="0.3"`) + (g.back ? blindRule(grow(g.back, -9), 0.26, 0.24) : "");
    },
    textArea: { x: 0.17, y: 0.725, w: 0.76, h: 0.22 }, justify: "center", align: "left", title: { size: 0.1, weight: 400, lineHeight: 1.14 }, ink: "#FFF3E6", soft: "#F6D9C4", back: { font: "cormorant" },
  }),
  make({
    id: "phfull", samples: ["couple"], swatch: "#2A2522", material: black, font: "cormorant",
    art: (g, ctx) => {
      const r = faceBleed(g);
      return cloth(g, ctx, black, { side: "back" }) + photoSlot(ctx, 0, r, { scene: 0 }) + edges(`${ctx.uid}fs`, r, r.h * 0.5, [{ side: "bottom", color: "#0C0806", opacity: 0.82 }]) + (g.back ? blindRule(grow(g.back, -9), 0.5, 0.14) : "");
    },
    textArea: { x: 0.09, y: 0.6, w: 0.82, h: 0.33 }, justify: "end", align: "left", title: { size: 0.15, lineHeight: 0.98 }, ink: "#FFFFFF", soft: "#F1E9DF",
  }),
  make({
    id: "phmono", samples: ["mamahug"], swatch: "#5C5C5C", material: black, font: "cormorant",
    art: (g, ctx) => {
      const r = faceBleed(g);
      return `<defs>${toneFilter(`${ctx.uid}bw`, "mono")}</defs>` + cloth(g, ctx, black, { side: "back" }) + photoSlot(ctx, 0, r, { scene: 1, filter: `${ctx.uid}bw` }) + edges(`${ctx.uid}ms`, r, r.h * 0.62, [{ side: "bottom", color: "#000000", opacity: 0.94 }]) + (g.back ? blindRule(grow(g.back, -9), 0.5, 0.14) : "");
    },
    textArea: { x: 0.1, y: 0.68, w: 0.8, h: 0.25 }, justify: "end", title: { size: 0.074, upper: true, tracking: 0.2, lineHeight: 1.2 }, ink: "#FFFFFF", soft: "#E8E8E8",
  }),
  make({
    id: "phpair", samples: ["mamahug", "daddy"], swatch: sage.color, material: sage, font: "cormorant",
    art: bound(sage, (f, ctx) => tipIn(ctx, 0, at(f, 0.1, 0.085, 0.385, 0.53)) + tipIn(ctx, 1, at(f, 0.515, 0.085, 0.385, 0.53))),
    textArea: { x: 0.1, y: 0.665, w: 0.8, h: 0.26 }, title: { size: 0.112, italic: true }, ink: "#FBF7EA", soft: "#F1ECD9", line: "#E3DCC2",
  }),
  make({
    id: "phtrio", samples: ["family", "daddy", "mamahug"], swatch: ivory.color, material: ivory, font: "playfair",
    art: bound(ivory, (f, ctx, g) => {
      const r = faceBleed(g);
      const top = f.y + f.h * 0.14;
      const h = f.h * 0.45;
      const gap = 1.6;
      const w = (r.w - gap * 2) / 3;
      const band = { x: r.x, y: top, w: r.w, h };
      // Полоса снимков утоплена в ткань: тень верхней кромки, свет нижней.
      return rect(grow(band, 1), `fill="#000" fill-opacity="0.2"`) + rect({ x: r.x, y: top + h + 1, w: r.w, h: 0.3 }, `fill="#FFF" fill-opacity="0.7"`) + [0, 1, 2].map((i) => photoSlot(ctx, i, { x: r.x + i * (w + gap), y: top, w, h }, { scene: i })).join("") + edges(`${ctx.uid}tb`, { ...band, y: top - 1 }, 2.4, [{ side: "top", color: "#000000", opacity: 0.34 }]);
    }, 0.7),
    textArea: { x: 0.08, y: 0.64, w: 0.84, h: 0.28 }, title: { size: 0.112, weight: 400, lineHeight: 1.14 }, ink: "#26211C", soft: "#5E554B", line: "#A6957F", back: { font: "cormorant" },
  }),
  make({
    id: "phfour", samples: ["couple", "family", "friends", "sunsetwalk"], swatch: slate.color, material: slate, font: "cormorant",
    art: (g, ctx) => {
      const r = faceBleed(g);
      const f = g.front;
      const gap = 1.2;
      const [mx, my] = [f.x + f.w / 2, f.y + f.h / 2];
      const cell = (i: number): Rect => ({
        x: i % 2 ? mx + gap / 2 : r.x,
        y: i < 2 ? r.y : my + gap / 2,
        w: i % 2 ? r.x + r.w - mx - gap / 2 : mx - gap / 2 - r.x,
        h: i < 2 ? my - gap / 2 - r.y : r.y + r.h - my - gap / 2,
      });
      return cloth(g, ctx, slate) + rect(r, `fill="#FFFFFF"`) + [0, 1, 2, 3].map((i) => photoSlot(ctx, i, cell(i), { scene: i })).join("") + label(ctx, at(f, 0.15, 0.355, 0.7, 0.29), PAPER, "#A08D68") + (g.back ? blindRule(grow(g.back, -9), 0.34, 0.18) : "");
    },
    textArea: { x: 0.2, y: 0.38, w: 0.6, h: 0.24 }, title: { size: 0.088, weight: 600 }, ink: "#2A2F33", soft: "#5A5F60", line: "#A08D68", spine: "#EFE8D8",
    back: { color: "#EFE8D8" },
  }),
  make({
    id: "phsix", samples: ["couple", "family", "autumnlove", "daddy", "mamahug", "weddingbeach"], swatch: slate.color, material: slate, font: "cormorant",
    art: bound(slate, (f, ctx) => {
      const [W, H, gx] = [f.w * 0.82, f.h * 0.56, 4.6];
      const w = (W - gx * 2) / 3;
      const h = (H - gx) / 2;
      return Array.from({ length: 6 }, (_, i) => tipIn(ctx, i, { x: f.x + f.w * 0.09 + (i % 3) * (w + gx), y: f.y + f.h * 0.08 + Math.floor(i / 3) * (h + gx), w, h }, { gap: 0.9 })).join("");
    }, 0.18),
    textArea: { x: 0.09, y: 0.69, w: 0.82, h: 0.24 }, title: { size: 0.108 }, ink: "#F3EBDA", soft: "#D8CFBC", line: "#B3A78E",
  }),
];
