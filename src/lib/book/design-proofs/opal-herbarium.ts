/** Isolated optical-botanical concept. Kept out of the customer catalog and enabled only in the local proof harness. */
import { opalHerbariumReviewAssets } from "./opal-herbarium-assets";
import type { Rect } from "../formats";
import { herbarium } from "../covers/collection/herbarium";
import { n } from "../covers/svg-kit";
import type { CoverTemplate } from "../covers/types";
import type { InteriorDesign } from "../interiors/types";

type Props = Readonly<{ front: string; opener: string; spine: string }>;
const localJpeg = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
let art: Props | undefined;
export function setOpalHerbariumProof(assets?: Props) {
  if (assets && ![assets.front, assets.opener, assets.spine].every((src) => localJpeg.test(src)))
    throw new TypeError("The proof requires three embedded local JPEGs");
  art = assets ? { ...assets } : undefined;
}

function buildOpalCover(assets: () => Props | undefined): CoverTemplate {
  return {
  ...herbarium,
  id: "opalherbariumproof",
  swatch: "#EDF3F1",
  texture: undefined,
  align: "left",
  justify: "center",
  textArea: { x: 0.09, y: 0.384, w: 0.435, h: 0.268 },
  title: { font: "lora", size: 0.083, color: "#202923", weight: 400, lineHeight: 1.03 },
  subtitle: { font: "montserrat", size: 0.031, color: "#384840", weight: 500 },
  names: { font: "montserrat", size: 0.026, color: "#4c5c54", weight: 500, tracking: 0.08 },
  spine: { font: "lora", color: "#343F39" },
  back: { font: "lora", color: "#273833", area: { x: 0.13, y: 0.56, w: 0.72, h: 0.32 } },
  art(g, { uid }) {
    const art = assets();
    if (!art) return herbarium.art(g, { uid });
    const f = g.front,
      b = g.back;
    const wrap = f.y;
    const x = f.x,
      y = f.y,
      w = f.w,
      h = f.h;
    const id = uid + "OpalBotany";
    // On the wider board the specimen keeps its proportions and hugs the fore-edge;
    // the left quiet field grows with the title rather than stretching the leaves.
    const width = Math.min(w, (h * 1024) / 1536);
    const photoX = x + w - width;
    const spineWidth = photoX + 0.6;
    const sample = `<image x="0" y="${n(y - wrap * 0.03)}" width="${n(spineWidth)}" height="${n(h + wrap * 0.06)}" preserveAspectRatio="none" href="${art.spine}"/>`;
    const foreground = `<image x="${n(photoX)}" y="${n(y - wrap * 0.03)}" width="${n(width + Math.min(w * 0.018, wrap))}" height="${n(h + wrap * 0.06)}" preserveAspectRatio="none" href="${art.front}"/>`;
    const rear = b
      ? `<defs><clipPath id="${id}Back"><rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h * 0.46)}"/></clipPath></defs>` +
        `<image x="${n(b.x + b.w * 0.166)}" y="${n(b.y)}" width="${n(b.w * 0.834)}" height="${n(b.h * 0.463)}" preserveAspectRatio="xMaxYMin slice" href="${art.opener}" clip-path="url(#${id}Back)"/>`
      : "";
    return `<rect width="${n(g.width)}" height="${n(g.height)}" fill="#EDF3F1"/>${sample}${foreground}${rear}`;
  },
  };
}

export const opalCoverProof = buildOpalCover(() => art);
export const opalEditionCover = buildOpalCover(() => opalHerbariumReviewAssets);

export function opalInteriorProof(source: InteriorDesign): InteriorDesign {
  return {
    ...source,
    opener: {
      ...source.opener,
      art: "herbarium-opal",
      align: "left",
      top: 0.47,
      titleSize: 29,
      vignette: false,
      kicker: { font: "montserrat", weight: 500, size: 7, tracking: 0.28, upper: true },
    },
    // Chapter display shifts to the new editorial alignment; regular closing and title pages retain their former faces.
  };
}

export function opalPlate(artName: string | undefined, pageWidth: number, flowTop: number, customerPhoto: boolean) {
  const assets = artName === "herbarium-opal-edition" ? opalHerbariumReviewAssets : artName === "herbarium-opal" ? art : undefined;
  if (!assets || customerPhoto) return null;
  const h = Math.min(((pageWidth + 3) * 2) / 3, flowTop - 9);
  const w = h * 1.5;
  if (h < 30) return null;
  // Start at the real print bleed; a subject crop on the top and fore-edge only. The almost-white bottom of the
  // original artwork flows into the untouched page. No box, rails or forced crop on customer photography.
  const rect: Rect = { x: pageWidth + 3 - w, y: -3, w, h };
  return { href: assets.opener, rect };
}
