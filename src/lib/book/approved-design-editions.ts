import { customCover } from "./cover-registry";
import { oceanBreakerStudy } from "./covers/classic/ocean-breaker-study";
import { filmProjectionStudy } from "./covers/client-photo/film-projection-study";
import { polaroidSunPrint } from "./covers/client-photo/polaroid-sun-print";
import { mountainsLightStudy } from "./covers/collection/mountains-light-study";
import { velvetRidgeStudy } from "./covers/photo/velvet-ridge-study";
import type { CoverTemplate } from "./covers/types";
import { designEditionIds, type ApprovedCoverId } from "./design-edition-ids";
import { opalEditionCover, opalInteriorProof } from "./design-proofs/opal-herbarium";
import { cinemaProjectionStudy } from "./interiors/collection/cinema-projection-study";
import { herbarium } from "./interiors/collection/herbarium";
import { luxeIntervalStudy } from "./interiors/collection/luxe-interval-study";
import { memoriesSunPrint } from "./interiors/collection/memories-sun-print";
import { mountainsLightStudyInterior } from "./interiors/collection/mountains-light-study";
import { seaBreakerStudy } from "./interiors/collection/sea-breaker-study";
import type { InteriorDesign, StyleDirection } from "./interiors/types";
import { decoFoyerCover, decoFoyerInterior } from "./studies/deco-foyer-edition";
import { oyuInlayCover, oyuInlayInterior } from "./studies/oyu-inlay-edition";
import { quietSkyCover, quietSkyInterior } from "./studies/sunrise-quiet-sky";
import { honedCover, honedInterior } from "./studies/terrazzo-honed";

type Source = readonly [CoverTemplate, Omit<InteriorDesign, "id">, StyleDirection];
const opal = opalInteriorProof(herbarium);
const designs = {
  herbariumopalv1: [opalEditionCover, { ...opal, opener: { ...opal.opener, art: "herbarium-opal-edition" } }, "art"],
  polaroidsunv1: [polaroidSunPrint, memoriesSunPrint, "scrapbook"],
  oyuinlayv1: [oyuInlayCover, oyuInlayInterior, "vintage"],
  mountainslightv1: [mountainsLightStudy, mountainsLightStudyInterior, "art"],
  gatsbyfoyerv1: [decoFoyerCover, decoFoyerInterior, "luxury"],
  oceanbreakerv1: [oceanBreakerStudy, seaBreakerStudy, "art"],
  terrazzohonedv1: [honedCover, honedInterior, "editorial"],
  sunrisequietv1: [quietSkyCover, quietSkyInterior, "art"],
  filmprojectionv1: [filmProjectionStudy, cinemaProjectionStudy, "photo"],
  velvetrubyv1: [velvetRidgeStudy, luxeIntervalStudy, "luxury"],
} satisfies Record<ApprovedCoverId, Source>;

export const approvedDesignEditions = designEditionIds.map((id) => {
  const [cover, interior, direction] = designs[id.cover];
  // Proof variants may use a backing to aid comparison. Published defaults always use the
  // design's ink alone; templateForCover adds backing only for the reader's own background.
  const safeSunPrint = id.cover === "polaroidsunv1"
    ? { textArea: { ...cover.textArea, x: 0.0621, w: 0.8827 }, minTextScale: 0.42 }
    : {};
  return {
    cover: { ...cover, ...safeSunPrint, back: { ...cover.back, brandPaper: undefined }, id: id.cover, hidden: true, name: undefined } satisfies CoverTemplate,
    interior: { ...interior, id: id.interior, pairsWith: [id.cover] } satisfies InteriorDesign,
    direction,
  };
});

/** Suppression does not remove readers; an archived CRM ID also suppresses discovery. */
export function availableDesignEditions() {
  return approvedDesignEditions.filter((e) => !customCover(e.cover.id));
}
