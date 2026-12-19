import { isEditionInterior } from "../design-edition-ids";
import type { EditorialInterior } from "./types";

/** Persistent opt-in, tied to an exact existing edition — never inferred from cover or a legacy id. */
export type FolioSelection = { revision: "folios-v2"; interior: EditorialInterior };
export function readFolioSelection(value: unknown): FolioSelection | undefined {
  if (!value || typeof value !== "object" || !("revision" in value) || value.revision !== "folios-v2"
      || !("interior" in value) || typeof value.interior !== "string" || !isEditionInterior(value.interior)) return undefined;
  return { revision: "folios-v2", interior: value.interior as EditorialInterior };
}
