import { backBottom, def, serifItalic, TOP } from "./kit";

export const mist = def({
  id: "mist",
  mood: "classic",
  layout: { size: [4800, 3200], credit: "Julian Steenbergen / Unsplash", focus: { x: 0.32, y: 0.5 }, zoom: 1, base: "#53615C", back: "photo",
    shade: { kind: "top", color: "#EDF3F1", opacity: 0.85, size: 0.52 },
    backView: { focus: { x: 0.78, y: 0.5 }, zoom: 1, spine: "#16261D", tone: { kind: "bottom", color: "#07130C", opacity: 0.6, size: 0.6 } } },
  textArea: { ...TOP, y: 0.08 },
  justify: "center",
  title: serifItalic("#1E3328"),
  soft: "#24382D",
  ornament: { kind: "line", color: "#3F5548" },
  back: { ...backBottom, color: "#EAF1EC" },
});
