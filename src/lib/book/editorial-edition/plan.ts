import type { Rect } from "../formats";
import type { Shape } from "../interior-art";
import type { EditorialProfile, Motif } from "./types";

type Page = { widthMm: number; heightMm: number };
export type FolioRole = "title" | "photos" | "toc";
const titleLayouts = { stack: "bottom", folio: "left", imprint: "left", dedication: "center" } as const;
export const titleLayout = (p: EditorialProfile) => titleLayouts[p.title.layout];
export const tocAlign = (p: EditorialProfile) => p.toc.layout === "program" || p.toc.layout === "folio" ? "center" as const : "left" as const;
export const tocLeader = (p: EditorialProfile) => p.toc.layout === "register" || p.toc.layout === "program" ? "solid" as const : "dotted" as const;
// Nonnumeric user data never enters a draw command. Edition artwork has a 100 × 100 viewBox.
const r = (x: number) => Number(x.toFixed(4));
function mark(parts: Motif, x: number, y: number, size: number): Shape[] {
  return parts.map(({ d, fill, stroke, strokeWidth }) => ({
    kind: "path", d, fill: fill === "none" ? undefined : fill,
    stroke: stroke === "none" ? undefined : stroke,
    width: strokeWidth, transform: `translate(${r(x)} ${r(y)}) scale(${r(size / 100)})`,
  }));
}
function rule(x: number, y: number, x2: number, y2: number, color: string, weight = .24): Shape {
  return { kind: "path", d: `M${r(x)},${r(y)} L${r(x2)},${r(y2)}`, stroke: color, width: weight };
}

/**
 * Где стоит орнамент внизу оглавления или фотостраницы (мм от верхнего левого угла обреза; null — орнамента нет):
 * колонцифра уходит с его места. Ту же точку рисует folioArtwork.
 */
export function folioMark(profile: EditorialProfile, role: Exclude<FolioRole, "title">, format: Page, occupied: readonly Rect[] = []): Rect | null {
  const w = format.widthMm, h = format.heightMm;
  const side = w * .115, edge = 4.2, cx = w / 2;
  if (role === "toc") {
    const { layout } = profile.toc;
    const size = Math.min(w * .088, h * .069);
    const x = layout === "index" ? w - side - size : layout === "register" ? side : cx - size / 2;
    return { x, y: h - edge - size, w: size, h: size };
  }
  const { layout } = profile.photos;
  const first = occupied.length ? Math.min(...occupied.map((a) => a.y)) : h * .24;
  const last = occupied.length ? Math.max(...occupied.map((a) => a.y + a.h)) : h * .74;
  const above = first - edge - 5, below = h - last - edge - 5;
  const top = above > below, strip = Math.max(above, below);
  if (strip < 6) return null;
  const size = Math.min(w * .20, h * .15, strip);
  const x = layout === "gallery" ? w - side - size : layout === "album" ? side : cx - size / 2;
  const y = top ? edge + (above - size) / 2 : h - edge - size - (below - size) / 2;
  return { x, y, w: size, h: size };
}

/** Trim-relative, millimetres; bleed is applied by the PDF adapter exactly once.
 * All artwork is out of flow. Never infer a row, a page number, or a photo place here.
 * A full-bleed image bypasses this function in both renderers.
 */
