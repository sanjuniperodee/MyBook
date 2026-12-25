/**
 * Стили на музейных работах — в пару к обложкам covers/masters: глава и титул открываются той же картиной, а полосы текста
 * остаются спокойными и белыми. Картины — файлами assets/cover-photos/<…>page.jpg и …pagesq.jpg (OpenerScene): общественное
 * достояние, авторы — в covers/masters/index.ts.
 */
import type { InteriorDesign, InteriorPalette, MasterInteriorId } from "../types";

type Scene = {
  id: MasterInteriorId;
  /** Обложка-пара и начало имени картины. */
  cover: string;
  mood: InteriorDesign["mood"];
  direction: InteriorDesign["direction"];
  /** Где на картине место под текст: начало (доля полосы набора) и конец (доля высоты страницы). */
  top: number;
  bottom: number;
  /** Надписи поверх картины и общий её тон — бумага под картиной. */
  on: Pick<InteriorPalette, "ink" | "muted" | "accent"> & { paper: string };
  palette: InteriorPalette;
  ornament: InteriorDesign["ornament"];
  /** Шрифт крупных надписей и основной текст. */
  display: InteriorDesign["display"];
  body: Pick<InteriorDesign["type"], "body" | "bodySize" | "lineHeight">;
  titleSize?: number;
  number?: "label" | "roman";
  more?: Partial<InteriorDesign>;
  pairs: string[];
};

const lora = { body: "lora", bodySize: 10, lineHeight: 1.55 } as const;
const ptserif = { body: "ptserif", bodySize: 10.5, lineHeight: 1.5 } as const;
const garamond = { body: "ebgaramond", bodySize: 11, lineHeight: 1.5 } as const;
const italic = { font: "cormorant", weight: 500, italic: true } as const;
const roman = { font: "cormorant", weight: 600 } as const;

function scene(s: Scene): InteriorDesign {
  return {
    id: s.id,
    mood: s.mood,
    direction: s.direction,
    type: { heading: s.display.font, headingWeight: s.display.weight, headingItalic: !!s.display.italic, ...s.body },
    display: s.display,
    label: { font: "montserrat", weight: 500, upper: true, tracking: 0.3, size: 6.6 },
    palette: s.palette,
    ornament: s.ornament,
    opener: {
      align: "center",
      number: s.number ?? "label",
      numeral: { font: s.display.font, weight: s.display.weight, size: 30 },
      titleSize: s.titleSize ?? 31,
      top: s.top,
      fill: { ...s.on, rule: s.on.muted, ornament: s.on.accent },
      plate: { key: `${s.cover}page`, top: s.bottom, mode: "scene" },
    },
    heading: { align: "left", size: 1.6, accent: true },
    divider: "glyph",
    leadIn: false,
    folio: { align: "center" },
    runningHead: "none",
    frame: "none",
    photos: { frame: "hairline", caption: "italic" },
    titlePage: { layout: "center", size: 34, scene: true },
    pairsWith: [s.cover, ...s.pairs],
    ...s.more,
  };
}

