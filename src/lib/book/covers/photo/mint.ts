import { def, serifItalic, TOP } from "./kit";

export const mint = def({
  id: "mint",
  mood: "tender",
  layout: { size: [4592, 3448], credit: "A R / Unsplash", focus: { x: 0.7, y: 0.33 }, zoom: 0.85, base: "#889F8F", back: "photo",
    backView: { focus: { x: 0.52, y: 0.3 }, zoom: 0.85, flip: true, spine: "#889F8F" } },
  textArea: { ...TOP, y: 0.07 },
  justify: "center",
  title: serifItalic("#2E4A3E"),
  soft: "#2E4A3E",
  ornament: { kind: "line", color: "#4E6A5D" },
  back: { area: { x: 0.14, y: 0.08, w: 0.72, h: 0.28 } },
});
