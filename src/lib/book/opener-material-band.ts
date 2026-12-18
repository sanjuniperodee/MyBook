import type { BookFormat } from "./formats";
import type { InteriorDesign } from "./interiors/types";

/** Shared trim geometry. The image has already been painted to the paper tone below the band. */
export function openerMaterialBand(
  band: InteriorDesign["opener"]["materialBand"],
  format: Pick<BookFormat, "id" | "widthMm" | "heightMm">,
  usesPhoto: boolean,
) {
  if (!band || usesPhoto) return undefined;
  return {
    src: format.id === "square" ? band.square : band.a5,
    x: -format.widthMm * band.bleedX,
    y: -format.heightMm * band.bleedY,
    w: format.widthMm * (1 + 2 * band.bleedX),
    h: format.heightMm * (band.endY + band.bleedY),
  };
}
