import { deco as original } from "../covers/collection/deco";
import { deco as originalInterior } from "../interiors/collection/deco";
import type { CoverTemplate } from "../covers/types";
import type { InteriorDesign } from "../interiors/types";
import { n } from "../covers/svg-kit";
import { foyerPlate } from "./deco-foyer-art";
/** Isolated proof; not registered in the picker, API or existing book defaults. */
export const decoFoyerCover: CoverTemplate = {
    ...original, id: "decofoyer", hidden: true, name: { ru: "Гэтсби / Фойе", kk: "Гэтсби / Фойе" }, texture: undefined,
    swatch: "linear-gradient(153deg,#303C42,#151D23)",
    art: (g, { uid }) => {
        const f = g.front, w = Math.min(f.w * .899, f.h * .68), h = f.h * .526;
        const x = f.x + (f.w - w) / 2, y = f.y + f.h * .014, field = uid + "field";
        let z = `<defs><linearGradient id="${field}" x1="0" y1="0" x2=".72" y2="1"><stop stop-color="#1B252B"/><stop offset=".45" stop-color="#162026"/><stop offset="1" stop-color="#10171C"/></linearGradient></defs><rect width="${n(g.width)}" height="${n(g.height)}" fill="url(#${field})"/>`;
        z += `<g transform="translate(${n(x)} ${n(y)}) scale(${n(w / 100)} ${n(h / 115)})">${foyerPlate(uid)}</g>`;
        if (g.back) {
            const b = g.back, x = b.x + b.w / 2, y = b.y + b.h * .817;
            z += `<path d="M${n(x - 3.2)} ${n(y + 1.3)}v-1.5a3.2 2.55 0 0 1 6.4 0v1.5 M${n(x - 1.6)} ${n(y + 1.35)}v-1.2a1.6 1.4 0 0 1 3.2 0v1.2" stroke="#8F8867" stroke-width=".19" fill="none"/>`;
        }
        return z;
    },
    justify: "center", textArea: { x: .125, y: .562, w: .75, h: .316 },
    title: { ...original.title, upper: false, tracking: 0, size: .099, color: "#F0E7D7", lineHeight: 1.08 },
    subtitle: { ...original.subtitle, size: .043, color: "#C5B38E" },
    names: { ...original.names, tracking: .195, color: "#D2C8B2" },
    ornament: undefined,
    spine: { ...original.spine, color: "#F0E7D7" }, back: { ...original.back, color: "#D2C8B2", mirror: false },
};
export const decoFoyerInterior: InteriorDesign = {
    ...originalInterior, paper: "#FBF8F0", frame: "none",
    palette: { ink: "#222A29", muted: "#5C6056", accent: "#7B6A52", rule: "#C8BCA7", ornament: "#8B806B" },
    display: { ...originalInterior.display, upper: false, tracking: 0 },
    opener: { ...originalInterior.opener, art: "deco-foyer-impression", align: "left", titleSize: 32, top: .415, numeral: { font: "playfair", weight: 400, size: 22 }, vignette: false,
        fill: { paper: "#F8F5EC", ink: "#27302D", muted: "#565A52", accent: "#756650", rule: "#C8BCA7", ornament: "#9D917B" } },
    folio: { align: "outer", dashes: false }, photos: { frame: "none", caption: "label" }, pairsWith: ["decofoyer", "deco"],
};
