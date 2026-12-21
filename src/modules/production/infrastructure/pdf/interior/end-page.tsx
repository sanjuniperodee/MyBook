import "server-only";
import { Page } from "@react-pdf/renderer";
import { BookText } from "../book-text";
import { endPageText } from "@/lib/book/end-page";
import { DISPLAY_TOP, FRONT, VIGNETTE_RULE } from "@/lib/book/typesetting";
import { Folio } from "./folio";
import { labelStyle, noHyphens, pageMark, type PdfKit } from "./kit";
import { Frame, Placed, Vignette } from "./parts";

/** Финал: виньетка, «Продолжение следует…» (или своя фраза автора, или ничего) и год. */
export function EndPage({ kit }: { kit: PdfKit }) {
  const { content, design, sizes: S, t } = kit;
  const P = design.palette;
  const text = endPageText(content.endText, t.theEnd);
  return (
    <Page {...pageMark("end")} size={kit.pageSize} style={kit.pagePadding}>
      <Frame kit={kit} colors={P} />
      <Folio kit={kit} frame={kit.design.frame} />
      <Placed top={DISPLAY_TOP.end}>
        <Vignette kit={kit} rule={VIGNETTE_RULE.end} colors={P} />
        {text ? <BookText language={kit.content.language} hyphenationCallback={noHyphens} style={{ ...kit.italicBody, fontSize: S.end, textAlign: "center", color: P.ink }}>{text}</BookText> : null}
        <BookText language={kit.content.language} style={{ ...labelStyle(kit, P.muted), textAlign: "center", marginTop: FRONT.endYear.before }}>{content.year}</BookText>
      </Placed>
    </Page>
  );
}
