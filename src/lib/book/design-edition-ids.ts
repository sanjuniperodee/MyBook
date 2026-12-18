/** Permanent reader identifiers. Do not reuse an old ID for different artwork. Covers fit the 16-character asset grammar. */
export const designEditionIds = [
  { cover: "herbariumopalv1", interior: "herbariumopalv1-pages", legacy: "herbarium" },
  { cover: "polaroidsunv1", interior: "polaroidsunv1-pages", legacy: "polaroid" },
  { cover: "oyuinlayv1", interior: "oyuinlayv1-pages", legacy: "oyu" },
  { cover: "mountainslightv1", interior: "mountainslightv1-pages", legacy: "mountains" },
  { cover: "gatsbyfoyerv1", interior: "gatsbyfoyerv1-pages", legacy: "deco" },
  { cover: "oceanbreakerv1", interior: "oceanbreakerv1-pages", legacy: "ocean" },
  { cover: "terrazzohonedv1", interior: "terrazzohonedv1-pages", legacy: "terrazzo" },
  { cover: "sunrisequietv1", interior: "sunrisequietv1-pages", legacy: "sunrise" },
  { cover: "filmprojectionv1", interior: "filmprojectionv1-pages", legacy: "film" },
  { cover: "velvetrubyv1", interior: "velvetrubyv1-pages", legacy: "velvet" },
] as const;
export type ApprovedCoverId = (typeof designEditionIds)[number]["cover"];
export type ApprovedInteriorId = (typeof designEditionIds)[number]["interior"];
export const OPEN_LETTER_COVER = "openletter";
export const OPEN_LETTER_INTERIOR = "airmail-openletter";

export function isEditionCover(id: string) {
  return id === OPEN_LETTER_COVER || designEditionIds.some((e) => e.cover === id);
}

export function isEditionInterior(id: string) {
  return id === OPEN_LETTER_INTERIOR || designEditionIds.some((e) => e.interior === id);
}

export function editionCoverOfInterior(id: string) {
  return id === OPEN_LETTER_INTERIOR ? OPEN_LETTER_COVER : designEditionIds.find((e) => e.interior === id)?.cover;
}
