import { customCover } from "../cover-registry";
import { editionCoverOfInterior, isEditionCover, isEditionInterior, OPEN_LETTER_COVER, OPEN_LETTER_INTERIOR } from "../design-edition-ids";
export { OPEN_LETTER_COVER, OPEN_LETTER_INTERIOR } from "../design-edition-ids";

/** Application-owned capabilities; never parsed from JSON, a version header or a user-agent. */
export const OPEN_LETTER_DESIGN = Symbol("authoring.open-letter.v1");
export const APPROVED_DESIGNS_V1 = Symbol("authoring.approved-designs.v1");
export type DesignEdition = typeof OPEN_LETTER_DESIGN | typeof APPROVED_DESIGNS_V1;
type Side = "cover" | "interior";

/** An existing CRM template owns its ID, even if archived. Do not publish the conflicting pair. */
export const hasEditionCover = (id: string) => isEditionCover(id) && !customCover(id);

export function canChooseOpenLetter(edition?: DesignEdition): boolean {
  return edition === OPEN_LETTER_DESIGN || edition === APPROVED_DESIGNS_V1;
}

export function mayEditEdition(side: Side, id: string, edition?: DesignEdition): boolean {
  return edition === APPROVED_DESIGNS_V1 ||
    (edition === OPEN_LETTER_DESIGN && id === (side === "cover" ? OPEN_LETTER_COVER : OPEN_LETTER_INTERIOR));
}

export function mayTransitionEdition(side: Side, current: string, requested: string | undefined, edition?: DesignEdition): boolean {
  if (requested === undefined || requested === current) return true;
  const special = side === "cover" ? hasEditionCover : isEditionInterior;
  if (special(current) && !mayEditEdition(side, current, edition)) return false;
  if (!special(requested)) return true;
  if (!mayEditEdition(side, requested, edition)) return false;
  const pair = side === "interior" ? editionCoverOfInterior(requested) : undefined;
  return !pair || !customCover(pair);
}
