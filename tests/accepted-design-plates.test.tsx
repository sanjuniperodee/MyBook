import { createHash } from "node:crypto";
import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { locales } from "@/i18n/config";
import { messagesFor } from "@/i18n/messages";
import { interiorStyleOptions } from "@/lib/book/interiors/style";
import { OpenerPage } from "@/book-view/interior/pages";
import { pageKit } from "@/book-view/interior/kit";
import { cqwUnits } from "@/book-view/interior/units";
import { opalCoverProof, opalInteriorProof, setOpalHerbariumProof } from "@/lib/book/design-proofs/opal-herbarium";
import { opalHerbariumReviewAssets as opal } from "@/lib/book/design-proofs/opal-herbarium-assets";
import { coverFrontGeometry, formats } from "@/lib/book/formats";
import { renderCoverSvg } from "@/lib/book/covers";
import { openLetterOpener } from "@/lib/book/covers/collection/openletter-assets";
import { getInteriorDesign } from "@/lib/book/interiors";
import { luxeIntervalStudy } from "@/lib/book/interiors/collection/luxe-interval-study";
import { velvetInterval } from "@/lib/book/studies/generated/velvet-staged-art";
import { Opener } from "@/modules/production/infrastructure/pdf/interior/opener";
import { pdfKit } from "@/modules/production/infrastructure/pdf/interior/kit";
import { contentFor } from "@/modules/production/infrastructure/pdf/render";
import { fixtureBook } from "./fixtures/books";

afterEach(() => setOpalHerbariumProof(undefined));
const jpegHash = (url: string) => createHash("sha256").update(Buffer.from(url.slice(url.indexOf(",") + 1), "base64")).digest("hex");

// These three accepted illustrations meet in the same browser/PDF code. Check the actual
// components, not merely their independent option/geometry factories.
function pdfImages(root: ReactNode): string[] {
  const images: string[] = [];
  function visit(node: ReactNode) {
    if (!isValidElement<{ src?: string; children?: ReactNode }>(node)) return;
    if (typeof node.props.src === "string") images.push(node.props.src);
    Children.forEach(node.props.children, visit);
  }
  visit(root);
  return images;
}

describe("accepted review artwork stays separate through shared openers", () => {
  it("does not offer edition-only artwork as a standalone setting and labels the new photo geometry in all locales", () => {
    expect([...interiorStyleOptions.arts]).toEqual(["stars", "oyu", "herbarium", "sunburst", "watercolor", "shanyrak", "mountains", "waves", "tape", "confetti"]);
    for (const lang of locales) {
      const labels = messagesFor(lang).editor.openerShape;
      expect(labels["sun-print"]).toBeTruthy();
      expect(labels["sun-print"]).not.toBe(labels.bleed);
    }
  });
  it("ships the exact three approved Herbarium images, not the fallback botanical art", () => {
    expect([opal.front, opal.opener, opal.spine].map(jpegHash)).toEqual([
      "3589aab876efb6cfc8726c67b9e5f675b5825eb4df43f6cbdb6b36df2283fb8b",
      "53d20fdb2c2f5ba43e0ab8ebffde42aa25adbcf94d371c64703cff744f663e5a",
      "3861f5742ca74fcd8ab0b141f1039c7e13a14df06dc72766776771c72237e2e2",
    ]);
    setOpalHerbariumProof(opal);
    const svg = renderCoverSvg(opalCoverProof, coverFrontGeometry(formats.a5), { uid: "review" });
    expect(svg.includes(opal.front)).toBe(true);
    expect(svg.includes(opal.spine)).toBe(true);
  });

  for (const [fmt, lang] of [["a5", "ru"], ["square", "kk"]] as const) {
    it(`isolates the three photo plates in HTML and print for ${fmt}/${lang}`, () => {
      const format = formats[fmt];
      const content = contentFor(fixtureBook("airmail", fmt, lang).bundle);
      const props = { number: 1, title: lang === "ru" ? "Вместо предисловия" : "Алғысөз орнына" };
      setOpalHerbariumProof(opal);
      const allPlates: string[] = [opal.opener, velvetInterval, openLetterOpener];
      for (const [design, expected] of [
        [opalInteriorProof(getInteriorDesign("herbarium")), opal.opener],
        [luxeIntervalStudy, velvetInterval],
        [getInteriorDesign("airmail-openletter"), openLetterOpener],
        [getInteriorDesign("airmail"), null],
      ] as const) {
        const browser = renderToStaticMarkup(<OpenerPage kit={pageKit(design, format, cqwUnits(format.widthMm), lang)} {...props} />);
        const print = pdfImages(Opener({ kit: pdfKit({ ...content, interior: design }, { bleedMm: 3, images: new Map() }), chapterKey: "approval", ...props }));
        for (const image of allPlates) {
          expect(browser.includes(image)).toBe(image === expected);
          expect(print.includes(image)).toBe(image === expected);
        }
      }
    });
  }
});
