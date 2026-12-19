import type { InteriorDesign } from "../interiors/types";
import { profilesA } from "./profiles-a";
import { profilesB } from "./profiles-b";
import { profilesHerbarium } from "./profiles-herbarium";
import type { EditorialProfile } from "./types";

export const editorialProfiles: readonly EditorialProfile[] = [...profilesHerbarium, ...profilesA, ...profilesB];
const profiles = new Map<string, EditorialProfile>(editorialProfiles.map((p) => [p.interior, p]));
export function editorialProfile(design: Pick<InteriorDesign, "id" | "editorialRevision">): EditorialProfile | undefined {
  return design.editorialRevision === "folios-v2" ? profiles.get(design.id) : undefined;
}
