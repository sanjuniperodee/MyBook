import { describe, expect, it } from "vitest";
import { renderCoverSvg, isKnownCover, getCoverTemplate, pickerCovers } from "../src/lib/book/covers";
import { deco as originalCover } from "../src/lib/book/covers/collection/deco";
import { deco as originalInterior } from "../src/lib/book/interiors/collection/deco";
import { getInteriorDesign } from "../src/lib/book/interiors/catalog";
import { decoFoyerCover, decoFoyerInterior } from "../src/lib/book/studies/deco-foyer-edition";
import { getFormat, coverFrontGeometry, coverSpreadGeometry } from "../src/lib/book/formats";
import { openerArtShapes } from "../src/lib/book/interior-art/opener-art";
import { openerFlow } from "../src/lib/book/page-geometry";
describe("isolated Gatsby Foyer study", () => {
    it("does not register the proof or change the original book's cover/opener lookup", () => {
        expect(getCoverTemplate("deco")).toEqual({ ...originalCover, hidden: true });
        expect(getInteriorDesign("deco")).toBe(originalInterior);
        expect(originalInterior.opener.art).toBe("sunburst");
        expect(isKnownCover(decoFoyerCover.id)).toBe(false);
        expect(pickerCovers()).not.toContain(decoFoyerCover);
    });
    for (const id of ["a5", "square"] as const) {
        const f = getFormat(id);
        for (const pages of [0, 32, 148]) {
            it(id + ": deterministic vaulted entry clears title and carries unique boundaries (" + pages + " pages)", () => {
                const g = pages ? coverSpreadGeometry(f, pages) : coverFrontGeometry(f);
                const a = (uid: string) => renderCoverSvg(decoFoyerCover, g, { uid }, { noTexture: true });
                const s = a("studyA");
                expect(s).toBe(a("studyA"));
                expect(a("studyB")).not.toContain('id="studyAfog"');
                expect(s).not.toMatch(/NaN|undefined|Infinity|https?:\/\/[^"]*\.(png|jpg|webp)/);
                expect(s).toContain('id="studyAreflection"');
                const [, v0, sy] = s.match(/<g transform="translate\([\d.]+ ([\d.]+)\) scale\([\d.]+ ([\d.]+)\)">/) ?? [];
                const end = Number(v0) + 112 * Number(sy);
                expect(end).toBeLessThan(g.front.y + g.front.h * decoFoyerCover.textArea.y - 4.25);
            });
        }
        it(id + ": chapter echo stays above the title flow and preserves the Roman marker", () => {
            const flow = openerFlow(f, decoFoyerInterior), ctx = { w: f.widthMm, h: f.heightMm, flowTop: flow.top, k: flow.k, palette: decoFoyerInterior.opener.fill!, seed: 1 };
            const a = openerArtShapes("deco-foyer-impression", ctx);
            expect(a.length).toBe(10);
            expect(a).toEqual(openerArtShapes("deco-foyer-impression", ctx));
            expect(a).not.toEqual(openerArtShapes("sunburst", ctx));
            expect(JSON.stringify(a)).not.toMatch(/NaN|Infinity|undefined/);
            expect(decoFoyerInterior.opener.number).toBe("roman");
            expect(Math.min(f.heightMm * .244, flow.top - 23 * flow.k) + .63 * Math.min(f.widthMm * .104, 16.2 * flow.k)).toBeLessThan(flow.top - 5);
        });
    }
});
