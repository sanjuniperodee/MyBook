import "server-only";
/* eslint-disable jsx-a11y/alt-text -- react-pdf Image не поддерживает alt */
import { Text, Image, Page, View } from "@react-pdf/renderer";
import { BookText } from "../book-text";
import { SUNRISE_WASH } from "@/lib/book/studies/sunrise-light-wash";
import { balancedShare } from "@/lib/book/balance";
import { mm, MM_TO_PT } from "@/lib/book/formats";
import { textArea } from "@/lib/book/page-geometry";
import type { PhotoItem } from "@/lib/book/layout";
import { chapterMark, PHOTO_COLORS, type InteriorPalette } from "@/lib/book/interiors";
import { frameShapes, openerArtShapes, openerEmblemShapes } from "@/lib/book/interior-art";
import { opalPlate } from "@/lib/book/design-proofs/opal-herbarium";
import { openerPlate } from "@/lib/book/opener-plate";
import { openLetterComposition, openLetterOpener } from "@/lib/book/interior-art/openletter";
import { openerFit } from "@/lib/book/opener-fit";
import { openerMaterialBand } from "@/lib/book/opener-material-band";
import { openerPhotoPlan, openerTextColors, type OpenerPhotoPlan } from "@/lib/book/photo-pages";
import { OPENER, openerFolio, VIGNETTE_RULE } from "@/lib/book/typesetting";
import { CHAPTER_HEAD, chapterHeadSizes } from "@/lib/book/chapter-head";
import { PdfPageLayer } from "@/modules/production/infrastructure/pdf/art";
import { Folio } from "./folio";
import { labelStyle, noHyphens, pageMark, textFace, zone, type PdfKit } from "./kit";
import { Placed, plateSource, Vignette } from "./parts";

type Rect = { x: number; y: number; w: number; h: number };

/** Снимок главы на начальной полосе: рамка-карточка или снимок под обрез (арка и круг — со скруглением), графика под ним и над ним. */
function OpenerPhoto({ kit, shot, image }: { kit: PdfKit; shot: OpenerPhotoPlan; image: Buffer }) {
  const { bleed: B, box } = kit;
  const at = (r: Rect) => ({ position: "absolute" as const, left: mm(B + r.x), top: mm(B + r.y), width: mm(r.w), height: mm(r.h) });
  return (
    <>
      <PdfPageLayer shapes={shot.under} box={box} />
      {shot.card ? (
        <View style={{ ...at(shot.card), backgroundColor: PHOTO_COLORS.card, borderWidth: OPENER.cardBorder, borderColor: PHOTO_COLORS.openerCardEdge, paddingTop: mm(shot.img.y - shot.card.y), paddingLeft: mm(shot.img.x - shot.card.x), transform: `rotate(${shot.card.rotate}deg)` }}>
          <Image src={{ data: image, format: "jpg" }} style={{ width: mm(shot.img.w), height: mm(shot.img.h) }} />
        </View>
      ) : (
        <Image
          // fixed — снимок под обрез выше полосы набора: иначе react-pdf переносит его на следующую страницу.
          fixed
          src={{ data: image, format: "jpg" }}
          style={{
            ...at(shot.img),
            // Арка и круг: react-pdf обрезает снимок по скруглению углов. Затемнение «во всю полосу» уже в самом снимке.
            ...(shot.mask === "circle" ? { borderRadius: mm(shot.img.w / 2) } : shot.mask === "arch" ? { borderTopLeftRadius: mm(shot.img.w / 2), borderTopRightRadius: mm(shot.img.w / 2) } : {}),
          }}
        />
      )}
      <PdfPageLayer shapes={shot.over} box={box} />
    </>
  );
}

/** Номер главы: подпись («Глава 1») или крупная цифра — по дизайну. */
function ChapterMark({ kit, colors, number, numeralSize = kit.sizes.numeral }: { kit: PdfKit; colors: InteriorPalette; number: number | null; numeralSize?: number }) {
  const { design, sizes: S, t } = kit;
  const mark = number ? chapterMark(design, number, t.chapter) : null;
  const textAlign = design.opener.align;
  if (mark?.kind === "label")
    return (
      <BookText language={kit.content.language}
        hyphenationCallback={noHyphens}
        style={{
          ...(design.opener.kicker ? { ...textFace(design.opener.kicker, S.kicker), color: colors.accent } : labelStyle(kit, colors.accent)),
          textAlign,
          marginBottom: S.kickerGap,
        }}
      >
        {mark.text}
      </BookText>
    );
  if (mark?.kind === "numeral")
    return <BookText language={kit.content.language} style={{ ...textFace(design.opener.numeral ?? design.display, numeralSize), lineHeight: OPENER.numeral.lineHeight, textAlign, color: colors.accent, marginBottom: numeralSize * (design.opener.numeralAfter ?? OPENER.numeral.after) }}>{mark.text}</BookText>;
  return null;
}

