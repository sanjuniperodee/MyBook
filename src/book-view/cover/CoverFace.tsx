import type { Locale } from "@/i18n/config";
import type { CoverMeta } from "@/lib/book/covers/meta";
import type { CoverTemplate, CoverTextStyle } from "@/lib/book/covers/types";
import { cssFont, pdfLineCss } from "@/lib/book/fonts";
import { printableText } from "@/lib/book/printable";
import { coverArtUrl } from "@/lib/urls";
import { cn } from "@/lib/class-names";
import { fitWordSize } from "@/lib/book/word-fit";
import { templateTextLayout } from "@/lib/book/cover-design/template-text";
import { boardOf, getFormat, MM_TO_PT } from "@/lib/book/formats";

/**
 * Лицевая сторона обложки по метаданным шаблона: фон — кэшируемая картинка /api/covers (или готовый SVG
 * с фото клиента), текст — HTML поверх. Каталог шаблонов с рисунками этот модуль не импортирует.
 */
function textCss(s: CoverTextStyle, align: CoverTemplate["align"] = "center", size = s.size): React.CSSProperties {
  return {
    fontFamily: cssFont(s.font),
    // Строки — на местах строк PDF (без полуинтерлиньяжа CSS).
    ...pdfLineCss(s.font),
    fontSize: `${size * 100}cqw`,
    color: s.color,
    fontWeight: s.weight ?? 400,
    fontStyle: s.italic ? "italic" : "normal",
    textTransform: s.upper ? "uppercase" : "none",
    letterSpacing: s.tracking ? `${s.tracking}em` : undefined,
    lineHeight: s.lineHeight ?? 1.2,
    textAlign: align,
    overflowWrap: "anywhere",
  };
}

/** Толщина линии-украшения в PDF (pdf/cover.tsx: CoverOrnament), pt. */
export const ORNAMENT_LINE_PT = 0.6;

/**
 * Украшение над именами — как CoverOrnament у PDF: всё в долях size; линия — 4 size шириной (не сжимается, выходит за
 * блок по центру) и ORNAMENT_LINE_PT толщиной — line задаёт её в единицах контейнера, без неё 1 px.
 */
export function Ornament({ kind, color, size = "3.5cqw", line }: NonNullable<CoverTemplate["ornament"]> & { size?: string; line?: string }) {
  if (kind === "line") return <span style={{ display: "block", flexShrink: 0, width: `calc(${size} * 4)`, height: line ?? 1, background: color }} />;
  if (kind === "dots")
    return (
      <span style={{ display: "flex", flexShrink: 0 }}>
        {[0, 1, 2].map((i) => (
          <span key={i} style={{ width: `calc(${size} * 0.28)`, height: `calc(${size} * 0.28)`, margin: `0 calc(${size} * 0.22)`, borderRadius: 99, background: color }} />
        ))}
      </span>
    );
  const d =
    kind === "heart"
      ? "M0.5,0.92 C0.2,0.72 0,0.52 0,0.3 C0,0.12 0.14,0 0.3,0 C0.4,0 0.47,0.06 0.5,0.15 C0.53,0.06 0.6,0 0.7,0 C0.86,0 1,0.12 1,0.3 C1,0.52 0.8,0.72 0.5,0.92Z"
      : "M0.5,0 L0.58,0.42 L1,0.5 L0.58,0.58 L0.5,1 L0.42,0.58 L0,0.5 L0.42,0.42Z";
  return (
    <svg viewBox="0 0 1 1" style={{ width: size, height: size }} aria-hidden>
      <path d={d} fill={color} />
    </svg>
  );
}

