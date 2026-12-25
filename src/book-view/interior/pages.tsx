/**
 * HTML-страницы книги по дизайну оформления — та же вёрстка, что в PDF для типографии
 * (modules/production/infrastructure/pdf/interior/): те же кегли и отбивки из interiorSizes,
 * та же графика из interior-art. Размеры задаются через PageUnits, поэтому одни и те же компоненты
 * рисуют и превью в редакторе (пиксели), и масштабируемые миниатюры в выборе оформления (cqw).
 *
 * Куски страниц — рядом: graphics (рисунки), typography (начертания), answer-block и entry (ответ),
 * folio (колонцифра и колонтитул), surface (страница и полоса набора), kit (дизайн, формат, единицы).
 */
import type { CSSProperties, ReactNode } from "react";
import { bookMessagesFor } from "@/i18n/messages/partial";
import { endPageText } from "@/lib/book/end-page";
import { chapterMark, PAPER, PHOTO_COLORS, type InteriorPalette } from "@/lib/book/interiors";
import { openerArtShapes, openerEmblemShapes, titleEmblemShapes } from "@/lib/book/interior-art";
import { editorialProfile } from "@/lib/book/editorial-edition";
import { folioArtwork, folioMark, folioPhotoMounts, occupiedPhotoBoxes, tocAlign, tocLeader } from "@/lib/book/editorial-edition/plan";
import { opalPlate } from "@/lib/book/design-proofs/opal-herbarium";
import { openLetterComposition, openLetterOpener } from "@/lib/book/interior-art/openletter";
import { openerFlow, textArea, pageSide } from "@/lib/book/page-geometry";
import { dedicationFit } from "@/lib/book/dedication-fit";
import { balancedShare } from "@/lib/book/balance";
import { openerPlate } from "@/lib/book/opener-plate";
import { openerFit } from "@/lib/book/opener-fit";
import { openerMaterialBand } from "@/lib/book/opener-material-band";
import { CHAPTER_HEAD, chapterHeadSizes } from "@/lib/book/chapter-head";
import { MM_TO_PT, print, type Rect } from "@/lib/book/formats";
import { fitWordSize } from "@/lib/book/word-fit";
import { cropOr, fillFocus, type PhotoCrop } from "@/lib/book/photo-crop";
import { OPENER_FOCUS, openerPhotoPlan, openerTextColors, photoArea, photoPagePlan, type OpenerPhotoPlan } from "@/lib/book/photo-pages";
import { DISPLAY_TOP, faceLineHeight, folioCovered, FRONT, OPENER, openerFolio, photoCaptionFace, quoteFace, TITLE_LAYOUT, TOC, tocNumbered, VIGNETTE_RULE } from "@/lib/book/typesetting";
import { cssFont, pdfLineCss, pdfLineTranslate } from "@/lib/book/fonts";
import { cn } from "@/lib/class-names";
import { hexAlpha } from "@/lib/color";
import { titleLineText } from "@/lib/book/title-line";
import { SUNRISE_WASH } from "@/lib/book/studies/sunrise-light-wash";
import { PageLayer, pageFrame, Vignette } from "./graphics";
import { ChapterTail, Divider, EntryBody, QuestionHeading, type SampleEntry } from "./entry";
import { gapAbove } from "./entry-gap";
import { breakBefore } from "./breaks";
import type { FlowDecisions } from "@/lib/book/flow-decisions";
import { SAMPLE_CHAPTER, sampleEntryId } from "./sample-ids";
import { Folio, folioText, RunningHead } from "./folio";
import { metricsOf, type PageKit } from "./kit";
import { PageImage, PageSurface, Placed, TextArea, type PageProps } from "./surface";
import { faceCss, italicBody, labelCss } from "./typography";
import { lineSpans } from "./lines";
import { faceSpec, italicSpec, textWidthPt } from "./text-specs";
import type { TextSpec } from "./line-breaker";

/** Доля ширины из maxWidth дизайна ("90%"). */
const share = (width: string) => parseFloat(width) / 100;

/**
 * Надпись полосы строками PDF: Text без переносов (noHyphens) шириной share полосы набора (у PDF — maxWidth), по
 * выравниванию; centered — у PDF Text в контейнере alignItems: center (сдвиг react-pdf, lineSpans). Разбивки нет —
 * текст как есть (строки ставит браузер).
 */
