import "server-only";
import type { Locale } from "@/i18n/config";
import { BookText } from "./book-text";
/* eslint-disable jsx-a11y/alt-text -- react-pdf Image не поддерживает alt */
import { Circle, Defs, Image, LinearGradient, Path, Rect, Stop, Svg, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/stylesheet";
import { gradDefs, gradFill } from "./grad";
import {
  layerDrawing,
  GRADIENT_FILL,
  gradientVector,
  layerRect,
  layerTextSize,
  printedLayerText,
  printedLayers,
  shapeElements,
  textCopies,
  type CoverDesign,
  type CoverLayer,
  type CoverTexts,
  type ImageLayer,
  type TextLayer,
} from "@/lib/book/cover-design";
import { mm, type Rect as MmRect } from "@/lib/book/formats";
import type { Shape } from "@/lib/book/interior-art";
import { face } from "./fonts";

/** На обложке переносов нет — как у текста шаблона. */
const noHyphens = (word: string) => [word];

const justify = { top: "flex-start", middle: "center", bottom: "flex-end" } as const;

/** Запас по высоте блока текста, pt: больше любой обложки — текст никогда не урезается. */
const OVERFLOW = 2000;

/**
 * Фигура interior-art → react-pdf (fill = GRADIENT_FILL — градиент слоя). o — непрозрачность слоя: react-pdf применяет
 * opacity узла View только к его собственной заливке, поэтому прозрачность слоя доводится до каждой фигуры.
 */
function shapeEl(shape: Shape, i: number, gradientId?: string, o = 1): React.ReactNode {
  const k = (shape.opacity ?? 1) * o;
  // Нулевую прозрачность react-pdf не отличает от отсутствующей (рисует сплошным) — такую фигуру просто не рисуем.
  if (k <= 0) return null;
  // Свой градиент фигуры (рисунки ИИ-дизайнера): заливка — ссылка на него в общем <Defs> рисунка (gradDefs).
  const s: Shape = shape.grad && shape.fill ? { ...shape, grad: undefined, fill: gradFill(shape) ?? shape.fill } : shape;
  const op = k === 1 ? undefined : k;
  if (s.kind === "circle") return <Circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill} fillOpacity={op} />;
  if (s.kind === "rect")
    return <Rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} fill={s.fill ?? "none"} fillOpacity={s.fill ? op : undefined} stroke={s.stroke} strokeWidth={s.width} strokeOpacity={s.stroke ? op : undefined} />;
  const fill = s.fill === GRADIENT_FILL && gradientId ? `url(#${gradientId})` : (s.fill ?? "none");
  return (
    <Path
      key={i}
      d={s.d}
      fill={fill}
      fillOpacity={s.fill ? op : undefined}
      stroke={s.stroke}
      strokeWidth={s.width}
      strokeOpacity={s.stroke ? op : undefined}
      strokeLinecap={s.round ? "round" : undefined}
      strokeLinejoin={s.round ? "round" : undefined}
      transform={s.transform}
    />
  );
}

/** Текст слоя: копии (тень, контур) и сам текст — одинаковые блоки на всю рамку, сдвинутые на копию. */
function TextLayerPdf({ layer, text, w, h, boardW, o, language }: { language: Locale; layer: TextLayer; text: string; w: number; h: number; boardW: number; o: number }) {
  const s = layer.style;
  const size = mm(s.size * boardW);
  // Кегль после подбора по длинному слову — как в HTML (layerTextSize); поля подложки — от кегля стиля.
  const fitted = mm(layerTextSize(layer, text) * boardW);
  const plate = s.plate;
  const pad = plate?.pad ? plate.pad * size : 0;
  const base: Style = {
    ...face(s.font, s.weight, s.italic ?? false),
    fontSize: fitted,
    lineHeight: s.lineHeight ?? 1.2,
    letterSpacing: (s.tracking ?? 0) * fitted,
    textTransform: s.upper ? "uppercase" : "none",
    textAlign: s.align,
    textDecoration: s.underline ? "underline" : "none",
  };
  // react-pdf урезает текст под высоту блока (с многоточием), а браузер даёт ему выйти за рамку. Чтобы печать совпала
  // с редактором, блок выше рамки на OVERFLOW с нужных сторон: выравнивание по верху, низу и центру остаётся тем же.
  const inner = mm(h) - pad * 2;
  const above = s.valign === "top" ? 0 : OVERFLOW;
  const below = s.valign === "bottom" ? 0 : OVERFLOW;
  const block = (dx: number, dy: number, color: string, opacity: number, key: string) => (
    <View key={key} style={{ position: "absolute", left: dx + pad, top: dy + pad - above, width: mm(w) - pad * 2, height: inner + above + below, flexDirection: "column", justifyContent: justify[s.valign] }}>
      <BookText language={language} hyphenationCallback={noHyphens} style={{ ...base, color, opacity }}>
        {text}
      </BookText>
    </View>
  );
  return (
    <>
      {plate ? <View style={{ position: "absolute", left: 0, top: 0, width: mm(w), height: mm(h), backgroundColor: plate.color, opacity: plate.opacity * o, borderRadius: plate.radius ? mm(plate.radius * boardW) : 0 }} /> : null}
      {textCopies(s).map((c, i) => block(c.dx * fitted, c.dy * fitted, c.color, c.opacity * o, `c${i}`))}
      {block(0, 0, s.color, o, "t")}
    </>
  );
}

