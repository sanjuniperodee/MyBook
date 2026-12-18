/** "Письмо · До прочтения"; client galleries enable it only after coordinated rollout. */
import { letter } from "./letter";
import { n } from "../svg-kit";
import type { CoverTemplate } from "../types";
import { openLetterFront, openLetterOpener, openLetterSpine } from "./openletter-assets";

export const openLetterCover: CoverTemplate = {
  ...letter,
  id: "openletter",
  align: "left",
  justify: "start",
  texture: undefined,
  swatch: "#E9E6F1",
  textArea: { x: 0.105, y: 0.146, w: 0.762, h: 0.285 },
  title: { ...letter.title, size: 0.092, color: "#1C2A40", italic: false, lineHeight: 1.035 },
  subtitle: { font: "montserrat", size: 0.031, color: "#4D5870", weight: 500 },
  names: { font: "caveat", size: 0.064, color: "#8E293D", weight: 500 },
  spine: { font: "playfair", color: "#26364C" },
  back: { font: "playfair", color: "#1C2A40", area: { x: 0.12, y: 0.19, w: 0.69, h: 0.46 } },
  art(g) {
    const f = g.front,
      b = g.back;
    const extendRight = Math.min((g.width - f.x - f.w) * 0.18, f.w * 0.03),
      bottom = Math.min((g.height - f.y - f.h) * 0.13, f.h * 0.024);
    // In the square keep the original object close to the fore-edge and extend the quiet title field to the spine.
    const portraitW = Math.min(f.w + extendRight, (f.h + bottom) * 0.79);
    const frontX = f.x + f.w + extendRight - portraitW;
    return (
      `<rect width="${n(g.width)}" height="${n(g.height)}" fill="#E9E6F1"/><image href="${openLetterSpine}" x="0" y="${n(f.y)}" width="${n(frontX + 0.2)}" height="${n(f.h + bottom)}" preserveAspectRatio="none"/><image href="${openLetterFront}" x="${n(frontX)}" y="${n(f.y)}" width="${n(portraitW)}" height="${n(f.h + bottom)}" preserveAspectRatio="none"/>` +
      (b
        ? `<image href="${openLetterOpener}" x="${n(b.x + b.w * 0.28)}" y="${n(b.y + b.h * 0.58)}" width="${n(b.w * 0.72)}" height="${n(b.h * 0.42)}" preserveAspectRatio="xMaxYMax slice"/>`
        : "")
    );
  },
};
