import { readFolioSelection } from "./revision";

export type FolioRevision = "folios-v2" | null;
export interface FolioUpdate { expected: FolioRevision; next: FolioRevision }
const styleObject = (style: unknown): Record<string, unknown> =>
  style && typeof style === "object" && !Array.isArray(style) ? style as Record<string, unknown> : {};

/** Read-only projection for the owner's compare-and-set. Never upgrades old data. */
export function activeFolioRevision(interior: string, style: unknown): FolioRevision {
  const saved = readFolioSelection(styleObject(style).folios);
  return saved?.interior === interior ? saved.revision : null;
}
/** Preserve author overrides when changing just the revision, including when returning to v1. */
export function revisedFolioStyle(style: unknown, interior: string, next: FolioRevision): Record<string, unknown> {
  const copy = { ...styleObject(style) };
  delete copy.folios;
  const selected = readFolioSelection({ interior, revision: next });
  if (selected) copy.folios = selected;
  return copy;
}