/**
 * Начальная полоса главы: номер, название, виньетка, эпиграф и рисунок дизайна; в оформлениях, где глава
 * открывается своим снимком, — фото сверху, название ниже. Заодно сообщает, на какой полосе встала глава.
 */
export function Opener({ kit, chapterKey, number, title, epigraph, photo }: { kit: PdfKit; chapterKey: string; number: number | null; title: string; epigraph?: string; photo?: PhotoItem }) {
  const { design: original, format, box, sizes: S, options, openerAt, italicBody } = kit;
  const image = photo ? options.images.get(photo.id) : undefined;
  const shot = image ? openerPhotoPlan(format, original) : null;
  const letterPlate = openLetterOpener(original.opener.art, box.w, box.h, !!photo, title, epigraph);
  const design = letterPlate ? openLetterComposition(original) : original;
  const { fill, align, art } = design.opener;
  const headingKit = letterPlate ? { ...kit, design } : kit;
  const velvetPlate = openerPlate(format, design, !!shot);
  // Название на снимке — светлым, что бы ни стояло в заливке главы (openerTextColors).
  const colors = openerTextColors(design, shot);
  const plate = letterPlate ?? opalPlate(art, box.w, openerAt.top, !!shot);
  const artShapes = [
    ...(art ? openerArtShapes(art, { w: box.w, h: box.h, flowTop: openerAt.top, k: openerAt.k, palette: colors, seed: number ?? 0 }) : []),
    ...(shot ? [] : openerEmblemShapes(design.emblem, { w: box.w, h: box.h, flowTop: openerAt.top, k: openerAt.k, palette: colors })),
  ];
  // Длинное название и эпиграф своей книги не должны выталкивать начальную полосу на вторую (то же правило — в HTML).
  const fit = openerFit(format, design, { title, epigraph, number, photo: !!shot });
  const material = openerMaterialBand(design.opener.materialBand, format, !!shot);
  // Колонцифра — цветом подписей полосы; где низ закрыт снимком или пластиной — на плашке: под снимком главы бумага
  // книги и её цвет, под пластиной на заливке — бумага и цвет заливки.
  const place = openerFolio(format, design.frame, shot && image ? (shot.card ?? shot.img) : null, [velvetPlate?.box, material, plate?.rect]);
  const folio = place === "shot" ? <Folio kit={kit} frame={design.frame} plate /> : <Folio kit={kit} frame={design.frame} color={colors.muted} plate={place === "plate"} paper={fill?.paper ?? kit.paper} />;
  return (
    <Page {...pageMark("opener", chapterKey)} size={kit.pageSize} style={{ ...kit.pagePadding, backgroundColor: fill?.paper ?? kit.paper }}>
      {art === "sunrise-quiet-sky" && !shot ? <Image fixed src={SUNRISE_WASH} style={{
        position:"absolute",left:0,top:0,width:mm(box.w+2*box.bleed),height:mm(box.h+2*box.bleed),
      }} /> : null}
      {material ? <Image fixed src={material.src} style={{ position: "absolute", left: mm(kit.bleed + material.x), top: mm(kit.bleed + material.y), width: mm(material.w), height: mm(material.h) }} /> : null}
      <PdfPageLayer shapes={[...artShapes, ...frameShapes(design.frame, box, colors)]} box={box} />
      {velvetPlate ? <Image fixed src={plateSource(velvetPlate)} style={{
        position:"absolute", top:mm(velvetPlate.box.y+box.bleed), left:mm(velvetPlate.box.x+box.bleed),
        width:mm(velvetPlate.box.w), height:mm(velvetPlate.box.h), objectFit:"cover",
      }} /> : null}
      {shot && image ? <OpenerPhoto kit={kit} shot={shot} image={image.data} /> : null}
      {plate ? <Image fixed src={plate.href} style={{ position: "absolute", left: mm(kit.bleed + plate.rect.x), top: mm(kit.bleed + plate.rect.y), width: mm(plate.rect.w), height: mm(plate.rect.h), objectFit: "contain" }} /> : null}
      <Text
        style={{ position: "absolute", top: 0, left: 0, fontSize: 1, color: fill?.paper ?? kit.paper }}
        render={({ pageNumber }) => {
          options.onChapterPage?.(chapterKey, pageNumber);
          return " ";
        }}
      />
      {folio}
      <Placed top={shot?.textTop ?? design.opener.top} align={align}>
        <ChapterMark kit={headingKit} colors={colors} number={number} />
        <BookText language={kit.content.language} hyphenationCallback={noHyphens} style={{ ...textFace(design.display, fit.titleSize), lineHeight: OPENER.title.lineHeight, textAlign: align, color: colors.ink, maxWidth: OPENER.title.maxWidth }}>{title}</BookText>
        {design.opener.vignette === false ? <View style={{ height: S.vignetteGap }} /> : <Vignette kit={kit} rule={VIGNETTE_RULE.opener} colors={colors} align={align} />}
        {epigraph ? (
          <BookText language={kit.content.language} hyphenationCallback={noHyphens} style={{ ...italicBody, fontSize: S.epigraph, lineHeight: OPENER.epigraph.lineHeight, textAlign: align, color: colors.muted, maxWidth: `${balancedShare(design, epigraph, S.epigraph, textArea(format).w * MM_TO_PT, parseFloat(OPENER.epigraph.maxWidth[align]) / 100) * 100}%`, ...(fit.epigraphLines ? { maxLines: fit.epigraphLines, textOverflow: "ellipsis" as const } : {}) }}>{epigraph}</BookText>
        ) : null}
      </Placed>
    </Page>
  );
}

