import "server-only";
import { Text, Page, View } from "@react-pdf/renderer";
import { BookText } from "../book-text";
import { editorialProfile } from "@/lib/book/editorial-edition";
import { folioArtwork, folioMark, tocAlign, tocLeader } from "@/lib/book/editorial-edition/plan";
import { PdfPageLayer } from "../art";
import { bookToc } from "@/lib/book/toc";
import { TOC, tocNumbered } from "@/lib/book/typesetting";
import { face } from "@/modules/production/infrastructure/pdf/fonts";
import { Folio } from "./folio";
import { noHyphens, pageMark, textFace, type PdfKit } from "./kit";

/** Оглавление: строки по настройкам автора (lib/book/toc), номера полос — из чернового прохода (tocPages). */
export function Toc({ kit }: { kit: PdfKit }) {
  const { content, design, sizes: S, scale, t, options } = kit;
  const edition = editorialProfile(design);
  const P = edition ? { ...design.palette, ink: edition.palette.ink, accent: edition.palette.accent, muted: edition.palette.accent, rule: edition.palette.soft } : design.palette;
  const padding = edition ? { ...kit.pagePadding, backgroundColor: edition.palette.ground } : kit.pagePadding;
  const bodyFace = face(design.type.body, 400);
  const entries = bookToc(content);
  const numbered = tocNumbered(design);
  return (
    <Page {...pageMark("toc")} size={kit.pageSize} style={padding} wrap>
      {edition && <PdfPageLayer shapes={folioArtwork(edition, "toc", kit.format)} box={kit.box} />}
      {/* Редакция оформления: внизу её линия с орнаментом — номер прерывает линию и не встаёт на орнамент. */}
      <Folio kit={kit} color={P.muted} plate={!!edition} solid paper={edition?.palette.ground} avoid={edition && folioMark(edition, "toc", kit.format)} />
      <BookText language={kit.content.language}
        hyphenationCallback={noHyphens}
        style={{
          ...textFace(design.display, S.tocTitle),
          textAlign: edition ? tocAlign(edition) : design.opener.align === "left" ? "left" : "center",
          marginTop: TOC.title.before * scale,
          marginBottom: TOC.title.after * scale,
          color: P.ink,
        }}
      >
        {t.toc}
      </BookText>
      {entries.map((e) => (
        <View key={e.key} wrap={false} style={{ flexDirection: "row", alignItems: "flex-end", marginBottom: TOC.entry.after * scale, paddingLeft: e.level ? TOC.entry.indent * scale : 0 }}>
          <Text hyphenationCallback={noHyphens} style={{ ...bodyFace, fontSize: S.body, color: e.level ? P.muted : P.ink, maxWidth: TOC.entry.maxWidth }}>
            {e.number && numbered ? `${e.number}. ` : ""}
            {e.label}
          </Text>
          <View style={{ flexGrow: 1, borderBottomWidth: TOC.leader.width, borderBottomColor: P.rule, borderBottomStyle: edition ? tocLeader(edition) : "dotted", marginHorizontal: TOC.leader.side, marginBottom: TOC.leader.bottom }} />
          <Text style={{ ...bodyFace, fontSize: S.body, color: P.muted }}>{options.tocPages?.[e.pageKey] ?? "00"}</Text>
        </View>
      ))}
    </Page>
  );
}
