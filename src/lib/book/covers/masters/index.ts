/**
 * Обложки на работах из музейных собраний: живопись, цианотипия, ткань. Все — общественное достояние (CC0), файлы открытого
 * собрания Чикагского института искусств (api.artic.edu, is_public_domain), коммерческое использование разрешено.
 * Лежат рядом со снимками — assets/cover-photos/<id>.jpg — и рисуются тем же кодом (src/lib/book/photo-cover.ts); на
 * обороте — свой кадр той же работы (backView), корешок — её тоном. Поля музейной съёмки, паспарту и кромка ткани срезаны.
 */
import type { CoverTemplate } from "../types";
import { capsNames, def, serifItalic, TOP } from "../photo/kit";

const AIC = "The Art Institute of Chicago, CC0";
const backTopArea = { x: 0.14, y: 0.07, w: 0.72, h: 0.26 };

/** Мартин Джонсон Хед, «Магнолии на синем бархате», 1885–1895. */
const magnolia = def({
  id: "artmagnolia",
  mood: "romance",
  layout: {
    size: [4843, 2958],
    credit: `Martin Johnson Heade / ${AIC}`,
    focus: { x: 0.64, y: 0.5 },
    zoom: 1,
    base: "#2A1F12",
    back: "photo",
    shade: { kind: "top", color: "#1A1209", opacity: 0.45, size: 0.45 },
    backView: { focus: { x: 0.2, y: 0.5 }, zoom: 1, spine: "#12302C" },
  },
  textArea: { ...TOP, y: 0.035, h: 0.225 },
  justify: "center",
  title: serifItalic("#FBF3E2", 0.108),
  soft: "#EBDDC2",
  ornament: { kind: "line", color: "#C9B382" },
  back: { area: backTopArea, color: "#F6EBD5" },
});

/** Клод Моне, «Рукав Сены близ Живерни (Туман)», 1897. */
const mist = def({
  id: "artmist",
  mood: "tender",
  layout: {
    size: [3055, 2937],
    credit: `Claude Monet / ${AIC}`,
    focus: { x: 0.66, y: 0.5 },
    zoom: 1,
    base: "#A9A9CB",
    back: "photo",
    backView: { focus: { x: 0.4, y: 0.5 }, zoom: 1, flip: true, spine: "#6F6E9A" },
  },
  textArea: { x: 0.1, y: 0.33, w: 0.8, h: 0.32 },
  justify: "center",
  title: serifItalic("#2E2B55", 0.112),
  soft: "#3F3C69",
  ornament: { kind: "line", color: "#5B5888" },
  back: { area: { x: 0.14, y: 0.3, w: 0.72, h: 0.38 }, color: "#2E2B55" },
});

/** Клод Моне, «Кувшинки», 1906. */
const lilies = def({
  id: "artlilies",
  mood: "romance",
  layout: {
    size: [3092, 2952],
    credit: `Claude Monet / ${AIC}`,
    focus: { x: 0.36, y: 0.5 },
    zoom: 1,
    base: "#2F5A78",
    back: "photo",
    backView: { focus: { x: 0.62, y: 0.5 }, zoom: 1, spine: "#1E3F5A", tone: { kind: "full", color: "#12304A", opacity: 0.38 } },
  },
  textArea: { x: 0.1, y: 0.35, w: 0.8, h: 0.29 },
  justify: "center",
  title: { font: "cormorant", size: 0.112, color: "#FFFFFF", weight: 600, italic: true, lineHeight: 1.05 },
  soft: "#F1F6FF",
  names: { weight: 600 },
  ornament: { kind: "line", color: "#FFFFFF" },
  back: { area: { x: 0.14, y: 0.32, w: 0.72, h: 0.36 }, color: "#FFFFFF" },
});

