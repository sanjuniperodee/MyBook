import { describe, expect, it } from "vitest";
import { allCoverTemplates, getCoverTemplate, isKnownCover, pickerCovers, renderCoverSvg } from "@/lib/book/covers";
import { polaroidSunPrint } from "@/lib/book/covers/client-photo/polaroid-sun-print";
import { oceanBreakerStudy } from "@/lib/book/covers/classic/ocean-breaker-study";
import { mountainsLightStudy } from "@/lib/book/covers/collection/mountains-light-study";
import { opalCoverProof } from "@/lib/book/design-proofs/opal-herbarium";
import { coverFrontGeometry, getFormat } from "@/lib/book/formats";
import { openerArtShapes } from "@/lib/book/interior-art";
import { getInteriorDesign } from "@/lib/book/interiors";
import { mountainsLightStudyInterior } from "@/lib/book/interiors/collection/mountains-light-study";
import { seaBreakerStudy } from "@/lib/book/interiors/collection/sea-breaker-study";
import { openerFlow } from "@/lib/book/page-geometry";
import { decoFoyerCover, decoFoyerInterior } from "@/lib/book/studies/deco-foyer-edition";
import { oyuInlayCover } from "@/lib/book/studies/oyu-inlay-edition";

describe("six owner-approved designs remain private preview proofs", () => {
  it("leaves registered defaults and IDs readable but none of the six proofs selectable", () => {
    const catalogIDs = new Set(allCoverTemplates.map((t) => t.id));
    const pickerIDs = new Set(pickerCovers().map((t) => t.id));
    const proofs = [opalCoverProof, polaroidSunPrint, oyuInlayCover, mountainsLightStudy, decoFoyerCover, oceanBreakerStudy];
    expect(new Set(proofs.map((c) => c.id)).size).toBe(6);
    for (const { id } of proofs) {
      expect(isKnownCover(id)).toBe(false);
      expect(catalogIDs.has(id)).toBe(false);
      expect(pickerIDs.has(id)).toBe(false);
    }
    for (const id of ["herbarium", "polaroid", "oyu", "mountains", "deco", "ocean"]) {
      expect(getCoverTemplate(id).id).toBe(id);
    }
    for (const id of ["herbarium", "memories", "oyu", "mountains", "deco", "sea"] as const) {
      expect(getInteriorDesign(id).id).toBe(id);
    }
  });
  for (const id of ["a5", "square"] as const) {
    it(`connects the new subjects to their exact opener art for ${id}`, () => {
      const f = getFormat(id);
      const geom = coverFrontGeometry(f);
      for (const [cover, design] of [[mountainsLightStudy, mountainsLightStudyInterior], [decoFoyerCover, decoFoyerInterior], [oceanBreakerStudy, seaBreakerStudy]] as const) {
        const render = renderCoverSvg(cover, geom, { uid: id });
        const flow = openerFlow(f, design);
        const ctx = { w: f.widthMm, h: f.heightMm, flowTop: flow.top, k: flow.k, palette: design.opener.fill ?? design.palette, seed: 2 };
        const art = openerArtShapes(design.opener.art!, ctx);
        expect(render).not.toMatch(/NaN|Infinity/);
        expect(art.length).toBeGreaterThan(0);
        expect(JSON.stringify(art)).not.toMatch(/NaN|Infinity/);
        expect(art).toEqual(openerArtShapes(design.opener.art!, ctx));
      }
    });
  }
});
