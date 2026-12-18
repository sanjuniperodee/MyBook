/**
 * Reader-first rollout. This capability is assigned by application code, never parsed from request payloads.
 * Existing controllers do not assign it. Activate only after web, CRM and supported app readers/writers ship.
 */
export const OPEN_LETTER_DESIGN = Symbol("authoring.open-letter.v1");
export type DesignEdition = typeof OPEN_LETTER_DESIGN;
export const OPEN_LETTER_COVER = "openletter";
export const OPEN_LETTER_INTERIOR = "airmail-openletter";

export function canChooseOpenLetter(edition?: DesignEdition): boolean {
  return edition === OPEN_LETTER_DESIGN;
}

export function canTransitionOpenLetter(current: string, requested: string | undefined, id: string, edition?: DesignEdition) {
  if (requested === undefined || requested === current) return true;
  return canChooseOpenLetter(edition) || (current !== id && requested !== id);
}
