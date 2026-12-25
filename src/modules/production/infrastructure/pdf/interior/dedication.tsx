import "server-only";
import { Page } from "@react-pdf/renderer";
import { BookText } from "../book-text";
import { balancedShare } from "@/lib/book/balance";
import { MM_TO_PT } from "@/lib/book/formats";
import { textArea } from "@/lib/book/page-geometry";
import { FRONT } from "@/lib/book/typesetting";
import { dedicationFit } from "@/lib/book/dedication-fit";
import { Folio } from "./folio";
import { noHyphens, pageMark, type PdfKit } from "./kit";
import { Frame, Placed } from "./parts";

/** Посвящение: длинное поднимается и уменьшается по общему расчёту (dedication-fit.ts, то же — в HTML). */
export function Dedication({ kit, text }: { kit: PdfKit; text: string }) {
  const P = kit.design.palette;
  const fit = dedicationFit(kit.format, kit.design, text);
  return (
    <Page {...pageMark("front")} size={kit.pageSize} style={kit.pagePadding}>
      <Frame kit={kit} colors={P} />
      <Folio kit={kit} frame={kit.design.frame} />
      <Placed top={fit.top}>
        <BookText language={kit.content.language} hyphenationCallback={noHyphens} style={{ ...kit.italicBody, fontSize: fit.size, lineHeight: FRONT.dedication.lineHeight, textAlign: "center", color: P.ink, maxWidth: `${balancedShare(kit.design, text, fit.size, textArea(kit.format).w * MM_TO_PT, parseFloat(FRONT.dedication.maxWidth) / 100) * 100}%` }}>{text}</BookText>
      </Placed>
    </Page>
  );
}
