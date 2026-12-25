import type { BookFormat, Rect } from "./formats";
import type { InteriorDesign } from "./interiors/types";
import { interiorMetrics, textArea } from "./page-geometry";
import { coverPhotoUrl } from "./photo-cover";

/** Authored illustration, shown only when the chapter has no author photo. Both renderers use
 * the same physical bleed and reserve for type. In scene mode the asset already has negative space;
 * its optical safe area can end before the actual illustration edge under the textual flow.
 * file — имя снимка в assets/cover-photos у сцены файлом (PDF читает его с диска), null — отпечаток уже в url. */
export function openerPlate(format: BookFormat, design: Pick<InteriorDesign,"opener">, hasPhoto: boolean): {box:Rect; url:string; file:string|null; textBottom:number} | null {
  const plate=design.opener.plate;
  if(!plate || hasPhoto)return null;
  const opticalEnd=format.heightMm*plate.top;
  const y=plate.mode==="scene"?-3:opticalEnd;
  const body=textArea(format);
  const file="key" in plate ? (format.id==="square" ? `${plate.key}sq` : plate.key) : null;
  return {
    box:{x:-3,y,w:format.widthMm+6,h:format.heightMm+3-y},
    url:file ? coverPhotoUrl(file, 1200) : (plate as { href: string }).href,
    file,
    textBottom:(opticalEnd - 8 - interiorMetrics[format.id].marginTop)/body.h,
  };
}
