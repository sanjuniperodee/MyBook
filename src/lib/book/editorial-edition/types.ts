import type { ApprovedInteriorId } from "../design-edition-ids";

export type EditorialInterior = ApprovedInteriorId | "airmail-openletter";
export type Motif = readonly { d: string; fill?: string; stroke?: string; strokeWidth?: number }[];
export interface EditorialProfile {
  interior: EditorialInterior;
  palette: { ground: string; ink: string; accent: string; soft: string };
  title: { layout: "stack" | "folio" | "imprint" | "dedication"; ornament: Motif };
  photos: { layout: "gallery" | "album" | "contact-sheet" | "diptych"; ornament: Motif };
  toc: { layout: "register" | "folio" | "program" | "index"; ornament: Motif };
}
