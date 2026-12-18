import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { allCoverTemplates, getCoverTemplate, renderCoverSvg } from "@/lib/book/covers";
import { coverFrontGeometry, coverSpreadGeometry, formats } from "@/lib/book/formats";
import { editorial } from "@/lib/book/interiors/collection/editorial";
import { getInteriorDesign, interiorDesigns } from "@/lib/book/interiors";
import { openerMaterialBand } from "@/lib/book/opener-material-band";
import { honedCover, honedInterior } from "@/lib/book/studies/terrazzo-honed";
import { HONED_CHAPTER_A5, HONED_CHAPTER_SQUARE } from "@/lib/book/studies/terrazzo-honed-plates";

describe("honed terrazzo opt-in proof", () => {
  it("never replaces retired terrazzo, a listed cover, or the editorial design", () => {
    expect(getCoverTemplate("terrazzo").hidden).toBe(true);
    expect(getCoverTemplate("terrazzohonedproof")).toBe(getCoverTemplate("linen"));
    expect(allCoverTemplates.some(t => t.id === honedCover.id)).toBe(false);
    expect(getInteriorDesign("editorial")).toBe(editorial);
    expect(interiorDesigns.includes(honedInterior)).toBe(false);
    expect(editorial.opener.materialBand).toBeUndefined();
  });
  it("keeps every non-opener setting in the original interior", () => {
    const { opener: _before, ...original } = editorial;
    const { opener: _after, ...study } = honedInterior;
    expect(study).toEqual(original);
  });
  it("never covers a selected opener photo or supplies assets to existing designs", () => {
    for (const format of Object.values(formats)) {
      expect(openerMaterialBand(honedInterior.opener.materialBand, format, true)).toBeUndefined();
      expect(openerMaterialBand(editorial.opener.materialBand, format, false)).toBeUndefined();
    }
  });

  for (const format of Object.values(formats)) {
    it(`embeds the intended material byte stream with genuine 3-mm bleed: ${format.id}`, () => {
      const band = openerMaterialBand(honedInterior.opener.materialBand, format, false);
      expect(band?.src).toBe(format.id === "a5" ? HONED_CHAPTER_A5 : HONED_CHAPTER_SQUARE);
      expect(band?.src).toMatch(/^data:image\/jpeg;base64,\/9j\//);
      expect(band?.x).toBeLessThan(-3);
      expect(band?.y).toBeLessThan(-3);
      expect(band!.x + band!.w).toBeGreaterThan(format.widthMm + 3);
      expect((band!.y + band!.h) / format.heightMm).toBeCloseTo(.30);
    });

    it(`reuses the front plate without rescaling in the wraparound geometry: ${format.id}`, () => {
      const a = coverFrontGeometry(format), b = coverSpreadGeometry(format, 56);
      const src = (g: typeof a) => renderCoverSvg(honedCover, g, { uid: "proof" });
      const extract = (svg: string) => {
        const found = svg.match(/<image x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" preserveAspectRatio="none" xlink:href="([^"]+)"/)!;
        return { x: +found[1], y: +found[2], w: +found[3], h: +found[4], sha: createHash("sha256").update(found[5]).digest("hex") };
      };
      const front = extract(src(a)), spread = extract(src(b));
      expect(spread.sha).toBe(front.sha);
      expect(spread.x - b.front.x).toBeCloseTo(front.x);
      expect(spread.y - b.front.y).toBeCloseTo(front.y);
      expect(spread.w).toBe(front.w);
      expect(spread.h).toBe(front.h);
      expect(spread.x + spread.w).toBeGreaterThanOrEqual(b.width);
      expect(spread.y + spread.h).toBeGreaterThanOrEqual(b.height);
    });
  }
});
