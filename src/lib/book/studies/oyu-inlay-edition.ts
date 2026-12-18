/** Art proof only. Neither design is in a production picker, ID registry or saved-book default. */
import { oyu as original } from "../covers/collection/oyu";
import type { CoverTemplate } from "../covers/types";
import type { InteriorDesign } from "../interiors/types";
import { oyu as originalInterior } from "../interiors/collection/oyu";
import { shapeToSvgTag } from "../interior-art/svg";
import { n, rng } from "../covers/svg-kit";
import { inlayMotif } from "./oyu-inlay-art";
const sv = (x: number, y: number) => n(x) + " " + n(y);
function cloth(id: string, tone: string, shadow: string, high: string, tilt: number, seed: number) {
    const dark: string[] = [], light: string[] = [], slubs: string[] = [], rand = rng(seed);
    // Compact repeating strip of broken wefts. Hairlines have two discontinuous ends and a slight belly.
    for (let j = 0; j < 23; j++) {
        const y = j * .66;
        for (let x = -4 + rand() * 3; x < 24; x += 2.2 + rand() * 5) {
            const len = .8 + rand() * 3.25, perturb = (rand() - .5) * .17;
            (j % 2 ? light : dark).push(`M${sv(x, y)}q${sv(len * .4, perturb)} ${sv(len, perturb * .2)}`);
            if (j % 5 === 0 && len > 2.6)
                slubs.push(`M${sv(x + .1, y + .22)}l${sv(len * .47, 0)}`);
        }
    }
    const yarn = (d: string[], color: string, w: number, op: number) => `<path d="${d.join("")}" fill="none" stroke="${color}" stroke-width="${w}" stroke-opacity="${op}" stroke-linecap="round"/>`;
    return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="22.2" height="15.18" patternTransform="rotate(${tilt})"><rect width="22.2" height="15.18" fill="${tone}"/>${yarn(dark, shadow, .15, .38)}${yarn(light, high, .15, .26)}${yarn(slubs, high, .23, .31)}</pattern>`;
}
export const oyuInlayCover: CoverTemplate = {
    ...original, id: "oyuinlay", name: { ru: "Ою · встречный крой", kk: "Ою · қос киіз" }, hidden: true, texture: undefined,
    swatch: "linear-gradient(82deg,#386750 0 36%,#103A30 37% 100%)",
    art: (g, { uid }) => {
        const f = g.front, W = g.width, H = g.height, cx = f.x + f.w * .51, cy = f.y + f.h * .29;
        const size = Math.min(f.w * .37, f.h * .27); // centre of the crest is the two-cloth seam
        const seam = `M${sv(cx, -1)}C${sv(cx - .17, f.y + f.h * .1)} ${sv(cx + .22, cy - 9)} ${sv(cx, cy + 2)} C${sv(cx - .15, f.y + f.h * .48)} ${sv(f.x + f.w * .41, f.y + f.h * .51)} ${sv(f.x + f.w * .27, f.y + f.h * .55)} C${sv(f.x + f.w * .08, f.y + f.h * .608)} ${sv(f.x + f.w * .102, f.y + f.h * .69)} ${sv(f.x + f.w * .10, H + 1)}`;
        const cut = seam + ` L-1 ${n(H + 1)} L-1 -1 Z`;
        const defs = `<defs>${cloth(uid + "warp", "#143B31", "#0A2E27", "#67816A", 7, 45)}${cloth(uid + "weft", "#386951", "#254337", "#96A37E", -26, 122)}<clipPath id="${uid}intarsia"><path d="${cut}"/></clipPath></defs>`;
        const bounding = `width="${n(W)}" height="${n(H)}"`;
        let z = defs + `<rect ${bounding} fill="url(#${uid}warp)"/><rect ${bounding} fill="url(#${uid}weft)" clip-path="url(#${uid}intarsia)"/>`;
        // The two pieces butt against one another. A lip and a short interrupted off-white couching thread identify
        // the cut even in grayscale. The cover has no applied disc, four-sided frame or repeated crest.
        z += `<path d="${seam}" transform="translate(.43 .28)" stroke="#06291F" stroke-width="1.04" fill="none"/><path d="${seam}" stroke="#69816A" stroke-width=".40" fill="none"/><path d="${seam}" stroke="#B8AD81" stroke-width=".19" stroke-linecap="round" stroke-dasharray="1.37 1.04 .79 2.02" fill="none"/>`;
        const plate = (inverse: boolean) => inlayMotif(cx, cy, size, inverse).map(shapeToSvgTag).join("");
        z += plate(false) + `<g clip-path="url(#${uid}intarsia)">${plate(true)}</g>`;
        // The reverse is a second piece of the binding, quieter than its front: a small printer's stamp below the text.
        if (g.back) {
            const b = g.back;
            z += inlayMotif(b.x + b.w * .5, b.y + b.h * .84, 8.8, true).map(shapeToSvgTag).join("");
        }
        return z;
    },
    align: "left", justify: "center", textArea: { x: .179, y: .574, w: .735, h: .317 },
    title: { ...original.title, color: "#F2E7CC", size: .095, weight: 500, lineHeight: 1.045 },
    subtitle: { ...original.subtitle, color: "#D4C8A4" }, names: { ...original.names, color: "#CEBC8B", tracking: .20 },
    ornament: undefined, back: { ...original.back, mirror: false }, spine: { ...original.spine, color: "#F2E7CC" },
};
export const oyuInlayInterior: InteriorDesign = {
    ...originalInterior, frame: "none", opener: { ...originalInterior.opener, art: "oyu-blockprint", top: .49, align: "left", vignette: false, titleSize: 31 },
    pairsWith: ["oyuinlay", "oyu"],
};
