import { airmail } from "./airmail";
import type { InteriorDesign } from "../types";

/** A separate style; keep the original pagination, ordinary pages and photo settings. */
export const airmailOpenletter: InteriorDesign = {
  ...airmail,
  id: "airmail-openletter",
  opener: { ...airmail.opener, art: "openletter" },
  pairsWith: ["openletter"],
};