/**
 * Заголовок главы над текстом — у книги с началом главы inline (BookContent.chapterStart): номер, название, виньетка и эпиграф
 * вверху первой полосы текста, мельче, чем на начальной полосе (lib/book/chapter-head.ts). Сообщает полосу главы
 * (marked = false — нет: глава открылась фото на всю страницу, полоса главы — оно).
 */
export function ChapterHead({ kit, chapterKey, number, title, epigraph, marked = true }: { kit: PdfKit; chapterKey: string; number: number | null; title: string; epigraph?: string; marked?: boolean }) {
  const { design, sizes: S, italicBody } = kit;
  const { align } = design.opener;
  const colors = design.palette;
  const H = chapterHeadSizes(S);
  return (
    <View {...zone(`c|${chapterKey}`)} wrap={false} style={{ alignItems: align === "left" ? "flex-start" : "center", marginBottom: H.after }}>
      {marked ? <ChapterPageMark kit={kit} chapterKey={chapterKey} /> : null}
      <ChapterMark kit={kit} colors={colors} number={number} numeralSize={H.numeral} />
      <BookText language={kit.content.language} hyphenationCallback={noHyphens} style={{ ...textFace(design.display, H.title), lineHeight: OPENER.title.lineHeight, textAlign: align, color: colors.ink, maxWidth: OPENER.title.maxWidth }}>{title}</BookText>
      {design.opener.vignette === false ? <View style={{ height: S.vignetteGap }} /> : <Vignette kit={kit} rule={VIGNETTE_RULE.opener} colors={colors} align={align} />}
      {epigraph ? (
        <BookText language={kit.content.language} hyphenationCallback={noHyphens} style={{ ...italicBody, fontSize: S.epigraph, lineHeight: OPENER.epigraph.lineHeight, textAlign: align, color: colors.muted, maxWidth: OPENER.epigraph.maxWidth[align], marginBottom: S.body * CHAPTER_HEAD.epigraphGap }}>{epigraph}</BookText>
      ) : null}
    </View>
  );
}

/** Невидимая метка: на какой полосе встала глава без начальной полосы (номера оглавления, переход к главе). */
export function ChapterPageMark({ kit, chapterKey }: { kit: PdfKit; chapterKey: string }) {
  return (
    <Text
      style={{ position: "absolute", top: 0, left: 0, fontSize: 1, color: kit.paper }}
      render={({ pageNumber }) => {
        kit.options.onChapterPage?.(chapterKey, pageNumber);
        return " ";
      }}
    />
  );
}
