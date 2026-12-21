import "server-only";
/* eslint-disable jsx-a11y/alt-text -- react-pdf Image не поддерживает alt */
import { Image, Page } from "@react-pdf/renderer";
import { BookText } from "../book-text";
import type { Style } from "@react-pdf/stylesheet";
import { mm } from "@/lib/book/formats";
import type { PhotoItem } from "@/lib/book/layout";
import { PAPER } from "@/lib/book/interiors";
import { editorialProfile } from "@/lib/book/editorial-edition";
import { folioArtwork, folioMark, folioPhotoMounts, occupiedPhotoBoxes } from "@/lib/book/editorial-edition/plan";
import { photoArea, photoPagePlan } from "@/lib/book/photo-pages";
import { folioCovered, photoCaptionFace } from "@/lib/book/typesetting";
import { face } from "@/modules/production/infrastructure/pdf/fonts";
import { PdfPageLayer } from "@/modules/production/infrastructure/pdf/art";
import { Folio } from "./folio";
import { labelStyle, noHyphens, pageMark, zone, type PdfKit } from "./kit";
import { ChapterPageMark } from "./opener";

/** Подпись под снимком: ручная, служебная или курсив — по дизайну (photoCaptionFace). */
function captionStyle(kit: PdfKit, size: number): Style {
  const caption = photoCaptionFace(kit.design);
  return caption.label
    ? { ...labelStyle(kit, caption.color, size), lineHeight: caption.lineHeight }
    : { ...face(caption.face.font, caption.face.weight, caption.face.italic), fontSize: size, lineHeight: caption.lineHeight, color: caption.color };
}

/**
 * Фотостраница: места, рамки и подписи — из photo-pages (та же раскладка у превью и у подготовки снимков).
 * chapterKey — глава, к которой относятся фото; без неё — галерея в конце книги. startsChapter — этим фото открывается
 * глава без начальной полосы: на нём метка главы (номера оглавления, переход к главе). Колонцифра — поверх снимков:
 * где снимок закрывает её место (под обрез — всегда), она на плашке.
 */
export function PhotoPage({ kit, group, chapterKey, startsChapter }: { kit: PdfKit; group: PhotoItem[]; chapterKey?: string; startsChapter?: boolean }) {
  const { design, format, bleed: B, box, sizes: S, options, pageSize } = kit;
  const kind = chapterKey === undefined ? pageMark("gallery") : pageMark("photo", chapterKey);
  const start = startsChapter && chapterKey !== undefined ? <ChapterPageMark kit={kit} chapterKey={chapterKey} /> : null;
  if (group.length === 1 && group[0].layout === "bleed") {
    const img = options.images.get(group[0].id);
    // fixed — снимок во весь лист не участвует в разбиении на страницы. Иначе react-pdf сравнивает его высоту
    // (yoga считает во float32) с высотой полосы (double): в квадрате 583,937… pt округляется вверх, снимок «выше
    // полосы», и всё после него уходит на следующую полосу, которую react-pdf отбрасывает.
    // «Целиком, без обрезки»: снимок вписан в лист по центру, по другой стороне — поля бумаги.
    const contain = group[0].inline?.pageFit === "contain" && img;
    const k = contain ? Math.min(pageSize.width / img.width, pageSize.height / img.height) : 1;
    const box = contain
      ? { width: img.width * k, height: img.height * k, left: (pageSize.width - img.width * k) / 2, top: (pageSize.height - img.height * k) / 2 }
      : { width: pageSize.width, height: pageSize.height, left: 0, top: 0 };
    return (
      <Page {...kind} size={pageSize} style={{ backgroundColor: PAPER }}>
        {start}
        {img ? <Image {...zone(`p|${group[0].id}`)} fixed src={{ data: img.data, format: "jpg" }} style={{ position: "absolute", ...box }} /> : null}
        <Folio kit={kit} plate paper={PAPER} />
      </Page>
    );
  }
  const plan = photoPagePlan(group, photoArea(format), design, S);
  const edition = editorialProfile(design);
  const under = edition ? [...(design.editorialCustomFrame ? plan.under : folioPhotoMounts(edition, plan.cells)), ...folioArtwork(edition, "photos", format, occupiedPhotoBoxes(plan.cells))] : plan.under;
  const paper = edition?.palette.ground ?? design.photos.paper ?? kit.paper;
  return (
    <Page {...kind} size={pageSize} style={{ backgroundColor: paper }}>
      {start}
      <PdfPageLayer shapes={under} box={box} />
      {plan.cells.map((c) => {
        const img = options.images.get(c.id);
        return img ? <Image key={c.id} {...zone(`p|${c.id}`)} src={{ data: img.data, format: "jpg" }} style={{ position: "absolute", left: mm(B + c.img.x), top: mm(B + c.img.y), width: mm(c.img.w), height: mm(c.img.h) }} /> : null;
      })}
      <PdfPageLayer shapes={edition && !design.editorialCustomFrame ? [] : plan.over} box={box} />
      {plan.cells.map((c) =>
        c.caption ? (
          <BookText language={kit.content.language}
            key={`cap-${c.id}`}
            hyphenationCallback={noHyphens}
            style={{ ...captionStyle(kit, c.caption.size), ...(edition && !design.editorialCustomFrame ? { color: edition.palette.ink } : {}), position: "absolute", left: mm(B + c.caption.box.x), top: mm(B + c.caption.box.y), width: mm(c.caption.box.w), textAlign: "center", maxLines: c.caption.inside ? 1 : 3, textOverflow: "ellipsis" }}
          >
            {c.caption.text}
          </BookText>
        ) : null,
      )}
      <Folio kit={kit} paper={paper} plate={!!edition || plan.cells.some((c) => folioCovered(format, c.img))} solid={!!edition} avoid={edition && folioMark(edition, "photos", format, occupiedPhotoBoxes(plan.cells))} />
    </Page>
  );
}
