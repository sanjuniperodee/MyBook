import { createHash } from "node:crypto";
import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OpenerPage } from "@/book-view/interior/pages";
import { pageKit } from "@/book-view/interior/kit";
import { cqwUnits } from "@/book-view/interior/units";
import { coverName, interiorName } from "@/i18n/labels";
import { locales } from "@/i18n/config";
import { APPROVED_DESIGNS_V1 } from "@/lib/book/covers/openletter-rollout";
import { getCoverTemplate, pickerCovers, renderCoverSvg } from "@/lib/book/covers";
import { coverArtUrl } from "@/lib/urls";
import { coverSpreadGeometry, getFormat } from "@/lib/book/formats";
import { designEditionIds } from "@/lib/book/design-edition-ids";
import { customCover, customCoversSnapshot, setCustomCovers, type CustomCoverData } from "@/lib/book/cover-registry";
import { getInteriorDesign, interiorsForCover, pickerInteriorDesigns } from "@/lib/book/interiors";
import { getCoverArt } from "@/server/cover-art";
import { contentFor } from "@/modules/production/infrastructure/pdf/render";
import { Opener } from "@/modules/production/infrastructure/pdf/interior/opener";
import { pdfKit } from "@/modules/production/infrastructure/pdf/interior/kit";
import { buildDesignEditionsView } from "@/modules/authoring/ui/design-editions-view";
import { buildCoverView } from "@/modules/authoring/ui/coverView";
import { buildPagesView } from "@/modules/authoring/ui/pages-view";
import { fixtureBook } from "./fixtures/books";

const hash = (value: string) => createHash("sha256").update(Buffer.from(value, "base64")).digest("hex");
const embedded = (svg: string) => [...svg.matchAll(/data:image\/jpeg;base64,([A-Za-z0-9+/=]+)/g)].map((m) => hash(m[1]));
const [{ cover: HERBARIUM, interior: PAGES }] = designEditionIds;
const catalogueMeta = { version: "v1", spreads: [], allSpreads: [], imageWidths: [640] };

function imagesOf(root: ReactNode): string[] {
  const images: string[] = [];
  function visit(node: ReactNode): void {
    if (!isValidElement<{ src?: string; children?: ReactNode }>(node)) return;
    if (typeof node.props.src === "string") images.push(node.props.src);
    Children.forEach(node.props.children, visit);
  }
  visit(root);
  return images;
}