function displayText(kit: PageKit, text: string, spec: TextSpec, part: number, align: "left" | "center", opts: { centered?: boolean; maxLines?: number } = {}): ReactNode {
  return lineSpans({ kit, req: { text, spec, width: textWidthPt(kit) * part, hyphens: false, justify: false }, align, centered: opts.centered ?? align === "center", maxLines: opts.maxLines }) ?? text;
}

/** Снимок на начальной полосе: карточка с поворотом или снимок под обрез, затемнение внизу и графика поверх. */
function OpenerShot({ kit, shot, url, scene, crop }: { kit: PageKit; shot: OpenerPhotoPlan; url?: string; scene: number; crop?: PhotoCrop }) {
  const { format, u } = kit;
  return (
    <>
      {shot.card ? (
        <div
          className="absolute"
          style={{
            left: u.mm(shot.card.x),
            top: u.mm(shot.card.y),
            width: u.mm(shot.card.w),
            height: u.mm(shot.card.h),
            background: PHOTO_COLORS.card,
            border: `${u.pt(OPENER.cardBorder)} solid ${PHOTO_COLORS.openerCardEdge}`,
            transform: `rotate(${shot.card.rotate}deg)`,
          }}
        >
          <PageImage kit={kit} rect={{ x: shot.img.x - shot.card.x - OPENER.cardInsetHtml, y: shot.img.y - shot.card.y - OPENER.cardInsetHtml, w: shot.img.w, h: shot.img.h }} url={url} scene={scene} focus={cropOr(crop, OPENER_FOCUS)} />
        </div>
      ) : (
        <PageImage kit={kit} rect={shot.img} url={url} scene={scene} mask={shot.mask} focus={cropOr(crop, OPENER_FOCUS)} />
      )}
      {shot.shade ? (
        <div
          className="absolute"
          style={{
            left: u.mm(shot.img.x),
            top: u.mm(shot.img.y),
            width: u.mm(shot.img.w),
            height: u.mm(shot.img.h),
            background: `linear-gradient(to bottom, transparent ${shot.shade.from * 100}%, ${hexAlpha(shot.shade.color, shot.shade.opacity)})`,
          }}
        />
      ) : null}
      <PageLayer shapes={shot.over} format={format} />
    </>
  );
}

/** Номер главы: подпись («Глава 1») или крупная цифра — по дизайну. */
function ChapterMark({ kit, colors, number, numeralSize = kit.sizes.numeral }: { kit: PageKit; colors: InteriorPalette; number: number | null; numeralSize?: number }) {
  const { design, sizes: S, u } = kit;
  const mark = number ? chapterMark(design, number, bookMessagesFor(kit.language).chapter) : null;
  if (mark?.kind === "label")
    return <div style={{ ...(design.opener.kicker ? { ...faceCss(design.opener.kicker, S.kicker, u), lineHeight: faceLineHeight(design.opener.kicker) } : labelCss(kit, colors.accent)), color: colors.accent, marginBottom: u.pt(S.kickerGap) }}>{mark.text}</div>;
  if (mark?.kind === "numeral")
    return <div style={{ ...faceCss(design.opener.numeral ?? design.display, numeralSize, u), lineHeight: OPENER.numeral.lineHeight, color: colors.accent, marginBottom: u.pt(numeralSize * (design.opener.numeralAfter ?? OPENER.numeral.after)) }}>{mark.text}</div>;
  return null;
}

/**
 * Заголовок главы над текстом — у книги с началом главы inline (BookContent.chapterStart): номер, название, виньетка и
 * эпиграф вверху первой полосы текста, как в PDF (lib/book/chapter-head.ts).
 */
