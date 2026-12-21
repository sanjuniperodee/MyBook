import type { ReactNode } from "react";
import { cssFont, pdfLineTranslate } from "@/lib/book/fonts";
import { PAPER, type FrameKind, type InteriorDesign } from "@/lib/book/interiors";
import { pageSide } from "@/lib/book/page-geometry";
import type { Rect } from "@/lib/book/formats";
import { faceLineHeight, FOLIO, FOLIO_PLATE, folioBottomIn, folioPlateColor, folioSide, RUNNING_HEAD, runningHeadTop, runningRuleTop } from "@/lib/book/typesetting";
import type { PageKit } from "./kit";
import { labelCss } from "./typography";

/**
 * Колонцифра. recto — правая (нечётная) полоса: «снаружи» значит справа. color — свой цвет (заливка или снимок
 * начальной полосы); plate — низ полосы закрыт снимком: номер на плашке из бумаги paper, на том же месте (как в PDF);
 * frame — рамка полосы: номер внутри неё; solid — плашка непрозрачная (линии графики прерываются вокруг номера);
 * avoid — орнамент внизу полосы: номер уходит с его места (folioSide).
 */
export function Folio({ kit, children, recto, color, plate = false, paper, frame = "none", solid = false, avoid }: { kit: PageKit; children: ReactNode; recto: boolean; color?: string; plate?: boolean; paper?: string; frame?: FrameKind; solid?: boolean; avoid?: Rect | null }) {
  const { design, sizes: S, u } = kit;
  if (design.folio.align === "none") return null;
  const at = folioSide(kit.format, design.folio.align, recto, avoid, frame);
  const ink = color ?? design.palette.muted;
  const font =
    design.folio.font === "label"
      ? labelCss(kit, ink, S.folio * FOLIO.labelSize)
      : { fontFamily: cssFont(design.type.body), fontSize: u.pt(S.folio), color: ink, lineHeight: faceLineHeight({ font: design.type.body, weight: 400 }) };
  // Строка — на месте строки PDF: блок стоит абсолютно, сдвиг — translate.
  const line = pdfLineTranslate(design.folio.font === "label" ? design.label.font : design.type.body);
  return (
    <div
      className="absolute"
      style={{ ...font, ...line, position: "absolute", top: "auto", bottom: u.mm(folioBottomIn(kit.format, frame)), left: at === "center" ? 0 : u.mm(pageSide(kit.format)), right: at === "center" ? 0 : u.mm(pageSide(kit.format)), textAlign: at }}
    >
      {plate ? (
        // Поля плашки уходят наружу отрицательным отступом: номер стоит там же, где без неё.
        <span
          style={{
            display: "inline-block",
            background: folioPlateColor(paper ?? design.paper ?? PAPER, solid),
            borderRadius: 999,
            padding: `${u.mm(FOLIO_PLATE.padY)} ${u.mm(FOLIO_PLATE.padX)}`,
            margin: `-${u.mm(FOLIO_PLATE.padY)} -${u.mm(FOLIO_PLATE.padX)}`,
          }}
        >
          {children}
        </span>
      ) : (
        children
      )}
    </div>
  );
}

export const folioText = (design: InteriorDesign, n: number | string) => (design.folio.dashes ? `— ${n} —` : `${n}`);

/** Колонтитул: на левой полосе — название книги, на правой — глава. */
export function RunningHead({ kit, bookTitle, chapterTitle, recto }: { kit: PageKit; bookTitle: string; chapterTitle: string; recto: boolean }) {
  const { design, sizes: S, u } = kit;
  if (design.runningHead === "none") return null;
  const outer = design.folio.align === "outer";
  return (
    <>
      <div
        className="absolute truncate"
        style={{ ...labelCss(kit, design.palette.muted, S.runningHead), ...pdfLineTranslate(design.label.font), position: "absolute", top: u.mm(runningHeadTop(kit.format)), left: u.mm(pageSide(kit.format)), right: u.mm(pageSide(kit.format)), textAlign: outer ? (recto ? "right" : "left") : "center" }}
      >
        {recto ? chapterTitle : bookTitle}
      </div>
      {design.runningHead === "ruled" ? (
        <div className="absolute" style={{ top: u.mm(runningRuleTop(kit.format)), left: u.mm(pageSide(kit.format)), right: u.mm(pageSide(kit.format)), height: u.pt(RUNNING_HEAD.rule), background: design.palette.rule }} />
      ) : null}
    </>
  );
}