export function folioArtwork(profile: EditorialProfile, role: FolioRole, format: Page, occupied: readonly Rect[] = []): Shape[] {
  const w = format.widthMm, h = format.heightMm, { accent, soft } = profile.palette;
  const side = w * .115, cx = w / 2;
  if (role === "title") {
    const { layout, ornament } = profile.title;
    const size = Math.min(w * .306, h * .242);
    // Stack deliberately leaves the author line at the top, title at the foot. Other
    // title blocks begin below the plate (DISPLAY_TOP.title = .32 of the type area).
    const x = layout === "imprint" ? w - side - size : layout === "folio" ? side : cx - size / 2;
    const y = layout === "stack" ? h * .17 : h * .037;
    const base = mark(ornament, x, y, size);
    if (layout === "stack") return [...base, rule(side, y + size + 3, w - side, y + size + 3, soft)];
    if (layout === "folio") return [...base, rule(side, y + size + 2, side + size * .56, y + size + 2, accent, .38)];
    if (layout === "imprint") return [...base, rule(side, y + size * .48, x - 5, y + size * .48, soft)];
    return base;
  }
  if (role === "toc") {
    const { layout, ornament } = profile.toc;
    const { x, y, w: size } = folioMark(profile, "toc", format)!;
    const mid = y + size / 2;
    const base = mark(ornament, x, y, size);
    // A second editorial register at the head distinguishes the TOC before the
    // reader reaches the foot. Both bands stay outside the type area.
    const head = h * .046;
    if (layout === "register") {
      base.push(rule(side, head, w - side, head, soft), rule(side, head, side + w * .16, head, accent, .72));
    } else if (layout === "folio") {
      base.push(rule(side, head, cx - w * .10, head, soft), rule(cx + w * .10, head, w - side, head, soft),
        rule(cx - w * .035, head, cx + w * .035, head, accent, .36));
    } else if (layout === "program") {
      base.push(rule(side, head, w - side, head, accent, .24), rule(side + w * .065, head + 1.35, w - side - w * .065, head + 1.35, soft));
    } else {
      base.push(rule(side, head, w - side, head, soft));
      for (let j = 0; j < 5; j++) base.push(rule(w - side - j * 2.5, head - 1.5, w - side - j * 2.5, head + .6, accent, .34));
    }
    if (layout === "register") return [...base, rule(x + size + 3, mid, w - side, mid, soft)];
    if (layout === "index") return [...base, rule(side, mid, x - 3, mid, soft)];
    const stroke = layout === "program" ? accent : soft;
    return [...base, rule(side, mid, x - 4, mid, stroke), rule(x + size + 4, mid, w - side, mid, stroke)];
  }
  // Existing crop, frame and caption layout is authoritative. Pick the larger
  // wholly vacant strip, keeping 5 mm clear of the nearest occupied rectangle.
  const { layout, ornament } = profile.photos;
  const at = folioMark(profile, "photos", format, occupied);
  if (!at) return [];
  const { x, y, w: size } = at;
  const mid = y + size / 2, parts = mark(ornament, x, y, size);
  if (layout === "album") return [...parts, rule(x + size + 4, mid, w - side, mid, soft)];
  if (layout === "gallery") return [...parts, rule(side, mid, x - 4, mid, soft)];
  if (layout === "diptych") return [...parts, rule(side, mid, x - 4, mid, soft), rule(x + size + 4, mid, w - side, mid, soft)];
  // Sprocket/registration rules lie in the same reserved strip as the colophon.
  for (let px = side; px < w - side; px += 3.5) {
    if (px > x - 4 && px < x + size + 4) continue;
    parts.push(rule(px, mid - .75, px, mid + .75, accent, .35));
  }
  return parts;
}

/** Native shared photo slots already include the author crop; these boxes are only obstructions. */
export function occupiedPhotoBoxes(cells: readonly { img: Rect; caption: { box: Rect } | null }[]): Rect[] {
  return cells.flatMap((cell) => cell.caption ? [cell.img, cell.caption.box] : [cell.img]);
}

// Mount the print, never the pixels: frame/caption rectangles come from photoPagePlan.
// Shapes sit behind the image. No clipping, fill focus, order or picture geometry is rewritten.
export function folioPhotoMounts(p: EditorialProfile, cells: readonly { img: Rect; caption: { box: Rect } | null }[]): Shape[] {
  const { accent, soft, ground } = p.palette;
  const parts: Shape[] = [];
  for (const { img: { x, y, w, h }, caption } of cells) {
    const pad = Math.min(1.15, w * .018, h * .018);
    const left = x-pad, top = y-pad, right = x+w+pad, bottom = y+h+pad;
    const shape: Shape = {kind:"rect", x:left, y:top, w:w+pad*2, h:h+pad*2, fill:ground, stroke:soft, width:.27};
    if (p.photos.layout === "album") {
      const foot = Math.max(bottom, caption ? caption.box.y + caption.box.h : bottom);
      parts.push({...shape,h:foot-top+pad},rule(left,top,right,top,accent,.25));
    } else if (p.photos.layout === "gallery") {
      parts.push(shape,rule(left,bottom+pad*.6,right,bottom+pad*.6,accent,.25));
    } else if (p.photos.layout === "diptych") {
      const arm = Math.min(w,h)*.09;
      parts.push(rule(left+arm,top,left,top,accent),rule(left,top,left,top+arm,accent),
        rule(right-arm,bottom,right,bottom,accent),rule(right,bottom,right,bottom-arm,accent));
    } else {
      parts.push({...shape,stroke:accent,width:.33});
      const n = Math.min(40,Math.floor(w/4));
      for(let i=0;i<n;i+=1) {
        const px=x+(i+.5)*w/n;
        parts.push(rule(px,top-.75,px,top,accent,.25),rule(px,bottom,px,bottom+.75,accent,.25));
      }
    }
  }
  return parts;
}