/** Скругление снимка по маске, pt — как в HTML (maskRadius). */
function imageRadius(l: ImageLayer, w: number, h: number): Style {
  const m = Math.min(w, h);
  if (l.mask === "circle") return { borderRadius: mm(m / 2) };
  if (l.mask === "rounded") return { borderRadius: mm((l.radius ?? 0.08) * m) };
  if (l.mask === "arch") {
    const a = mm(Math.min(w / 2, h));
    return { borderTopLeftRadius: a, borderTopRightRadius: a };
  }
  return {};
}

function ImageLayerPdf({ layer, data, w, h, boardW, o }: { layer: ImageLayer; data: Buffer; w: number; h: number; boardW: number; o: number }) {
  const radius = imageRadius(layer, w, h);
  const bw = layer.border && layer.border.width > 0 ? mm(layer.border.width * boardW) : 0;
  return (
    <View style={{ position: "absolute", left: 0, top: 0, width: mm(w), height: mm(h), overflow: "hidden", ...radius, ...(bw ? { borderWidth: bw, borderColor: layer.border!.color, borderStyle: "solid" } : {}) }}>
      {/* Размер числом: высоту «100%» react-pdf у картинки не держит — берёт по пропорциям снимка, и кадр не заполняет рамку. */}
      <Image src={{ data, format: "jpg" }} style={{ width: mm(w) - bw * 2, height: mm(h) - bw * 2, objectFit: "cover", opacity: o, ...radius }} />
      {layer.overlay ? <View style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, backgroundColor: layer.overlay.color, opacity: layer.overlay.opacity * o }} /> : null}
    </View>
  );
}

function ShapeLayerPdf({ layer, w, h, boardW, o }: { layer: Extract<CoverLayer, { kind: "shape" }>; w: number; h: number; boardW: number; o: number }) {
  const id = `g${layer.id}`;
  const v = layer.gradient ? gradientVector(layer.gradient.angle) : null;
  return (
    <Svg viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", left: 0, top: 0, width: mm(w), height: mm(h) }}>
      {v && layer.gradient && layer.fill ? (
        <Defs>
          <LinearGradient id={id} x1={v.x1} y1={v.y1} x2={v.x2} y2={v.y2}>
            <Stop offset="0" stopColor={layer.fill} />
            <Stop offset="1" stopColor={layer.gradient.to} />
          </LinearGradient>
        </Defs>
      ) : null}
      {shapeElements(layer, w, h, boardW).map((s, i) => shapeEl(s, i, id, o))}
    </Svg>
  );
}

function DecorLayerPdf({ layer, w, h, o }: { layer: Extract<CoverLayer, { kind: "decor" }>; w: number; h: number; o: number }) {
  const d = layerDrawing(layer);
  // Вписать с сохранением пропорций, по центру рамки (как preserveAspectRatio="xMidYMid meet" в HTML).
  const k = Math.min(w / d.w, h / d.h);
  const dw = d.w * k;
  const dh = d.h * k;
  return (
    <Svg viewBox={`0 0 ${d.w} ${d.h}`} style={{ position: "absolute", left: mm((w - dw) / 2), top: mm((h - dh) / 2), width: mm(dw), height: mm(dh) }}>
      {gradDefs(d.shapes)}
      {d.shapes.map((s, i) => shapeEl(s, i, undefined, o))}
    </Svg>
  );
}

/**
 * Слои обложки из конструктора на лицевой крышке front (мм развёртки): по порядку, каждый — в своей рамке с поворотом
 * вокруг центра и прозрачностью. images — готовые снимки слоёв (кадр и ч/б уже в файле) по id слоя.
 */
export function CoverLayersPdf({ design, texts, front, images, language }: { language: Locale; design: Pick<CoverDesign, "layers">; texts: CoverTexts; front: MmRect; images: Map<string, Buffer> }) {
  return (
    <>
      {printedLayers(design, texts).map((l) => {
        const r = layerRect(l, front);
        let body: React.ReactNode = null;
        const o = l.opacity ?? 1;
        if (l.kind === "text") body = <TextLayerPdf language={language} layer={l} text={printedLayerText(l, texts)} w={r.w} h={r.h} boardW={front.w} o={o} />;
        else if (l.kind === "image") {
          const data = images.get(l.id);
          if (!data) return null;
          body = <ImageLayerPdf layer={l} data={data} w={r.w} h={r.h} boardW={front.w} o={o} />;
        } else if (l.kind === "shape") body = <ShapeLayerPdf layer={l} w={r.w} h={r.h} boardW={front.w} o={o} />;
        else body = <DecorLayerPdf layer={l} w={r.w} h={r.h} o={o} />;
        return (
          <View
            key={l.id}
            // fixed — слой у края развёртки (в загибе) не участвует в разбиении на страницы: иначе react-pdf
            // переносит его на новую страницу.
            fixed
            style={{
              position: "absolute",
              left: mm(r.x),
              top: mm(r.y),
              width: mm(r.w),
              height: mm(r.h),
              ...(l.rotate ? { transform: `rotate(${l.rotate}deg)`, transformOrigin: "50% 50%" } : {}),
            }}
          >
            {body}
          </View>
        );
      })}
    </>
  );
}