export function ChapterHead({ kit, number, title, epigraph, style }: { kit: PageKit; number: number | null; title: string; epigraph?: string; style?: CSSProperties }) {
  const { design, sizes: S, u } = kit;
  const { align } = design.opener;
  const colors = design.palette;
  const H = chapterHeadSizes(S);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: align === "left" ? "flex-start" : "center", textAlign: align === "left" ? "left" : "center", marginBottom: u.pt(H.after), breakInside: "avoid", ...style }}>
      <ChapterMark kit={kit} colors={colors} number={number} numeralSize={H.numeral} />
      <div style={{ ...faceCss(design.display, H.title, u), lineHeight: OPENER.title.lineHeight, color: colors.ink, maxWidth: OPENER.title.maxWidth, overflowWrap: "anywhere" }}>
        {displayText(kit, title, faceSpec(design.display, H.title), share(OPENER.title.maxWidth), align === "left" ? "left" : "center")}
      </div>
      {design.opener.vignette === false ? <div style={{ height: u.pt(S.vignetteGap) }} /> : <Vignette kit={kit} rule={VIGNETTE_RULE.opener} colors={colors} align={align} />}
      {epigraph ? (
        <div style={{ ...italicBody(kit, S.epigraph), lineHeight: OPENER.epigraph.lineHeight, color: colors.muted, maxWidth: OPENER.epigraph.maxWidth[align], marginBottom: u.pt(S.body * CHAPTER_HEAD.epigraphGap) }}>
          {displayText(kit, epigraph, italicSpec(kit, S.epigraph), share(OPENER.epigraph.maxWidth[align]), align === "left" ? "left" : "center")}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Начальная полоса главы: номер, название, виньетка, эпиграф и рисунок дизайна. photo — снимок главы
 * в оформлениях, где глава открывается фото (без url — пейзаж-заглушка для примеров).
 */
export function OpenerPage({ kit, number, title, epigraph, photo, folio, recto, className, style }: PageProps & { number: number | null; title: string; epigraph?: string; photo?: { url?: string; crop?: PhotoCrop }; /** Номер полосы в книге; нет — без колонцифры. */ folio?: number; recto?: boolean }) {
  const { design: original, format, sizes: S, u } = kit;
  const shot = photo ? openerPhotoPlan(format, original) : null;
  const letterPlate = openLetterOpener(original.opener.art, format.widthMm, format.heightMm, !!photo, title, epigraph);
  const design = letterPlate ? openLetterComposition(original) : original;
  const { fill, align, art } = design.opener;
  const flow = openerFlow(format, design);
  const dawn = art === "sunrise-quiet-sky" && !shot;
  const velvetPlate = openerPlate(format, design, !!shot);
  const headingKit = letterPlate ? { ...kit, design } : kit;
  // Название на снимке — светлым, что бы ни стояло в заливке главы (как в PDF).
  const colors = openerTextColors(design, shot);
  const fit = openerFit(format, design, { title, epigraph, number, photo: !!shot });
  const material = openerMaterialBand(design.opener.materialBand, format, !!shot);
  const plate = letterPlate ?? opalPlate(art, format.widthMm, flow.top, !!shot);
  const folioAt = openerFolio(format, design.frame, shot ? (shot.card ?? shot.img) : null, [velvetPlate?.box, material, plate?.rect]);
  // Ширина эпиграфа — без висячего последнего слова, как в PDF.
  const epigraphShare = epigraph ? balancedShare(design, epigraph, S.epigraph, textArea(format).w * MM_TO_PT, share(OPENER.epigraph.maxWidth[align])) : 1;
  const shapes = [
    ...(art ? openerArtShapes(art, { w: format.widthMm, h: format.heightMm, flowTop: flow.top, k: flow.k, palette: colors, seed: number ?? 0 }) : []),
    ...(shot ? [] : openerEmblemShapes(design.emblem, { w: format.widthMm, h: format.heightMm, flowTop: flow.top, k: flow.k, palette: colors })),
    ...pageFrame(headingKit, colors),
    ...(shot?.under ?? []),
  ];
  return (
    <PageSurface kit={kit} paper={fill?.paper} shapes={dawn ? undefined : shapes} className={className} style={style}>
      {dawn ? <>
        {/* eslint-disable-next-line @next/next/no-img-element -- local illustration, same bytes used in PDF */}
        <img src={SUNRISE_WASH} alt="" aria-hidden className="absolute inset-0 h-full w-full" />
        <PageLayer shapes={shapes} format={format} />
      </> : null}
      {material ? <div aria-hidden="true" className="absolute" style={{ left: u.mm(material.x), top: u.mm(material.y), width: u.mm(material.w), height: u.mm(material.h), backgroundImage: `url(${material.src})`, backgroundSize: "100% 100%", pointerEvents: "none" }} /> : null}
      {velvetPlate ? <PageImage kit={kit} rect={velvetPlate.box} url={velvetPlate.url} scene={number ?? 0} /> : null}
      {shot ? <OpenerShot kit={kit} shot={shot} url={photo?.url} scene={number ?? 0} crop={photo?.crop} /> : null}
      {plate ? <PageImage kit={kit} rect={plate.rect} url={plate.href} scene={0} contain /> : null}
      <TextArea kit={kit} className="flex flex-col">
        <Placed top={shot?.textTop ?? design.opener.top} align={align}>
          <ChapterMark kit={headingKit} colors={colors} number={number} />
          <div style={{ ...faceCss(design.display, fit.titleSize, u), lineHeight: OPENER.title.lineHeight, color: colors.ink, maxWidth: OPENER.title.maxWidth, overflowWrap: "anywhere" }}>
            {displayText(kit, title, faceSpec(design.display, fit.titleSize), share(OPENER.title.maxWidth), align === "left" ? "left" : "center")}
          </div>
          {design.opener.vignette === false ? <div style={{ height: u.pt(S.vignetteGap) }} /> : <Vignette kit={kit} rule={VIGNETTE_RULE.opener} colors={colors} align={align} />}
          {epigraph ? (
            <div style={{ ...italicBody(kit, S.epigraph), lineHeight: OPENER.epigraph.lineHeight, color: colors.muted, maxWidth: `${epigraphShare * 100}%`,
                // Without the PDF line breaker (thumbnail or fonts still loading), do not let a long
                // quote cross a bottom-aligned picture. The number of lines comes from the same fit as print.
                ...((shot?.textBottom !== undefined || velvetPlate !== null) && fit.epigraphLines && !kit.breaker
                  ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: fit.epigraphLines, overflow: "hidden" } : {}),
              }}>
              {displayText(kit, epigraph, italicSpec(kit, S.epigraph), epigraphShare, align === "left" ? "left" : "center", { maxLines: fit.epigraphLines || undefined })}
            </div>
          ) : null}
        </Placed>
      </TextArea>
      {folio !== undefined ? (
        folioAt === "shot" ? (
          <Folio kit={kit} recto={recto ?? folio % 2 === 1} frame={design.frame} plate>
            {folioText(design, folio)}
          </Folio>
        ) : (
          <Folio kit={kit} recto={recto ?? folio % 2 === 1} frame={design.frame} color={colors.muted} plate={folioAt === "plate"} paper={fill?.paper}>
            {folioText(design, folio)}
          </Folio>
        )
      ) : null}
    </PageSurface>
  );
}

export interface PagePhoto {
  id: string;
  /** Адрес снимка; без него — пейзаж-заглушка (примеры в выборе оформления). */
  url?: string;
  width: number;
  height: number;
  caption: string;
  layout: "full" | "bleed" | "half" | "grid";
  /** Кадр автора (photo-crop.ts); нет — по центру. */
  crop?: PhotoCrop;
  /** Фото на всю страницу целиком, без обрезки. */
  contain?: boolean;
  /** Точка кадра из редактора фото в ответе (фото на всю страницу из истории). */
  inline?: { focusX?: number; focusY?: number } | null;
}

/** Фотостраница: снимки, рамки и подписи по раскладке photo-pages — как в PDF. */
export function PhotoPage({ kit, photos, scene = 0, folio, className, style }: PageProps & { photos: PagePhoto[]; /** С какого пейзажа-заглушки начинать. */ scene?: number; /** Номер полосы в книге; нет — без колонцифры. */ folio?: number }) {
  const { design, format, sizes: S, u } = kit;
  const number = (plate: boolean, paper?: string, solid = false, avoid?: Rect | null) =>
    folio !== undefined ? (
      <Folio kit={kit} recto={folio % 2 === 1} plate={plate} paper={paper} solid={solid} avoid={avoid}>
        {folioText(design, folio)}
      </Folio>
    ) : null;
  // Один снимок «под обрез» — на весь лист, как в PDF (photo-page.tsx), а не в полосе фотостраницы.
  if (photos.length === 1 && photos[0].layout === "bleed")
    return (
      <PageSurface kit={kit} className={className} style={style}>
        {/* С вылетами, как лист PDF (154×216 при A5): кадр совпадает до миллиметра, лишнее срезает край страницы. */}
        <PageImage kit={kit} rect={{ x: -print.bleedMm, y: -print.bleedMm, w: format.widthMm + print.bleedMm * 2, h: format.heightMm + print.bleedMm * 2 }} url={photos[0].url} scene={scene} focus={photos[0].contain ? undefined : fillFocus(photos[0])} contain={photos[0].contain} />
        {number(true, PAPER)}
      </PageSurface>
    );
  const plan = photoPagePlan(photos, photoArea(format), design, S);
  const edition = editorialProfile(design);
  const under = edition ? [...(design.editorialCustomFrame ? plan.under : folioPhotoMounts(edition, plan.cells)), ...folioArtwork(edition, "photos", format, occupiedPhotoBoxes(plan.cells))] : plan.under;
  const face = photoCaptionFace(design);
  // Подпись стоит абсолютно: сдвиг строки к месту PDF — translate (top у неё свой).
  const caption = (size: number): CSSProperties => ({
    ...(face.label ? { ...labelCss(kit, face.color, size), lineHeight: face.lineHeight } : { ...faceCss(face.face, size, u), lineHeight: face.lineHeight, color: face.color }),
    ...pdfLineTranslate(face.label ? design.label.font : face.face.font),
    position: "absolute",
  });
  return (
    <PageSurface kit={kit} paper={edition?.palette.ground ?? design.photos.paper} shapes={under} className={className} style={style}>
      {plan.cells.map((c, i) => {
        const p = photos.find((x) => x.id === c.id)!;
        return <PageImage key={c.id} kit={kit} rect={c.img} url={p.url} scene={scene + i} focus={c.fit === "cover" ? fillFocus(p) : p.crop} contain={p.contain} />;
      })}
      <PageLayer shapes={edition && !design.editorialCustomFrame ? [] : plan.over} format={format} />
      {plan.cells.map((c) =>
        c.caption ? (
          <div
            key={`cap-${c.id}`}
            className={cn("absolute text-center", c.caption.inside ? "truncate" : "line-clamp-3")}
            style={{ ...caption(c.caption.size), ...(edition && !design.editorialCustomFrame ? { color: edition.palette.ink } : {}), left: u.mm(c.caption.box.x), top: u.mm(c.caption.box.y), width: u.mm(c.caption.box.w) }}
          >
            {c.caption.text}
          </div>
        ) : null,
      )}
      {number(!!edition || plan.cells.some((c) => folioCovered(format, c.img)), edition?.palette.ground ?? design.photos.paper, !!edition, edition && folioMark(edition, "photos", format, occupiedPhotoBoxes(plan.cells)))}
    </PageSurface>
  );
}

/** Титульный лист; композиция — по дизайну (titlePage.layout), как в PDF. */
export function TitlePage({ kit, title, subtitle, author, year, className, style }: PageProps & { title: string; subtitle: string; author: string; year: number }) {
  const { design, format, sizes: S, u } = kit;
  const edition = editorialProfile(design);
  // Титул на картине (titlePage.scene) — та же сцена, место и цвета текста, что у начала главы, как в PDF.
  const scene = design.titlePage?.scene && !edition ? openerPlate(format, design, false) : null;
  const P = scene && design.opener.fill ? design.opener.fill : edition ? { ...design.palette, ink: edition.palette.ink, accent: edition.palette.accent, muted: edition.palette.accent, rule: edition.palette.soft } : design.palette;
  const layout = design.titlePage?.layout ?? "center";
  const scale = metricsOf(kit).scale;
  // Кегль — с подбором по самому длинному слову в ширину полосы набора, как в PDF (иначе слово обрезается).
  // Строки — как у PDF: по центру — в контейнере alignItems: center (Placed), влево — во всю ширину полосы набора.
  const align = layout === "center" ? "center" : "left";
  const titleEl = (size: number) => {
    const fitted = fitWordSize(title, design.display, size, textArea(format).w * MM_TO_PT);
    return (
      <div style={{ ...faceCss(design.display, fitted, u), lineHeight: layout === "stack" ? TITLE_LAYOUT.stackLineHeight : FRONT.title.lineHeight, color: design.titlePage?.color === "accent" ? P.accent : P.ink, overflowWrap: "anywhere" }}>
        {displayText(kit, title, faceSpec(design.display, fitted), 1, align)}
      </div>
    );
  };
  const subtitleEl = subtitle ? (
    <div style={{ ...italicBody(kit, S.subtitle), color: P.muted, marginTop: u.pt(FRONT.subtitle.before + (layout === "stack" ? S.title * TITLE_LAYOUT.stackSubtitle : 0)), lineHeight: faceLineHeight(quoteFace(design)) }}>{displayText(kit, subtitle, italicSpec(kit, S.subtitle), 1, align)}</div>
  ) : null;
  const line = titleLineText(design, author);
  const authorEl = line ? <div style={labelCss(kit, P.muted)}>{line}</div> : null;
  const yearEl = <div style={labelCss(kit, P.muted, S.year)}>{year}</div>;
  let body: React.ReactNode;
  if (layout === "left")
    body = (
      <>
        <Placed top={DISPLAY_TOP.title} align="left">
          {titleEl(S.title)}
          {subtitleEl}
          <div style={{ width: u.pt(TITLE_LAYOUT.bar * scale), height: u.pt(TITLE_LAYOUT.barThickness), background: P.accent, margin: `${u.pt(S.vignetteGap)} 0` }} />
          {authorEl}
        </Placed>
        {yearEl}
      </>
    );
  else if (layout === "bottom")
    body = (
      <>
        {authorEl}
        <div className="flex-1" />
        {titleEl(S.title)}
        {subtitleEl}
        <div style={{ height: u.pt(S.vignetteGap * 2) }} />
        {yearEl}
      </>
    );
  else if (layout === "stack")
    body = (
      <>
        <div className="shrink-0" style={{ height: `${TITLE_LAYOUT.stackTop * 100}%` }} />
        {titleEl(S.title * TITLE_LAYOUT.stackScale)}
        {subtitleEl}
        <div className="flex-1" />
        <div style={{ height: u.pt(TITLE_LAYOUT.ruleThickness), background: P.ink, marginBottom: u.pt(S.vignetteGap * 0.7) }} />
        <div className="flex justify-between">
          {authorEl ?? <span />}
          {yearEl}
        </div>
      </>
    );
  else
    body = (
      <>
        <Placed top={scene ? design.opener.top : DISPLAY_TOP.title}>
          {titleEl(S.title)}
          {subtitleEl}
          {!edition && <Vignette kit={kit} rule={VIGNETTE_RULE.title} colors={P} />}
          {authorEl}
          {scene ? <div style={{ marginTop: u.pt(S.vignetteGap * 0.6) }}>{yearEl}</div> : null}
        </Placed>
        {scene ? null : <div className="text-center">{yearEl}</div>}
      </>
    );
  return (
    <PageSurface kit={kit} paper={scene ? design.opener.fill?.paper : edition?.palette.ground} shapes={edition ? folioArtwork(edition, "title", format) : [...titleEmblemShapes(design.emblem, layout, { w: format.widthMm, h: format.heightMm, palette: P }), ...pageFrame(kit, P)]} className={className} style={style}>
      {scene ? <PageImage kit={kit} rect={scene.box} url={scene.url} scene={0} /> : null}
      <TextArea kit={kit} className="flex flex-col">
        {body}
      </TextArea>
    </PageSurface>
  );
}

/** Посвящение; пустое — подсказкой (её в книге не будет). */
export function DedicationPage({ kit, text, placeholder, className, style }: PageProps & { text: string; placeholder?: string }) {
  const { design, format } = kit;
  const P = design.palette;
  // Длинное посвящение поднимается и уменьшается так же, как в PDF (dedication-fit.ts).
  const fit = dedicationFit(format, design, text);
  const width = balancedShare(design, text, fit.size, textArea(format).w * MM_TO_PT, share(FRONT.dedication.maxWidth));
  return (
    <PageSurface kit={kit} shapes={pageFrame(kit, P)} className={className} style={style}>
      <TextArea kit={kit} className="flex flex-col">
        <Placed top={fit.top}>
          <div style={{ ...italicBody(kit, fit.size), lineHeight: FRONT.dedication.lineHeight, color: P.ink, maxWidth: `${width * 100}%`, whiteSpace: "pre-line", overflowWrap: "anywhere", opacity: text ? 1 : 0.4 }}>
            {text ? displayText(kit, text, italicSpec(kit, fit.size), width, "center") : placeholder}
          </div>
        </Placed>
      </TextArea>
    </PageSurface>
  );
}

/** Оглавление. */
export function TocPage({ kit, entries, className, style, muted }: PageProps & { entries: { key?: string; title: string; number: number | null; level?: 0 | 1; page: number }[]; muted?: boolean }) {
  const { design, sizes: S, u } = kit;
  const edition = editorialProfile(design);
  const P = edition ? { ...design.palette, ink: edition.palette.ink, accent: edition.palette.accent, muted: edition.palette.accent, rule: edition.palette.soft } : design.palette;
  const scale = metricsOf(kit).scale;
  return (
    <PageSurface kit={kit} paper={edition?.palette.ground} shapes={edition && folioArtwork(edition, "toc", kit.format)} className={className} style={style}>
      <TextArea kit={kit} className="overflow-hidden" style={{ opacity: muted ? 0.4 : 1 }}>
        <div style={{ ...faceCss(design.display, S.tocTitle, u), lineHeight: faceLineHeight(design.display), color: P.ink, textAlign: edition ? tocAlign(edition) : design.opener.align === "left" ? "left" : "center", marginTop: u.pt(TOC.title.before * scale), marginBottom: u.pt(TOC.title.after * scale) }}>
          {bookMessagesFor(kit.language).toc}
        </div>
        {entries.map((e) => (
          <div key={e.key ?? e.number ?? "gallery"} className="flex items-end" style={{ fontFamily: cssFont(design.type.body), ...pdfLineCss(design.type.body), fontSize: u.pt(S.body), lineHeight: faceLineHeight({ font: design.type.body, weight: 400 }), marginBottom: u.pt(TOC.entry.after * scale), paddingLeft: e.level ? u.pt(TOC.entry.indent * scale) : 0 }}>
            <span className="truncate" style={{ color: e.level ? P.muted : P.ink, maxWidth: TOC.entry.maxWidth }}>
              {e.number && tocNumbered(design) ? `${e.number}. ` : ""}
              {e.title}
            </span>
            <span className="min-w-0 flex-1" style={{ borderBottom: `${u.pt(TOC.leader.width)} ${edition ? tocLeader(edition) : "dotted"} ${P.rule}`, margin: `0 ${u.pt(TOC.leader.side)} ${u.pt(TOC.leader.bottom)}` }} />
            <span style={{ color: P.muted }}>{e.page}</span>
          </div>
        ))}
      </TextArea>
    </PageSurface>
  );
}

/** Последняя страница: «Продолжение следует…» (своя фраза автора, пустая — без фразы) и год. */
export function EndPage({ kit, year, text: own, className, style }: PageProps & { year: number; text?: string | null }) {
  const { design, sizes: S } = kit;
  const P = design.palette;
  const text = endPageText(own, bookMessagesFor(kit.language).theEnd);
  return (
    <PageSurface kit={kit} shapes={pageFrame(kit, P)} className={className} style={style}>
      <TextArea kit={kit} className="flex flex-col">
        <Placed top={DISPLAY_TOP.end}>
          <Vignette kit={kit} rule={VIGNETTE_RULE.end} colors={P} />
          {text ? <div style={{ ...italicBody(kit, S.end), color: P.ink, lineHeight: faceLineHeight(quoteFace(design)), overflowWrap: "break-word" }}>{displayText(kit, text, italicSpec(kit, S.end), 1, "center")}</div> : null}
          <div style={{ ...labelCss(kit, P.muted), marginTop: kit.u.pt(FRONT.endYear.before) }}>{year}</div>
        </Placed>
      </TextArea>
    </PageSurface>
  );
}

/**
 * Страница текста главы для миниатюр: заголовки, абзацы, колонтитул и колонцифра. Текст режется
 * по строкам как в книге — через CSS-колонки размером с полосу набора (видна только первая).
 */
export function TextPage({ kit, entries, folio, bookTitle, chapterTitle, recto, leadIn, chapterHead, column = 0, tail = false, flow, className, style }: PageProps & {
  entries: SampleEntry[];
  /** Решения доводки — полосы, как у PDF (kit.breaks — разрывы, InteriorSpread: sampleFlow); нет — полосы браузера. */
  flow?: FlowDecisions;
  /** Какую полосу потока текста показать (0 — первую): продолжение главы на следующей полосе. */
  column?: number;
  /** После текста — концовка главы (в примере вся глава). */
  tail?: boolean;
  /** Номер и название главы над текстом — начало главы inline (BookContent.chapterStart). */
  chapterHead?: { number: number | null; title: string; epigraph?: string };
  folio: number;
  bookTitle: string;
  chapterTitle: string;
  recto: boolean;
  /** Это первая страница главы: капитель в начале первого ответа. */
  leadIn: boolean;
}) {
  const { design, sizes: S, u } = kit;
  const area = textArea(kit.format);
  const side = pageSide(kit.format);
  const textW = area.w;
  return (
    <PageSurface kit={kit} className={className} style={style}>
      <RunningHead kit={kit} bookTitle={bookTitle} chapterTitle={chapterTitle} recto={recto} />
      <TextArea kit={kit} className="overflow-hidden">
        <div
          style={{
            width: u.mm(textW),
            // Полосы по разбивке, как у PDF: разрывы ставят блоки, колонка с запасом — браузер сам не ломает.
            height: u.mm(flow ? area.h + 12 : area.h),
            columnWidth: u.mm(textW),
            columnGap: u.mm(side * 2),
            columnFill: "auto",
            // Без переноса висячих строк: WebKit (Safari, браузеры на iPhone), перенося по widows две последние строки
            // абзаца в следующую колонку, ставит следующий абзац на строку выше — строки налезают друг на друга.
            widows: 1,
            orphans: 1,
            transform: column ? `translateX(calc(${-column} * (${u.mm(textW)} + ${u.mm(side * 2)})))` : undefined,
          }}
        >
          {chapterHead ? <ChapterHead kit={kit} {...chapterHead} /> : null}
          {flow
            ? entries.map((e, i) => {
                // Как ответ в превью редактора и Entry у PDF: отбивка — полем заголовка или разделителя, разрывы — kit.breaks.
                const id = sampleEntryId(i);
                const breaks = i > 0 && (!!e.pageBreak || flow.breakBefore.has(id));
                const gap = gapAbove(i === 0 || breaks ? 0 : e.heading ? S.beforeHeading : S.beforeHeadless, u.pt);
                const head = e.heading ? (
                  <QuestionHeading kit={kit} data-flow={`h:${id}`} {...gap.attrs} style={{ ...gap.style, ...breakBefore(kit, `h:${id}`) }}>
                    {e.heading}
                  </QuestionHeading>
                ) : i > 0 && !e.continued ? (
                  <Divider kit={kit} data-flow={`h:${id}`} {...gap.attrs} style={{ ...gap.style, ...breakBefore(kit, `h:${id}`) }} />
                ) : undefined;
                return (
                  <EntryBody
                    key={i}
                    kit={kit}
                    entry={e}
                    id={id}
                    flow={flow}
                    leadIn={leadIn && design.leadIn && i === 0 && !e.continued}
                    start={leadIn && i === 0 && !e.continued}
                    fresh={i === 0 && !chapterHead && !e.heading}
                    head={head}
                  />
                );
              })
            : entries.map((e, i) => (
            <div key={i} style={{ marginTop: i === 0 || e.pageBreak ? 0 : u.pt(e.heading ? S.beforeHeading : S.beforeHeadless), breakBefore: i > 0 && e.pageBreak ? "column" : undefined }}>
              <EntryBody
                kit={kit}
                entry={e}
                leadIn={leadIn && design.leadIn && i === 0 && !e.continued}
                start={leadIn && i === 0 && !e.continued}
                fresh={(i === 0 && !chapterHead) || !!e.pageBreak}
                head={e.heading ? <QuestionHeading kit={kit}>{e.heading}</QuestionHeading> : i > 0 && !e.continued ? <Divider kit={kit} /> : undefined}
              />
            </div>
          ))}
          {tail && !flow?.noTail.has(SAMPLE_CHAPTER) ? <ChapterTail kit={kit} {...(flow ? { "data-flow": `t:${SAMPLE_CHAPTER}`, style: breakBefore(kit, `t:${SAMPLE_CHAPTER}`) } : {})} /> : null}
        </div>
      </TextArea>
      <Folio kit={kit} recto={recto}>
        {folioText(design, folio)}
      </Folio>
    </PageSurface>
  );
}
