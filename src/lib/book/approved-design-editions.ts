import { customCover } from "./cover-registry";
import { cloth, reversedFace } from "./covers/svg-kit";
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

/** Оборот — отражённое лицо этих редакций: рисунок сходится у корешка, текст стоит на том же спокойном месте, что и название. */
const REVERSED: Partial<Record<ApprovedCoverId, { veil?: { color: string; opacity: number }; brand?: string }>> = {
  herbariumopalv1: {},
  gatsbyfoyerv1: { veil: { color: "#131C22", opacity: 0.35 } },
  oceanbreakerv1: { brand: "#ECF5F2" },
  terrazzohonedv1: { veil: { color: "#EFE7D8", opacity: 0.45 }, brand: "#292822" },
  sunrisequietv1: {},
  velvetrubyv1: {},
};

function finishedBack(id: ApprovedCoverId, cover: CoverTemplate): Partial<CoverTemplate> {
  const reversed = REVERSED[id];
  if (reversed) {
    const t = cover.textArea;
    return {
      // back: undefined — прежний рисунок оборота под отражённым лицом не нужен.
      art: (g, ctx) => cover.art({ ...g, back: undefined }, ctx) + reversedFace(cover.art, g, ctx, reversed.veil),
      back: { ...cover.back, color: cover.title.color, brand: reversed.brand, area: { ...t, x: Math.max(0.08, 1 - t.x - t.w) } },
    };
  }
  // Снимок клиента на оборот не повторяется — там ткань в цвет листа.
  if (id === "polaroidsunv1")
    return {
      material: { key: "flax", color: cover.swatch },
      art: (g, ctx) => cover.art(g, ctx) + (g.back && g.spine ? `<clipPath id="${ctx.uid}pc"><rect x="0" y="0" width="${g.spine.x + g.spine.w}" height="${g.height}"/></clipPath><g clip-path="url(#${ctx.uid}pc)">${cloth(g, ctx, { key: "flax", color: cover.swatch }, { side: "back" })}</g>` : ""),
    };
  if (id === "oyuinlayv1") return { back: { ...cover.back, color: "#F2E7CC" } };
  // Подзаголовок стоял на нижнем крае прописных: у Oswald строка выше кегля.
  if (id === "filmprojectionv1") return { title: { ...cover.title, lineHeight: 1.2 } };
  return {};
}

export const approvedDesignEditions = designEditionIds.map((id) => {
  const [cover, interior, direction] = designs[id.cover];
  // Proof variants may use a backing to aid comparison. Published defaults always use the
  // design's ink alone; templateForCover adds backing only for the reader's own background.
  const safeSunPrint = id.cover === "polaroidsunv1"
    ? { textArea: { ...cover.textArea, x: 0.0621, w: 0.8827 }, minTextScale: 0.42 }
    : {};
  const finished = finishedBack(id.cover, cover);
  return {
    cover: { ...cover, ...safeSunPrint, ...finished, back: { ...(finished.back ?? cover.back), brandPaper: undefined }, id: id.cover, hidden: true, name: undefined } satisfies CoverTemplate,
    interior: { ...interior, id: id.interior, pairsWith: [id.cover] } satisfies InteriorDesign,
    direction,
  };
});

/** Suppression does not remove readers; an archived CRM ID also suppresses discovery. */
export function availableDesignEditions() {
  return approvedDesignEditions.filter((e) => !customCover(e.cover.id));
}