export const masterInteriors: InteriorDesign[] = [
  scene({
    id: "art-magnolia", cover: "artmagnolia", mood: "romance", direction: "romantic", top: 0.05, bottom: 0.55, titleSize: 28,
    on: { ink: "#FBF3E2", muted: "#E6D6B6", accent: "#D9C08A", paper: "#2A1F12" },
    palette: { ink: "#241C14", muted: "#776A58", accent: "#3F5A3C", rule: "#D9CFBB", ornament: "#8D8457" },
    ornament: "sprig", display: italic, body: lora,
    more: { quote: { style: "center" }, heading: { align: "center", size: 1.6, accent: true } },
    pairs: ["peony", "roses", "tenderness", "velvet", "artvelvet"],
  }),
  scene({
    id: "art-mist", cover: "artmist", mood: "tender", direction: "art", top: 0.33, bottom: 0.8,
    on: { ink: "#2E2B55", muted: "#4A4775", accent: "#5B5888", paper: "#DAD6E8" },
    palette: { ink: "#262338", muted: "#716E8C", accent: "#5B5888", rule: "#D7D4E6", ornament: "#8D89B8" },
    ornament: "dot", display: italic, body: ptserif,
    pairs: ["dusk", "lavender", "clouds", "sakura", "mist", "milkyway"],
  }),
  scene({
    id: "art-lilies", cover: "artlilies", mood: "romance", direction: "art", top: 0.3, bottom: 0.8,
    on: { ink: "#FFFFFF", muted: "#E6F0F8", accent: "#F3C9D3", paper: "#2B536F" },
    palette: { ink: "#182833", muted: "#5F7480", accent: "#2C6474", rule: "#CBDDE2", ornament: "#6A97A2" },
    ornament: "wave", display: { ...italic, weight: 600 }, body: lora,
    pairs: ["mint", "eucalyptus", "surf"],
  }),
  scene({
    id: "art-fern", cover: "artfern", mood: "classic", direction: "art", top: 0.7, bottom: 0.99,
    on: { ink: "#F2F5EE", muted: "#C9DBE6", accent: "#9FC0D6", paper: "#053C78" },
    palette: { ink: "#16253A", muted: "#5E7088", accent: "#0F4A8A", rule: "#C9D7E5", ornament: "#4C7FB3" },
    ornament: "sprig", display: roman, body: garamond, titleSize: 28,
    pairs: ["eucalyptus", "indigo", "dried", "mint"],
  }),
  scene({
    id: "art-morris", cover: "artmorris", mood: "classic", direction: "vintage", top: 0.51, bottom: 0.96, number: "roman",
    on: { ink: "#1F3437", muted: "#5D6A66", accent: "#9A7B4C", paper: "#FAF5E9" },
    palette: { ink: "#1E2A2B", muted: "#68716C", accent: "#7A5F35", rule: "#D8CDB4", ornament: "#9A7B4C" },
    ornament: "hedera", display: roman, body: garamond,
    more: {
      paper: "#FDFAF2",
      heading: { align: "center", size: 1.5, accent: true },
      quote: { style: "center" },
      text: { align: "justify", indent: 1.3, paraGap: 0.15 },
      dropCap: { style: "drop", lines: 3, face: { font: "cormorant", weight: 600 }, color: "accent" },
      photos: { frame: "hairline", caption: "italic", paper: "#FDFAF2" },
    },
    pairs: ["flax", "saddle", "postcards", "retro", "artvelvet", "phmorris"],
  }),
  scene({
    id: "art-wave", cover: "artwave", mood: "bright", direction: "art", top: 0.07, bottom: 0.6,
    on: { ink: "#14284C", muted: "#3C4F73", accent: "#1F4A86", paper: "#E4D8BF" },
    palette: { ink: "#14213A", muted: "#61708A", accent: "#1F4A86", rule: "#CBD5E2", ornament: "#4F7DB0" },
    ornament: "wave", display: roman, body: ptserif,
    pairs: ["surf", "indigo", "artbay", "peaks", "alatau"],
  }),
  scene({
    id: "art-poppy", cover: "artpoppy", mood: "bright", direction: "art", top: 0.05, bottom: 0.55, titleSize: 28,
    on: { ink: "#FFFFFF", muted: "#EAF0FF", accent: "#FFD9CF", paper: "#4B6DB8" },
    palette: { ink: "#22263A", muted: "#6F7389", accent: "#B4483C", rule: "#E6D3CE", ornament: "#CF7A6C" },
    ornament: "heart", display: { ...italic, weight: 600 }, body: lora,
    pairs: ["meadow", "autumn", "party", "artbay"],
  }),
  scene({
    id: "art-maple", cover: "artmaple", mood: "classic", direction: "luxury", top: 0.53, bottom: 0.98, number: "roman",
    on: { ink: "#4A1B12", muted: "#6B3A28", accent: "#8E2A1B", paper: "#C9A66C" },
    palette: { ink: "#2B1D16", muted: "#7B6857", accent: "#8E2A1B", rule: "#E0CDA8", ornament: "#B98A45" },
    ornament: "hedera", display: roman, body: garamond,
    pairs: ["autumn", "steppe", "gallery", "medallion", "phmaple"],
  }),
];
