import type { InteriorDesign } from "../types";
import { memories } from "./memories";

/** A reverse exposure: the chapter starts in dark sea-green ink, and opens into a full-width image.
 * Headings and labels use the same sans/handwriting pair as the cover; body remains a reading face. */
export const memoriesSunPrint: InteriorDesign = {
  ...memories,
  type: { heading: "intertight", headingWeight: 600, headingItalic: false, body: "literata", bodySize: 10.5, lineHeight: 1.48 },
  display: { font: "intertight", weight: 800, tracking: -.035 },
  label: { font: "intertight", weight: 600, tracking: .11, upper: true, size: 7 },
  palette: { ink: "#142F31", muted: "#485C59", accent: "#315350", rule: "#CFD4C8", ornament: "#47655B" },
  opener: {
    align: "left", number: "label", kicker: { font: "caveat", weight: 500, size: 18 },
    titleSize: 36, top: .015, photo: "sun-print", vignette: false,
    fill: { paper: "#142F31", ink: "#FFFDF5", muted: "#DCE4D6", accent: "#E4DA42", rule: "#839489", ornament: "#E4DA42" },
  },
  photos: { frame: "none", caption: "hand" }, divider: "rule",
  pairsWith: ["polaroidsunprintproof"],
};
