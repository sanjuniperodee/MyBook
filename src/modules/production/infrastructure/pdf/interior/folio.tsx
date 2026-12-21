import "server-only";
import { Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/stylesheet";
import { mm, type Rect } from "@/lib/book/formats";
import type { FrameKind } from "@/lib/book/interiors";
import { FOLIO, FOLIO_PLATE, folioBottomIn, folioPlateColor, folioSide } from "@/lib/book/typesetting";
import { face } from "@/modules/production/infrastructure/pdf/fonts";
import { labelStyle, type PdfKit } from "./kit";

/**
 * Колонцифра на полосе; «снаружи» — у внешнего края (чётные полосы — слева, нечётные — справа). Номер — по счёту
 * полос в документе, поэтому её можно ставить на любую полосу. color — свой цвет (полоса с заливкой или снимком под
 * названием главы); plate — низ полосы закрыт снимком: номер на плашке из бумаги paper (по умолчанию — бумага книги, FOLIO_PLATE);
 * frame — рамка полосы: номер внутри неё (folioBottomIn); solid — плашка непрозрачная (линии графики прерываются вокруг номера);
 * avoid — орнамент внизу полосы: номер уходит с его места (folioSide, только с плашкой).
 */
export function Folio({ kit, color, plate = false, paper = kit.paper, frame = "none", solid = false, avoid }: { kit: PdfKit; color?: string; plate?: boolean; paper?: string; frame?: FrameKind; solid?: boolean; avoid?: Rect | null }) {
  const { design, sizes: S, bleed: B, side, format } = kit;
  if (design.folio.align === "none") return null;
  const outer = design.folio.align === "outer";
  const ink = color ?? design.palette.muted;
  const font: Style = design.folio.font === "label" ? labelStyle(kit, ink, S.folio * FOLIO.labelSize) : { ...face(design.type.body, 400), fontSize: S.folio, color: ink };
  const text = (n: number) => (design.folio.dashes ? `— ${n} —` : `${n}`);
  const place: Style = { position: "absolute", bottom: mm(B + folioBottomIn(format, frame)), left: outer ? mm(B + side) : 0, right: outer ? mm(B + side) : 0 };
  if (plate) {
    const justify = { left: "flex-start", center: "center", right: "flex-end" } as const;
    const at = (n: number) => justify[folioSide(format, outer ? "outer" : "center", n % 2 === 1, avoid, frame)];
    return (
      <View
        fixed
        // Номер — на том же месте, что на любой полосе: плашка выступает вокруг него на свои поля.
        style={{ ...place, bottom: mm(B + folioBottomIn(format, frame) - FOLIO_PLATE.padY), left: mm(B + side - FOLIO_PLATE.padX), right: mm(B + side - FOLIO_PLATE.padX), flexDirection: "row" }}
        render={({ pageNumber }) => (
          <View style={{ flexGrow: 1, flexDirection: "row", justifyContent: at(pageNumber) }}>
            <View style={{ backgroundColor: folioPlateColor(paper, solid), borderRadius: 999, paddingHorizontal: mm(FOLIO_PLATE.padX), paddingVertical: mm(FOLIO_PLATE.padY) }}>
              <Text style={font}>{text(pageNumber)}</Text>
            </View>
          </View>
        )}
      />
    );
  }
  const style: Style = { ...font, ...place, textAlign: "center" };
  return outer ? (
    <>
      <Text fixed style={{ ...style, textAlign: "left" }} render={({ pageNumber }) => (pageNumber % 2 === 0 ? text(pageNumber) : "")} />
      <Text fixed style={{ ...style, textAlign: "right" }} render={({ pageNumber }) => (pageNumber % 2 === 1 ? text(pageNumber) : "")} />
    </>
  ) : (
    <Text fixed style={style} render={({ pageNumber }) => text(pageNumber)} />
  );
}
