import { describe, expect, it } from "vitest";
import { allCoverTemplates, getCoverTemplate, isKnownCover, pickerCovers, renderCoverSvg } from "@/lib/book/covers";
import { filmProjectionStudy } from "@/lib/book/covers/client-photo/film-projection-study";
import { polaroidSunPrint } from "@/lib/book/covers/client-photo/polaroid-sun-print";
import { oceanBreakerStudy } from "@/lib/book/covers/classic/ocean-breaker-study";
import { mountainsLightStudy } from "@/lib/book/covers/collection/mountains-light-study";
import { opalCoverProof } from "@/lib/book/design-proofs/opal-herbarium";
import { coverFrontGeometry, formats } from "@/lib/book/formats";
import { getInteriorDesign, isInteriorId } from "@/lib/book/interiors";
import { cinema } from "@/lib/book/interiors/collection/cinema";
import { cinemaProjectionStudy } from "@/lib/book/interiors/collection/cinema-projection-study";
import { memoriesSunPrint } from "@/lib/book/interiors/collection/memories-sun-print";
import { openerFit } from "@/lib/book/opener-fit";
import { openerPhotoPlan } from "@/lib/book/photo-pages";
import { decoFoyerCover } from "@/lib/book/studies/deco-foyer-edition";
import { oyuInlayCover } from "@/lib/book/studies/oyu-inlay-edition";
import { quietSkyCover, quietSkyInterior } from "@/lib/book/studies/sunrise-quiet-sky";
import { honedCover, honedInterior } from "@/lib/book/studies/terrazzo-honed";

describe("the nine frozen visual approvals are separate from public editions", () => {
  it("keeps exact old default, retired and stored design lookup alongside nine private covers", () => {
    const privateCovers = [
      opalCoverProof, polaroidSunPrint, oyuInlayCover, mountainsLightStudy, decoFoyerCover, oceanBreakerStudy,
      honedCover, quietSkyCover, filmProjectionStudy,
    ];
    expect(new Set(privateCovers.map(c => c.id)).size).toBe(9);
    for (const { id } of privateCovers) {
      expect(isKnownCover(id)).toBe(false);
      expect(getCoverTemplate(id)).toBe(getCoverTemplate("linen"));
      expect(pickerCovers().some(c => c.id === id)).toBe(false);
      expect(allCoverTemplates.some(c => c.id === id)).toBe(false);
    }
    expect(getCoverTemplate("terrazzo")).toMatchObject({ id: "terrazzo", hidden: true });
    expect(getCoverTemplate("sunrise").id).toBe("sunrise");
    expect(getCoverTemplate("film").id).toBe("film");
    expect(isInteriorId(quietSkyInterior.id)).toBe(false);
    expect(getInteriorDesign("editorial")).not.toBe(honedInterior);
    expect(getInteriorDesign("editorial").opener.materialBand).toBeUndefined();
    expect(getInteriorDesign("cinema")).toBe(cinema);
    expect(cinema.opener.filmProjection).toBeUndefined();
  });

  for (const format of Object.values(formats)) {
    it(`preserves separate projection, instant-print and legacy photos and fit in ${format.id}`, () => {
      const film = openerPhotoPlan(format, cinemaProjectionStudy)!;
      const instant = openerPhotoPlan(format, memoriesSunPrint)!;
      const legacy = openerPhotoPlan(format, cinema)!;
      expect(film).toMatchObject({ card: null, textTop: .052 });
      expect(film.img.y).toBeCloseTo(format.heightMm * .407);
      expect(film.under).toHaveLength(4);
      expect(film.over).toHaveLength(1);
      expect(instant.img.y).toBeCloseTo(format.heightMm * .53);
      expect(instant.textBottom).toBeGreaterThan(instant.textTop);
      expect(legacy).toMatchObject({ textTop: .6, img: { x: -3, y: -3 }, shade: { opacity: .82 } });
      const short = openerFit(format, cinemaProjectionStudy, { title: "Дневной сеанс", number: 1, photo: true });
      const long = openerFit(format, cinemaProjectionStudy, { title: "Біздің жазғы саяхатымыз туралы ".repeat(5), epigraph: "Біз бірге өткізген уақытты ұмытпаймыз. ".repeat(9), number: 1, photo: true });
      expect(long.titleSize).toBeLessThanOrEqual(short.titleSize);
      expect(long.epigraphLines).not.toBeNull();
    });

    it(`uses just one author screen, does not use older photos or catalog fixture for ${format.id}`, () => {
      const board = coverFrontGeometry(format);
      const marks = ["preferred.jpg", "other-stored.jpg"];
      const svg = renderCoverSvg(filmProjectionStudy, board, {
        uid: "approved-deep", photos: marks, sampleHref: () => "sample-default.jpg",
      });
      expect((svg.match(/preferred\.jpg/g) ?? []).length).toBe(1);
      expect(svg).not.toMatch(/other-stored\.jpg|sample-default\.jpg|feColorMatrix|NaN/);
    });
  }
});
