import { describe, expect, it } from "vitest";
import { renderCoverSvg, isKnownCover, getCoverTemplate, pickerCovers } from "../src/lib/book/covers";
import { oyu as originalCover } from "../src/lib/book/covers/collection/oyu";
import { oyu as originalInterior } from "../src/lib/book/interiors/collection/oyu";
import { getInteriorDesign } from "../src/lib/book/interiors/catalog";
import { oyuInlayCover, oyuInlayInterior } from "../src/lib/book/studies/oyu-inlay-edition";
import { inlayMotif } from "../src/lib/book/studies/oyu-inlay-art";
import { getFormat, coverFrontGeometry, coverSpreadGeometry } from "../src/lib/book/formats";
import { openerArtShapes } from "../src/lib/book/interior-art/opener-art";
import { openerFlow } from "../src/lib/book/page-geometry";
describe("isolated Oyu / reciprocal cut edition", () => {
    it("leaves the registered legacy editions in place and does not offer the private proof", () => {
        expect(getCoverTemplate("oyu")).toEqual({ ...originalCover, hidden: true });
        expect(getInteriorDesign("oyu")).toBe(originalInterior);
        expect(originalInterior.opener.art).toBe("oyu");
        expect(originalInterior.frame).toBe("double");
        expect(isKnownCover(oyuInlayCover.id)).toBe(false);
        expect(pickerCovers()).not.toContain(oyuInlayCover);
    });
    it("uses the same four-horn cutline for dark and cream inlays", () => {
        const front = inlayMotif(70, 59, 48, false), reverse = inlayMotif(70, 59, 48, true);
        const segments = (shapes: typeof front) => shapes.map(p => p.kind === "path" ? p.d : null);
        expect(segments(front)).toEqual(segments(reverse));
        expect(front).not.toEqual(reverse);
    });
    for (const id of ["a5", "square"] as const) {
        const f = getFormat(id);
        for (const pages of [0, 32, 148]) {
            it(id + ": finite, deterministic art for " + (pages ? pages + "-page wrap" : "front board"), () => {
                const g = pages ? coverSpreadGeometry(f, pages) : coverFrontGeometry(f);
                const render = (uid: string) => renderCoverSvg(oyuInlayCover, g, { uid }, { noTexture: true });
                const art = render("a0");
                expect(art).not.toMatch(/NaN|Infinity|undefined/);
                expect(art).toBe(render("a0"));
                expect(art).toContain('id="a0intarsia"');
                expect(render("a1")).not.toContain("a0intarsia");
                expect(art).toContain("#E7DAB5");
                expect(art).toContain("#123B32");
                expect(art).not.toMatch(/radialGradient|linearGradient|feGaussianBlur/);
                expect(art).not.toEqual(renderCoverSvg(originalCover, g, { uid: "a0" }, { noTexture: true }));
            });
        }
        it(id + ": distinct dark opener; same type family and double-print geometry", () => {
            const flow = openerFlow(f, oyuInlayInterior), ctx = { w: f.widthMm, h: f.heightMm, flowTop: flow.top, k: flow.k, palette: oyuInlayInterior.opener.fill!, seed: 1 };
            const a = openerArtShapes("oyu-blockprint", ctx);
            expect(a).not.toEqual(openerArtShapes("oyu", ctx));
            expect(JSON.stringify(a)).not.toMatch(/NaN|Infinity|undefined/);
            expect(a).toEqual(openerArtShapes("oyu-blockprint", ctx));
            expect(oyuInlayInterior.opener.fill).toEqual(originalInterior.opener.fill);
            expect(oyuInlayInterior.display).toEqual(originalInterior.display);
        });
    }
});
