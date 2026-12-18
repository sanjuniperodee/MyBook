import { afterEach, describe, expect, it } from "vitest";
import { coverFrontGeometry, coverSpreadGeometry, getFormat } from "@/lib/book/formats";
import { getCoverTemplate, isKnownCover, renderCoverSvg } from "@/lib/book/covers";
import { getInteriorDesign } from "@/lib/book/interiors";
import { openerFlow } from "@/lib/book/page-geometry";
import {
  opalCoverProof,
  opalInteriorProof,
  opalPlate,
  setOpalHerbariumProof,
} from "@/lib/book/design-proofs/opal-herbarium";
const sample = "data:image/jpeg;base64,YWJj";
const images = { front: sample, opener: sample, spine: sample };
afterEach(() => setOpalHerbariumProof(undefined));
describe("herbarium on opal (private design proof)", () => {
  it("requires the review images and does not expose an ID", () => {
    expect(isKnownCover(opalCoverProof.id)).toBe(false);
    expect(getCoverTemplate("herbarium").art).not.toBe(opalCoverProof.art);
    expect(() => setOpalHerbariumProof({ ...images, spine: 'invalid" href="https://example.com/' })).toThrow(TypeError);
    expect(opalPlate("herbarium-opal", 148, 94, false)).toBeNull();
  });
  for (const format of ["a5", "square"] as const) {
    it(`preserves chapter and photo lanes in ${format}`, () => {
      const f = getFormat(format),
        initial = getInteriorDesign("herbarium"),
        adapted = opalInteriorProof(initial);
      expect(adapted.id).toBe(initial.id);
      expect(adapted.photos).toBe(initial.photos);
      expect(adapted.type).toBe(initial.type);
      expect(initial.opener.art).toBe("herbarium");
      setOpalHerbariumProof(images);
      const text = openerFlow(f, adapted).top;
      const plate = opalPlate(adapted.opener.art, f.widthMm, text, false)!;
      expect(plate.rect.x + plate.rect.w).toBeCloseTo(f.widthMm + 3);
      expect(plate.rect.y).toBe(-3);
      expect(plate.rect.y + plate.rect.h).toBeLessThan(text - 9);
      expect(opalPlate(adapted.opener.art, f.widthMm, text, true)).toBeNull();
      for (const g of [coverFrontGeometry(f), coverSpreadGeometry(f, 32)]) {
        const s = renderCoverSvg(opalCoverProof, g, { uid: format });
        expect(s).toBe(renderCoverSvg(opalCoverProof, g, { uid: format }));
        expect(s).toContain(sample);
        expect(s).not.toMatch(/NaN|Infinity/);
      }
    });
  }
});