/** Клод Моне, «Маковое поле (Живерни)», 1890–1891. */
const poppy = def({
  id: "artpoppy",
  mood: "bright",
  layout: {
    size: [4573, 2952],
    credit: `Claude Monet / ${AIC}`,
    focus: { x: 0.44, y: 0.5 },
    zoom: 1,
    base: "#5E7FC0",
    back: "photo",
    shade: { kind: "top", color: "#23408A", opacity: 0.32, size: 0.5 },
    backView: { focus: { x: 0.18, y: 0.5 }, zoom: 1, spine: "#B4574C" },
  },
  textArea: { ...TOP, y: 0.07, h: 0.27 },
  justify: "center",
  title: { font: "cormorant", size: 0.108, color: "#FFFFFF", weight: 600, italic: true, lineHeight: 1.05 },
  soft: "#F3F7FF",
  ornament: { kind: "line", color: "#FFFFFF" },
  back: { area: { ...backTopArea, h: 0.24 }, color: "#FFFFFF" },
});

/** Поль Сезанн, «Марсельский залив, вид из Эстака», около 1885. */
const bay = def({
  id: "artbay",
  mood: "bright",
  layout: {
    size: [3698, 2952],
    credit: `Paul Cezanne / ${AIC}`,
    focus: { x: 0.64, y: 0.5 },
    zoom: 1,
    base: "#7FA9B8",
    back: "photo",
    shade: { kind: "top", color: "#E9F4F2", opacity: 0.45, size: 0.36 },
    backView: { focus: { x: 0.26, y: 0.5 }, zoom: 1, spine: "#C0693F" },
  },
  textArea: { ...TOP, y: 0.03, h: 0.2 },
  justify: "center",
  title: { font: "cormorant", size: 0.096, color: "#173A52", weight: 600, lineHeight: 1.05 },
  soft: "#24506B",
  names: { weight: 600 },
  back: { area: { x: 0.14, y: 0.04, w: 0.72, h: 0.2 }, color: "#173A52", brand: "#FFF3E0" },
});

/** Кацусика Хокусай, «Большая волна в Канагаве», 1830–1833. */
const wave = def({
  id: "artwave",
  mood: "classic",
  layout: {
    size: [4203, 2838],
    credit: `Katsushika Hokusai / ${AIC}`,
    focus: { x: 0.72, y: 0.5 },
    zoom: 1,
    base: "#D8CBB2",
    back: "photo",
    backView: { focus: { x: 0.36, y: 0.5 }, zoom: 1, spine: "#16305A", tone: { kind: "bottom", color: "#081A38", opacity: 1, size: 1.1 } },
  },
  textArea: { ...TOP, y: 0.08, h: 0.27 },
  justify: "center",
  title: { font: "cormorant", size: 0.11, color: "#14284C", weight: 600, lineHeight: 1.05 },
  soft: "#2C4168",
  names: { weight: 600 },
  ornament: { kind: "line", color: "#14284C" },
  back: { area: { x: 0.14, y: 0.69, w: 0.72, h: 0.21 }, color: "#F6EFDF" },
  font: "cormorant",
});

/** Альбом Хаттона, цианотипия папоротника, около 1850. Подпись растения внизу листа закрыта фоном. */
const fern = def({
  id: "artfern",
  mood: "classic",
  layout: {
    size: [2047, 2895],
    credit: `Hatton Fern Album / ${AIC}`,
    focus: { x: 0.5, y: 0.55 },
    zoom: 0.84,
    base: "#063A73",
    back: "photo",
    shade: { kind: "bottom", color: "#04305F", opacity: 0.9, size: 0.42 },
    backView: { focus: { x: 0.49, y: 0.5 }, zoom: 1.12, flip: true, spine: "#042B57", tone: { kind: "full", color: "#063A73", opacity: 0.45 } },
  },
  textArea: { x: 0.1, y: 0.735, w: 0.8, h: 0.215 },
  justify: "center",
  title: { font: "cormorant", size: 0.1, color: "#F2F5EE", weight: 500, lineHeight: 1.05 },
  soft: "#D5E2EA",
  ornament: { kind: "line", color: "#9FC0D6" },
  back: { area: { x: 0.27, y: 0.28, w: 0.46, h: 0.46 }, color: "#F2F5EE" },
});

