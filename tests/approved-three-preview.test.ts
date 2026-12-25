import { describe, expect, it } from "vitest";
import { allCoverTemplates, getCoverTemplate, isKnownCover, pickerCovers } from "@/lib/book/covers";
import { polaroid as originalPolaroid } from "@/lib/book/covers/client-photo/polaroid";
import { polaroidSunPrint } from "@/lib/book/covers/client-photo/polaroid-sun-print";
import { herbarium as originalHerbarium } from "@/lib/book/covers/collection/herbarium";
import { oyu as originalOyu } from "@/lib/book/covers/collection/oyu";
import { opalCoverProof } from "@/lib/book/design-proofs/opal-herbarium";
import { getInteriorDesign } from "@/lib/book/interiors";
import { herbarium as originalHerbariumInterior } from "@/lib/book/interiors/collection/herbarium";
import { memories as originalMemories } from "@/lib/book/interiors/collection/memories";
import { oyu as originalOyuInterior } from "@/lib/book/interiors/collection/oyu";
import { oyuInlayCover } from "@/lib/book/studies/oyu-inlay-edition";

describe("only the three accepted preview directions", () => {
  it("does not register any of the private proofs", () => {
    const proofs = [opalCoverProof, polaroidSunPrint, oyuInlayCover];
    const originalIDs = new Set(allCoverTemplates.map((t) => t.id));
    const pickerIDs = new Set(pickerCovers().map((t) => t.id));
    for (const { id } of proofs) {
      expect(isKnownCover(id)).toBe(false);
      expect(originalIDs.has(id)).toBe(false);
      expect(pickerIDs.has(id)).toBe(false);
    }
  });
  it("still resolves all six original selections (drawn covers are only retired from the picker)", () => {
    expect(getCoverTemplate("herbarium")).toEqual({ ...originalHerbarium, hidden: true });
    expect(getCoverTemplate("oyu")).toEqual({ ...originalOyu, hidden: true });
    expect(getCoverTemplate("polaroid")).toEqual({ ...originalPolaroid, hidden: true });
    expect(getInteriorDesign("herbarium")).toBe(originalHerbariumInterior);
    expect(getInteriorDesign("oyu")).toBe(originalOyuInterior);
    expect(getInteriorDesign("memories")).toBe(originalMemories);
  });
});
