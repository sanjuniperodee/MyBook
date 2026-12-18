/** Opt-in print and browser proof. No saved or listed catalogue record points to it. */
import { terrazzo } from "../covers/classic/terrazzo";
import { bg, n } from "../covers/svg-kit";
import type { CoverTemplate } from "../covers/types";
import { editorial } from "../interiors/collection/editorial";
import type { InteriorDesign } from "../interiors/types";
import {
  HONED_CHAPTER_A5, HONED_CHAPTER_SQUARE, HONED_COVER_A5, HONED_COVER_SQUARE, HONED_OVERSCAN,
} from "./terrazzo-honed-plates";

const [bleedX, bleedY] = HONED_OVERSCAN;

export const honedCover: CoverTemplate = {
  ...terrazzo,
  id: "terrazzohonedproof",
  hidden: true,
  name: { ru: "Терраццо · Каменный срез", kk: "Терраццо · Тас қиындысы" },
  swatch: "#EFE7D8",
  texture: undefined,
  art: (g, { uid }) => {
    const f = g.front;
    const x = n(f.x + n(-f.w * bleedX)), y = n(f.y + n(-f.h * bleedY));
    const w = n(f.w * (1 + 2 * bleedX)), h = n(f.h * (1 + 2 * bleedY));
    const jpeg = f.w / f.h > .89 ? HONED_COVER_SQUARE : HONED_COVER_A5;
    const image = `<image x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" xlink:href="${jpeg}"/>`;
    if (!g.spine) return bg(g, "#EFE7D8") + image;
    // Keep the setting side warm and quiet: the mineral seam finishes in the hinge.
    const hingeStart = n(g.spine.x + g.spine.w), clip = `${uid}honed-hinge`;
    return bg(g, "#EFE7D8") + `<defs><clipPath id="${clip}"><rect x="${hingeStart}" width="${n(g.width - hingeStart)}" height="${n(g.height)}"/></clipPath></defs><g clip-path="url(#${clip})">${image}</g>`;
  },
  align: "left",
  justify: "center",
  textArea: { x: .118, y: .128, w: .758, h: .385 },
  title: { font: "playfair", size: .108, color: "#292822", lineHeight: 1.13 },
  subtitle: { font: "lora", size: .037, color: "#5B4D42", italic: true },
  names: { font: "montserrat", size: .0235, color: "#4F4F45", weight: 600, upper: true, tracking: .135 },
  ornament: undefined,
  spine: { color: "#3F382C", font: "playfair" },
  back: { color: "#3F382C", font: "lora" },
};

export const honedInterior: InteriorDesign = {
  ...editorial,
  // Match the editorial ordinary pages exactly: only the private spread runner opts in.
  opener: {
    ...editorial.opener,
    top: .293,
    numeral: { ...editorial.opener.numeral!, size: 50 },
    materialBand: { a5: HONED_CHAPTER_A5, square: HONED_CHAPTER_SQUARE, bleedX, bleedY, endY: .30 },
    fill: { ...editorial.palette, paper: "#FAF6ED", accent: "#8F472F" },
  },
};
