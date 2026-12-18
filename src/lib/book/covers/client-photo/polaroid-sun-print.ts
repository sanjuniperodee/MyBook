/** Opt-in study. The warm sheet is the jacket; an actual unfiltered client photograph forms the entire plate.
 * The cropped top/right margin opens to the edge like an enlarged integral-film print; the bottom
 * keeps the slightly asymmetric factory lip. These millimetres apply to preview and full-wrap press art. */
import type { CoverTemplate } from "../types";
import { bg, n, photoSlot } from "../svg-kit";
import { polaroid } from "./polaroid";

const YELLOW = "#D7CD25"; // sample: the yellow silkscreen on the shirt in the actual friends fixture
const INK = "#142F31";
const WHITE = "#FFFDF5";
export const polaroidSunPrint: CoverTemplate = {
  ...polaroid,
  id: "polaroidsunprintproof", hidden: true, texture: undefined, swatch: YELLOW,
  align: "left", justify: "center", namesFirst: false,
  textArea: { x: .057, y: .624, w: .887, h: .322 },
  title: { font: "intertight", size: .174, weight: 800, color: INK, lineHeight: .95, tracking: -.040 },
  subtitle: { font: "intertight", size: .039, weight: 400, color: INK, lineHeight: 1.08 },
  names: { font: "caveat", size: .060, weight: 500, color: INK, tracking: -.015, lineHeight: 1.05 },
  ornament: undefined, lines: false,
  spine: { font: "intertight", color: INK },
  back: { ...polaroid.back, font: "intertight", color: INK, brandPaper: YELLOW },
  art: (g, ctx) => {
    const f = g.front;
    const X = (v: number) => n(f.x + v * f.w);
    const Y = (v: number) => n(f.y + v * f.h);
    const square = f.w / f.h > .9;
    const step = square ? .041 : 0;
    const img = { x: f.x + f.w * .037, y: f.y + f.h * .020, w: f.w * .933, h: f.h * (.533 + step) };
    // The camera print is enlarged past both trim and turn-in: not a little print pasted onto a board.
    // Only a continuous paper outline and the user's unmodified image are painted; no filter or fake shadow.
    const paper = `M${X(.007)} ${Y(-.13)}H${X(1.055)}V${Y(.589 + step)}
      C${X(.89)} ${Y(.586 + step)},${X(.79)} ${Y(.588 + step)},${X(.649)} ${Y(.588 + step)}
      C${X(.418)} ${Y(.588 + step)},${X(.211)} ${Y(.591 + step)},${X(.007)} ${Y(.592 + step)}Z`;
    return bg(g, YELLOW) + `<path d="${paper}" fill="${WHITE}"/>` + photoSlot(ctx, 0, img, { scene: 2 });
  },
};