/** Тоса Мицуоки, ширма «Клёны с полосками стихов», 1654–1681: золото и шёлк. */
const maple = def({
  id: "artmaple",
  mood: "classic",
  layout: {
    size: [5794, 2739],
    credit: `Tosa Mitsuoki / ${AIC}`,
    focus: { x: 0.755, y: 0.5 },
    zoom: 1,
    base: "#B8925A",
    back: "photo",
    shade: { kind: "bottom", color: "#E2C48C", opacity: 0.5, size: 0.4 },
    backView: { focus: { x: 0.18, y: 0.5 }, zoom: 1, spine: "#7E2A1C", tone: { kind: "bottom", color: "#2B1C10", opacity: 1, size: 0.62 } },
  },
  textArea: { x: 0.1, y: 0.58, w: 0.8, h: 0.3 },
  justify: "center",
  title: { font: "cormorant", size: 0.104, color: "#4A1B12", weight: 600, lineHeight: 1.05 },
  soft: "#5C2A1C",
  names: { weight: 600 },
  ornament: { kind: "line", color: "#7E2A1C" },
  spineText: "#F6E6C6",
  back: { area: { x: 0.14, y: 0.66, w: 0.72, h: 0.24 }, color: "#F6E6C6" },
});

/** Уильям Моррис, ткань «Павлин и дракон», рисунок 1878. */
const morris = def({
  id: "artmorris",
  mood: "classic",
  layout: {
    size: [2128, 2640],
    credit: `William Morris / ${AIC}`,
    focus: { x: 0.5, y: 0.5 },
    zoom: 1,
    base: "#2F4A4E",
    back: "photo",
    plate: { shape: "rect", fill: "#F3ECDC", opacity: 1, stroke: "#9A7B4C", pad: 0.05, shadow: true },
    backView: { focus: { x: 0.5, y: 0.5 }, zoom: 1, flip: true, spine: "#1D3336" },
  },
  textArea: { x: 0.21, y: 0.36, w: 0.58, h: 0.26 },
  justify: "center",
  title: { font: "cormorant", size: 0.078, color: "#1F3437", weight: 600, lineHeight: 1.08 },
  soft: "#4D5B57",
  names: { ...capsNames("#7A5F35"), size: 0.021 },
  ornament: { kind: "line", color: "#9A7B4C" },
  spineText: "#EADFC6",
  back: { mirror: true, brand: "#EADFC6" },
});

/** Итальянский бархат с золотной нитью, XV–XVI век. */
const velvet = def({
  id: "artvelvet",
  mood: "romance",
  layout: {
    size: [2359, 2340],
    credit: `Italy, 15th–16th c. / ${AIC}`,
    focus: { x: 0.5, y: 0.5 },
    zoom: 1,
    base: "#7C1230",
    back: "photo",
    plate: { shape: "rect", fill: "#3A0816", opacity: 0.94, stroke: "#C6A568", pad: 0.05, shadow: true },
    backView: { focus: { x: 0.5, y: 0.5 }, zoom: 1, flip: true, spine: "#4A0B1C" },
  },
  textArea: { x: 0.21, y: 0.36, w: 0.58, h: 0.26 },
  justify: "center",
  title: { font: "cormorant", size: 0.082, color: "#F2DDAE", weight: 500, italic: true, lineHeight: 1.08 },
  soft: "#E0C68F",
  names: { ...capsNames("#D3B677"), size: 0.021 },
  ornament: { kind: "star", color: "#C6A568" },
  back: { mirror: true, brand: "#F2DDAE" },
});

export const masterTemplates: CoverTemplate[] = [magnolia, mist, lilies, fern, morris, wave, poppy, velvet, maple, bay];
