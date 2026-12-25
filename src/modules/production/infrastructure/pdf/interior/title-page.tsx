import "server-only";
/* eslint-disable jsx-a11y/alt-text -- react-pdf Image не поддерживает alt */
import { Image, Text, Page, View } from "@react-pdf/renderer";
import { BookText } from "../book-text";
import { editorialProfile } from "@/lib/book/editorial-edition";
import { folioArtwork } from "@/lib/book/editorial-edition/plan";
import { titleEmblemShapes } from "@/lib/book/interior-art";
import { titleLineText } from "@/lib/book/title-line";
import { mm, MM_TO_PT } from "@/lib/book/formats";
import { openerPlate } from "@/lib/book/opener-plate";
import { textArea } from "@/lib/book/page-geometry";
import { fitWordSize } from "@/lib/book/word-fit";
import { DISPLAY_TOP, FRONT, TITLE_LAYOUT, VIGNETTE_RULE } from "@/lib/book/typesetting";
import { PdfPageLayer } from "../art";
import { labelStyle, noHyphens, pageMark, textFace, type PdfKit } from "./kit";
import { Frame, Placed, plateSource, Vignette } from "./parts";

/**
 * Титульный лист. Композиция — по дизайну (titlePage.layout): по центру с виньеткой (как раньше), влево с акцентной
 * линейкой, название внизу полосы (имя автора — сверху) или крупный набор сверху с выходными строками внизу.
 */
export function TitlePage({ kit }: { kit: PdfKit }) {
  const { content, design, sizes: S, italicBody, scale, box } = kit;
  const edition = editorialProfile(design);
  // Титул на картине (titlePage.scene) — та же сцена, место и цвета текста, что у начала главы.
  const scene = design.titlePage?.scene && !edition ? openerPlate(kit.format, design, false) : null;
  const P = scene && design.opener.fill ? design.opener.fill : edition ? { ...design.palette, ink: edition.palette.ink, accent: edition.palette.accent, muted: edition.palette.accent, rule: edition.palette.soft } : design.palette;
  const padding = scene ? { ...kit.pagePadding, backgroundColor: design.opener.fill?.paper ?? kit.paper } : edition ? { ...kit.pagePadding, backgroundColor: edition.palette.ground } : kit.pagePadding;
  const layout = design.titlePage?.layout ?? "center";
  // Самое длинное слово названия — целиком в ширину полосы набора (как TitlePage в HTML).
  const title = (size: number, align: "left" | "center") => (
    <BookText language={kit.content.language} hyphenationCallback={noHyphens} style={{ ...textFace(design.display, fitWordSize(content.title, design.display, size, textArea(kit.format).w * MM_TO_PT)), lineHeight: layout === "stack" ? TITLE_LAYOUT.stackLineHeight : FRONT.title.lineHeight, textAlign: align, color: design.titlePage?.color === "accent" ? P.accent : P.ink }}>
      {content.title}
    </BookText>
  );
  const subtitle = (align: "left" | "center") =>
    content.subtitle ? <BookText language={kit.content.language} hyphenationCallback={noHyphens} style={{ ...italicBody, fontSize: S.subtitle, marginTop: FRONT.subtitle.before + (layout === "stack" ? S.title * TITLE_LAYOUT.stackSubtitle : 0), textAlign: align, color: P.muted }}>{content.subtitle}</BookText> : null;
  const line = titleLineText(design, content.authorName);
  const author = (align: "left" | "center") => (line ? <BookText language={kit.content.language} hyphenationCallback={noHyphens} style={{ ...labelStyle(kit, P.muted), textAlign: align }}>{line}</BookText> : null);
  const year = (align: "left" | "center" | "right") => <BookText language={kit.content.language} style={{ ...labelStyle(kit, P.muted, S.year), textAlign: align }}>{content.year}</BookText>;
  // Рисунок книги (ИИ-дизайнер) над названием: общая графика полосы рядом с рамкой.
  const emblem = <PdfPageLayer shapes={edition ? folioArtwork(edition, "title", kit.format) : titleEmblemShapes(design.emblem, layout, { w: box.w, h: box.h, palette: P })} box={box} />;
  const bar = <View style={{ width: TITLE_LAYOUT.bar * scale, height: TITLE_LAYOUT.barThickness, backgroundColor: P.accent, marginVertical: S.vignetteGap }} />;

  if (layout === "left")
    return (
      <Page {...pageMark("front")} size={kit.pageSize} style={padding}>
        {!edition && <Frame kit={kit} colors={P} />}
        {emblem}
        <Placed top={DISPLAY_TOP.title} align="left">
          {title(S.title, "left")}
          {subtitle("left")}
          {bar}
          {author("left")}
        </Placed>
        {year("left")}
      </Page>
    );
  if (layout === "bottom")
    return (
      <Page {...pageMark("front")} size={kit.pageSize} style={padding}>
        {!edition && <Frame kit={kit} colors={P} />}
        {emblem}
        {author("left")}
        <View style={{ flexGrow: 1 }} />
        {title(S.title, "left")}
        {subtitle("left")}
        <View style={{ height: S.vignetteGap * 2 }} />
        {year("left")}
      </Page>
    );
  if (layout === "stack")
    return (
      <Page {...pageMark("front")} size={kit.pageSize} style={padding}>
        {!edition && <Frame kit={kit} colors={P} />}
        {emblem}
        <View style={{ height: `${TITLE_LAYOUT.stackTop * 100}%` }} />
        {title(S.title * TITLE_LAYOUT.stackScale, "left")}
        {subtitle("left")}
        <View style={{ flexGrow: 1 }} />
        <View style={{ height: TITLE_LAYOUT.ruleThickness, backgroundColor: P.ink, marginBottom: S.vignetteGap * 0.7 }} />
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          {author("left") ?? <Text> </Text>}
          {year("right")}
        </View>
      </Page>
    );
  return (
    <Page {...pageMark("front")} size={kit.pageSize} style={padding}>
      {!edition && <Frame kit={kit} colors={P} />}
        {emblem}
      {scene ? <Image fixed src={plateSource(scene)} style={{ position: "absolute", left: mm(scene.box.x + box.bleed), top: mm(scene.box.y + box.bleed), width: mm(scene.box.w), height: mm(scene.box.h), objectFit: "cover" }} /> : null}
      <Placed top={scene ? design.opener.top : DISPLAY_TOP.title}>
        {title(S.title, "center")}
        {subtitle("center")}
        {!edition && <Vignette kit={kit} rule={VIGNETTE_RULE.title} colors={P} />}
        {author("center")}
        {scene ? <View style={{ height: S.vignetteGap * 0.6 }} /> : null}
        {scene ? year("center") : null}
      </Placed>
      {scene ? null : year("center")}
    </Page>
  );
}
