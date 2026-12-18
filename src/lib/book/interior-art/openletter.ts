import type { Rect } from "../formats";
import { openLetterOpener as openLetterOpenerAsset } from "../covers/collection/openletter-assets";
import type { InteriorDesign } from "../interiors/types";

/** Shared positioning contract for the print and HTML chapter openers. */
export function openLetterOpener(
  artId: string | undefined,
  width: number,
  height: number,
  hasCustomerPhoto: boolean,
  title: string,
  epigraph?: string,
) {
  if (artId !== "openletter" || hasCustomerPhoto || title.length > 48 || (epigraph?.length ?? 0) > 82)
    return null;
  const h = Math.min(height * 0.44, ((width + 3) * 2) / 3),
    w = h * 1.5;
  const rect: Rect = { x: width + 3 - w, y: height + 3 - h, w, h };
  return { href: openLetterOpenerAsset, rect };
}

export function openLetterComposition(d: InteriorDesign): InteriorDesign {
  return {
    ...d,
    // Applied only to the standalone chapter opener. No typography, print grid or photo changes elsewhere.
    display: { ...d.display, italic: false },
    opener: {
      ...d.opener,
      align: "left",
      top: 0.247,
      titleSize: 33,
      vignette: false,
      kicker: { font: "caveat", weight: 500, size: 18 },
    },
    palette: { ...d.palette, ink: "#1C2A40", accent: "#8E293D", muted: "#4D5870" },
    frame: "none",
  };
}