describe("edition readers (safe while catalog visibility is off)", () => {
  it("publishes only ten accepted pairs and Open Letter to an explicit compatible owner", () => {
    const { book } = fixtureBook("classic", "a5", "ru").bundle;
    const viewer = { userId: book.userId, isStaff: false, staffEdits: false };
    expect(buildDesignEditionsView(book, viewer, "ru", false).choices).toEqual([]);
    expect(buildDesignEditionsView(book, { ...viewer, userId: "staff", isStaff: true, staffEdits: true }, "ru", true).choices).toEqual([]);
    for (const locale of locales) {
      const model = buildDesignEditionsView(book, viewer, locale, true);
      expect(model.choices).toHaveLength(11);
      expect(model.choices.map(({ coverTemplate }) => coverTemplate)).toEqual([...designEditionIds.map((e) => e.cover), "openletter"]);
      for (const { cover, interior, legacy } of designEditionIds) {
        expect(cover).toMatch(/^[a-z0-9]{1,16}$/);
        expect(coverName(cover, locale)).not.toBe(coverName(legacy, locale));
        expect(interiorName(interior, locale)).toBe(coverName(cover, locale));
        expect(interiorsForCover(cover, APPROVED_DESIGNS_V1).map((x) => x.id)).toEqual([interior]);
        expect(pickerCovers().some((x) => x.id === cover)).toBe(false);
        expect(pickerInteriorDesigns().some((x) => x.id === interior)).toBe(false);
      }
    }
  });

  it("keeps a stored pair in ordinary editor reads without silently exposing unselected editions", () => {
    const { book } = fixtureBook(PAGES, "a5", "ru").bundle;
    const viewer = { userId: book.userId, isStaff: false, staffEdits: false };
    const cover = buildCoverView(book, viewer, "ru");
    const pages = buildPagesView({ book, viewer, locale: "ru", sample: catalogueMeta });
    expect(cover.cover.template).toBe(HERBARIUM);
    expect(cover.templates.filter((x) => x.id === HERBARIUM)).toHaveLength(1);
    expect(cover.templates.some((x) => x.id === "velvetrubyv1")).toBe(false);
    expect(pages.styles.items.filter((x) => x.id === PAGES)).toHaveLength(1);
    expect(pages.styles.items.some((x) => x.id === "velvetrubyv1-pages")).toBe(false);
  });

  for (const [fmt, lang] of [["a5", "ru"], ["square", "kk"]] as const) {
    it(`explicit saved Herbarium reads exact front/spine/opener artwork without a proof setter: ${fmt}`, async () => {
      const { bundle } = fixtureBook(PAGES, fmt, lang);
      const cover = getCoverTemplate(bundle.book.coverTemplate);
      const format = getFormat(fmt);
      const coverFile = coverArtUrl(cover, fmt, true).split("/").at(-1)!.split("?")[0];
      const response = await getCoverArt(coverFile);
      expect(response?.type).toMatch(/image\/svg\+xml/);
      const frontHash = "3589aab876efb6cfc8726c67b9e5f675b5825eb4df43f6cbdb6b36df2283fb8b";
      const spineHash = "3861f5742ca74fcd8ab0b141f1039c7e13a14df06dc72766776771c72237e2e2";
      const openerHash = "53d20fdb2c2f5ba43e0ab8ebffde42aa25adbcf94d371c64703cff744f663e5a";
      expect(embedded(String(response?.raw))).toEqual([spineHash, frontHash]);
      const dimensions = coverSpreadGeometry(format, 30);
      expect(embedded(renderCoverSvg(cover, dimensions, { uid: "approved" }))).toEqual([spineHash, frontHash, spineHash, frontHash]); // оборот — отражённое лицо
      expect(embedded(renderCoverSvg(getCoverTemplate("herbarium"), dimensions, { uid: "previous" }))).toEqual([]);

      const content = contentFor(bundle);
      expect(content.interior.id).toBe(PAGES);
      const props = { number: 1, title: lang === "ru" ? "Вместо предисловия" : "Алғысөз орнына" };
      const browser = renderToStaticMarkup(<OpenerPage {...props} kit={pageKit(content.interior, format, cqwUnits(format.widthMm), lang)} />);
      const print = imagesOf(Opener({ ...props, kit: pdfKit(content, { bleedMm: 3, images: new Map() }), chapterKey: "edition" }));
      expect(embedded(browser)).toEqual([openerHash]);
      expect(embedded(print.join('"'))).toEqual([openerHash]);
      expect(getInteriorDesign("herbarium").opener.art).toBe("herbarium");
    });
  }

  it("does not shadow a pre-existing archived or active CRM cover, its own name, or its stored asset", () => {
    const previous = customCoversSnapshot();
    const collided: CustomCoverData = {
      data: {
        id: HERBARIUM, name: { ru: "Старый CRM", kk: "Ескі CRM" }, mood: "tender",
        layout: { photo: { key: "designs/custom.jpg", width: 1200, height: 1800 }, focus: { x: .5, y: .5 }, zoom: 1, base: "#123456", back: "color" },
        textArea: { x: .1, y: .25, w: .8, h: .3 }, justify: "center",
        title: { font: "lora", size: .11, color: "#FFFFFF" },
        subtitle: { font: "lora", size: .055, color: "#FFFFFF" },
        names: { font: "lora", size: .04, color: "#FFFFFF" },
        spine: { font: "lora", color: "#FFFFFF" }, back: { font: "lora", color: "#FFFFFF" },
      },
      status: "hidden", rev: 2, position: 0,
    };
    try {
      for (const status of ["hidden", "draft", "active"] as const) {
        setCustomCovers([{ ...collided, status, rev: collided.rev + ["hidden", "draft", "active"].indexOf(status) }]);
        expect(getCoverTemplate(HERBARIUM)).toBe(customCover(HERBARIUM));
        expect(coverName(HERBARIUM, "kk")).toBe(collided.data.name.kk);
        expect(pickerInteriorDesigns(APPROVED_DESIGNS_V1).some((x) => x.id === PAGES)).toBe(false);
        expect(pickerCovers(APPROVED_DESIGNS_V1).filter((x) => x.id === HERBARIUM)).toEqual(status === "active" ? [customCover(HERBARIUM)] : []);
      }
    } finally {
      setCustomCovers(previous);
    }
  });
});