/** Текст лицевой стороны: заголовок, подзаголовок, орнамент и имена. Размеры — в cqw от ширины лицевой стороны. */
export function CoverText({
  template,
  language,
  title: rawTitle,
  subtitle: rawSubtitle,
  names: rawNames,
  titlePlaceholder = "…",
  format = "a5",
}: {
  template: CoverMeta;
  language?: Locale;
  title: string;
  subtitle?: string;
  names?: string;
  titlePlaceholder?: string;
  /** Формат книги: область текста прижимается в безопасную зону её крышки — как в PDF. */
  format?: string;
}) {
  // Как в PDF: эмодзи не печатаются — и на превью их нет.
  const title = printableText(rawTitle);
  const subtitle = rawSubtitle && printableText(rawSubtitle);
  const names = rawNames && printableText(rawNames);
  // Как в PDF: область текста — в безопасной зоне крышки, кегли — общим множителем, чтобы текст поместился.
  const { area: ta, scale } = templateTextLayout(template, { title: title || titlePlaceholder, subtitle: subtitle || "", names: names || "" }, boardOf(getFormat(format)));
  const align = template.align ?? "center";
  const justify = template.justify === "center" ? "center" : template.justify === "start" ? "flex-start" : "flex-end";
  const items = align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center";
  const ornament = template.ornament && names ? (
    <div style={{ margin: "3cqw 0", display: "flex", justifyContent: items }}>
      <Ornament {...template.ornament} line={`${(ORNAMENT_LINE_PT / (boardOf(getFormat(format)).w * MM_TO_PT)) * 100}cqw`} />
    </div>
  ) : (
    <div style={{ height: "3.5cqw" }} />
  );
  // Кегль — с подбором по самому длинному слову (как в PDF): иначе браузер рвёт длинное слово по буквам.
  const css = (s: CoverTextStyle, text: string) => textCss(s, align, fitWordSize(text, s, s.size * scale, ta.w));
  const namesLine = names ? <div style={css(template.names, names)}>{names}</div> : null;
  return (
    <div
      lang={language}
      className="absolute flex flex-col"
      style={{ left: `${ta.x * 100}%`, top: `${ta.y * 100}%`, width: `${ta.w * 100}%`, height: `${ta.h * 100}%`, justifyContent: justify, alignItems: items }}
    >
      {template.namesFirst ? namesLine : null}
      {template.namesFirst ? ornament : null}
      <div style={{ ...css(template.title, title || titlePlaceholder), alignSelf: "stretch" }}>{title || titlePlaceholder}</div>
      {subtitle ? <div style={{ ...css(template.subtitle, subtitle), alignSelf: "stretch", marginTop: "1.5cqw" }}>{subtitle}</div> : null}
      {template.namesFirst ? null : ornament}
      {template.namesFirst ? null : namesLine}
    </div>
  );
}

export interface CoverFaceProps {
  template: CoverMeta;
  language?: Locale;
  format?: string;
  title: string;
  subtitle?: string;
  names?: string;
  /** Готовый SVG лица с фото клиента; без него фон — картинка /api/covers. */
  svg?: string | null;
  className?: string;
  /** Без фактуры — быстрее для множества мелких превью. */
  lite?: boolean;
  /** Обложка в первом экране: фон грузится сразу и с высоким приоритетом. */
  priority?: boolean;
  titlePlaceholder?: string;
  /** Подсказка для шаблона «с фото», пока фото нет. */
  photoHint?: string;
}

export function CoverFace({ language, template, format: formatId = "a5", title, subtitle, names, svg, className, lite, priority, titlePlaceholder = "…", photoHint }: CoverFaceProps) {
  const format = getFormat(formatId);
  // Пропорции — крышки, как в печати (её рисует и /api/covers), а не страницы блока.
  const board = boardOf(format);
  return (
    <div
      lang={language}
      className={cn("relative overflow-hidden select-none", className)}
      style={{ aspectRatio: `${board.w} / ${board.h}`, containerType: "inline-size", background: template.swatch }}
    >
      {svg ? (
        <div className="absolute inset-0 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- SVG-фон: next/image его не оптимизирует, а кэширует браузер
        <img
          src={coverArtUrl(template, format.id, lite)}
          alt=""
          aria-hidden
          draggable={false}
          decoding="async"
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          className="absolute inset-0 h-full w-full"
        />
      )}
      {template.requiresPhoto && !svg && photoHint ? (
        <div className="absolute inset-x-0 top-[3%] flex justify-center">
          <span className="rounded-full bg-black/45 px-[3cqw] py-[1cqw] text-[3.2cqw] text-white backdrop-blur-sm">{photoHint}</span>
        </div>
      ) : null}
      <CoverText template={template} title={title} subtitle={subtitle} names={names} titlePlaceholder={titlePlaceholder} format={format.id} />
    </div>
  );
}
