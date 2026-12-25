import {createHash} from "node:crypto";
import {describe,it,expect} from "vitest";
import { CoverPatch, PagesPatch } from "@mybook/contracts";
import { coverName, interiorName } from "@/i18n/labels";
import { locales } from "@/i18n/config";
import { getCoverTemplate, isKnownCover, pickerCovers, coverTemplates, renderCoverSvg } from "@/lib/book/covers";
import { OPEN_LETTER_COVER, OPEN_LETTER_DESIGN, OPEN_LETTER_INTERIOR } from "@/lib/book/covers/openletter-rollout";
import { openLetterFront, openLetterOpener as openerBytes, openLetterSpine } from "@/lib/book/covers/collection/openletter-assets";
import { getInteriorDesign, interiorsForCover, interiorDesigns, isRetiredInterior, pickerInteriorDesigns } from "@/lib/book/interiors";
import { openLetterOpener } from "@/lib/book/interior-art/openletter";
import { coverFrontGeometry, coverSpreadGeometry, getFormat } from "@/lib/book/formats";
import { getCoverArt } from "@/server/cover-art";
import { customCoversSnapshot, customCover, setCustomCovers, type CustomCoverData } from "@/lib/book/cover-registry";
import { buildCoverView } from "@/modules/authoring/ui/coverView";
import { buildPagesView } from "@/modules/authoring/ui/pages-view";
import { BooksService } from "@/modules/authoring/application/services";
import { fixtureBook } from "./fixtures/books";
import { FakeUow, MemBooks, MemFiles, MemPhotos, ids, noChapters, noQuestions, now, owner, startBook, themes } from "./doubles/authoring";

const hashes=["d06be361d5448125f1855c44a350fcbf80ab35e0e71e690adbe002647db8d2ef", "5ddf2512dcd0ad75a7da8dc2d2765c90f88ccc2dbd99ffbc6da1a1d4dbb33cea", "81032640e85b130ce484e14b568ff8d2c99fc42ce50b3e0d095803c3b03aba25"];
const sample=(src:string)=>Buffer.from(src.split(",")[1],"base64");

describe("open letter: bundled reader-first edition",()=>{
  it("recognizes stable IDs for rendering without changing either existing picker or design defaults",()=>{
    expect(isKnownCover(OPEN_LETTER_COVER)).toBe(true);
    expect(getCoverTemplate(OPEN_LETTER_COVER).id).toBe(OPEN_LETTER_COVER);
    expect(getInteriorDesign(OPEN_LETTER_INTERIOR).id).toBe(OPEN_LETTER_INTERIOR);
    expect(getCoverTemplate("letter").id).toBe("letter");
    expect(getInteriorDesign("airmail").opener.art).toBeUndefined();
    expect(startBook().snapshot().coverTemplate).not.toBe(OPEN_LETTER_COVER);
    expect(startBook().snapshot().interior).not.toBe(OPEN_LETTER_INTERIOR);
    expect(pickerCovers().map(t=>t.id)).toEqual(coverTemplates.map(t=>t.id));
    expect(pickerInteriorDesigns().map(t=>t.id)).toEqual(interiorDesigns.filter(t=>!isRetiredInterior(t.id)).map(t=>t.id));
    expect(pickerCovers().some(t=>t.id===OPEN_LETTER_COVER)).toBe(false);
    expect(pickerInteriorDesigns().some(t=>t.id===OPEN_LETTER_INTERIOR)).toBe(false);
    expect(pickerCovers(OPEN_LETTER_DESIGN).filter(t=>t.id===OPEN_LETTER_COVER)).toHaveLength(1);
    expect(pickerInteriorDesigns(OPEN_LETTER_DESIGN).filter(t=>t.id===OPEN_LETTER_INTERIOR)).toHaveLength(1);
    expect(interiorsForCover(OPEN_LETTER_COVER)).toEqual([]);
    expect(interiorsForCover(OPEN_LETTER_COVER,OPEN_LETTER_DESIGN).map(t=>t.id)).toEqual([OPEN_LETTER_INTERIOR]);
  });
  it("allows six genuine localized labels without changing the API contracts",()=>{
    const expected = ["ru","kk","en","ky","uz","tr"];
    expect([...locales].sort()).toEqual(expected.sort());
    for (const lang of locales) {
      expect(coverName(OPEN_LETTER_COVER,lang)).not.toBe(coverName("letter",lang));
      expect(interiorName(OPEN_LETTER_INTERIOR,lang)).not.toBe(interiorName("airmail",lang));
      expect(interiorName(OPEN_LETTER_INTERIOR,lang)).toBe(coverName(OPEN_LETTER_COVER,lang));
    }
    expect(new Set(locales.map(l=>coverName(OPEN_LETTER_COVER,l))).size).toBe(expected.length);
    expect(CoverPatch.safeParse({coverTemplate:OPEN_LETTER_COVER}).success).toBe(true);
    expect(PagesPatch.safeParse({interior:OPEN_LETTER_INTERIOR}).success).toBe(true);
    expect(CoverPatch.safeParse({coverTemplate:OPEN_LETTER_COVER,edition:OPEN_LETTER_DESIGN}).success).toBe(false);
  });
  it("guards both enter and exit against legacy clients while allowing normal edits",()=>{
    const b=startBook(), original = b.snapshot();
    expect(()=>b.applySettings({coverTemplate:OPEN_LETTER_COVER})).toThrow();
    expect(()=>b.applySettings({interior:OPEN_LETTER_INTERIOR})).toThrow();
    expect(b.snapshot()).toEqual(original);
    b.applySettings({coverTemplate:OPEN_LETTER_COVER,interior:OPEN_LETTER_INTERIOR},OPEN_LETTER_DESIGN);
    const selected=b.snapshot();
    expect(()=>b.applySettings({title:"Wrong",interior:"classic",coverTemplate:"letter"})).toThrow();
    expect(b.snapshot()).toEqual(selected);
    expect(()=>b.assertDesignEdition({coverDesign:null})).toThrow();
    expect(()=>b.assertDesignEdition({coverBack:null})).toThrow();
    expect(()=>b.assertDesignEdition({interiorStyle:{}})).toThrow();
    b.applySettings({title:"Still editable",coverTemplate:OPEN_LETTER_COVER,interior:OPEN_LETTER_INTERIOR});
    expect(b.snapshot()).toMatchObject({title:"Still editable",coverTemplate:OPEN_LETTER_COVER,interior:OPEN_LETTER_INTERIOR});
    b.applySettings({coverTemplate:"letter",interior:"airmail"},OPEN_LETTER_DESIGN);
    expect(b.snapshot()).toMatchObject({coverTemplate:"letter",interior:"airmail"});
  });
  it("keeps an already selected id readable after the discovery flag is switched off", () => {
    const book = fixtureBook("airmail", "a5", "ru").bundle.book;
    const viewer = { ...owner, userId: book.userId };
    const sample = { version: "proof", spreads: [], allSpreads: [], imageWidths: [640] };
    expect(buildCoverView(book, viewer, "ru").templates.some((t) => t.id === OPEN_LETTER_COVER)).toBe(false);
    expect(buildPagesView({ book, viewer, sample, locale: "ru" }).styles.items.some((t) => t.id === OPEN_LETTER_INTERIOR)).toBe(false);
    expect(buildCoverView(book, viewer, "en", OPEN_LETTER_DESIGN).templates.find((t) => t.id === OPEN_LETTER_COVER)?.name)
      .toBe(coverName(OPEN_LETTER_COVER, "en"));
    const selected = { ...book, coverTemplate: OPEN_LETTER_COVER, interior: OPEN_LETTER_INTERIOR };
    expect(buildCoverView(selected, viewer, "ru").templates.filter((t) => t.id === OPEN_LETTER_COVER)).toHaveLength(1);
    expect(buildPagesView({ book: selected, viewer, sample, locale: "ru" }).styles.items[0]?.id).toBe(OPEN_LETTER_INTERIOR);
  });

  it("rejects a stale layered save before side effects in the locked BooksService write", async () => {
    const book = startBook();
    book.applySettings({ coverTemplate: OPEN_LETTER_COVER, interior: OPEN_LETTER_INTERIOR }, OPEN_LETTER_DESIGN);
    const books = new MemBooks();
    await books.add(book, [], []);
    const service = new BooksService(books, noQuestions, themes, {bookHasOrders:async()=>false}, new MemFiles(), ids, new FakeUow(), {now:()=>now}, noChapters);
    const before = book.snapshot();
    await expect(service.updateSettings(book.id, owner, { coverDesign: null, coverTemplate: "linen", title: "Stale tab" }, new MemPhotos())).rejects.toMatchObject({code:"unknownCover"});
    await expect(service.updateSettings(book.id, owner, { interiorStyle: {}, interior:"classic", dedication:"Stale tab" }, new MemPhotos())).rejects.toMatchObject({code:"unknownInterior"});
    expect(book.snapshot()).toEqual(before);
    await service.updateSettings(book.id, owner, { title: "Ordinary edit" }, new MemPhotos());
    expect((await books.findById(book.id))?.snapshot()).toMatchObject({title:"Ordinary edit", coverTemplate:OPEN_LETTER_COVER,interior:OPEN_LETTER_INTERIOR});
  });
  it("fails closed when an existing CRM design has the newly reserved id",()=>{
  const crm: CustomCoverData = {
  data: {
    id: OPEN_LETTER_COVER,
    name: { ru: "Из CRM", kk: "CRM-нан" },
    mood: "tender",
    layout: {
      photo: { key: "designs/crm-sample.jpg", width: 3000, height: 2000 },
      focus: { x: 0.4, y: 0.5 },
      zoom: 1.1,
      base: "#20302A",
      back: "color",
      shade: { kind: "bottom", color: "#000000", opacity: 0.5, size: 0.4 },
      plate: { shape: "arch", fill: "#FFFFFF", opacity: 0.85, stroke: "#C9A96E", pad: 0.04, shadow: true },
      frame: { color: "#FFFFFF", inset: 6, double: true },
    },
    textArea: { x: 0.12, y: 0.6, w: 0.76, h: 0.3 },
    justify: "center",
    title: { font: "cormorant", size: 0.09, color: "#1E2A24" },
    subtitle: { font: "cormorant", size: 0.045, color: "#1E2A24", italic: true },
    names: { font: "montserrat", size: 0.024, color: "#1E2A24", upper: true },
    ornament: { kind: "heart", color: "#C9A96E" },
    spine: { color: "#FFFFFF", font: "cormorant" },
    back: { color: "#FFFFFF", font: "cormorant", mirror: true },
  },
  status: "active",
  rev: 3,
  position: 0,
};
    const old = customCoversSnapshot();
    setCustomCovers([crm]);
    try {
      expect(getCoverTemplate(OPEN_LETTER_COVER)).toBe(customCover(OPEN_LETTER_COVER));
      expect(coverName(OPEN_LETTER_COVER,"ru")).toBe(crm.data.name.ru);
      expect(pickerCovers(OPEN_LETTER_DESIGN).filter(t=>t.id===OPEN_LETTER_COVER)).toEqual([customCover(OPEN_LETTER_COVER)]);
      expect(interiorsForCover(OPEN_LETTER_COVER,OPEN_LETTER_DESIGN)).toEqual([]);
      startBook().applySettings({coverTemplate:OPEN_LETTER_COVER});
    } finally { setCustomCovers(old); }
  });
  it("serves the same embedded artwork bytes in every render and keeps customer photos/long text safe",async()=>{
    [openLetterFront,openerBytes,openLetterSpine].forEach((src,i)=>{
      expect(createHash("sha256").update(sample(src)).digest("hex")).toBe(hashes[i]);
    });
    for(const id of ["a5","square"] as const){
      const f=getFormat(id);
      const template=getCoverTemplate(OPEN_LETTER_COVER);
      for(const g of [coverFrontGeometry(f),coverSpreadGeometry(f,28)]){
        const svg=renderCoverSvg(template,g,{uid:"letter"});
        expect(svg).toContain(openLetterFront);
        expect(svg.replace(/data:image\/jpeg;base64,[^"]+/g,"jpeg")).not.toMatch(/NaN|Infinity|href="\/|href="http|fixture|proof-art/i);
        expect(svg).toBe(renderCoverSvg(template,g,{uid:"letter"}));
      }
      const response=await getCoverArt(`openletter-${id}.svg`);
      expect(response?.type).toBe("image/svg+xml; charset=utf-8");
      expect(response?.raw).toContain(openLetterFront);
      expect(await getCoverArt(`open-letter-${id}.svg`)).toBe(null);
      const art = getInteriorDesign(OPEN_LETTER_INTERIOR).opener.art;
      const plate = openLetterOpener(art,f.widthMm,f.heightMm,false,"Глава");
      expect(plate?.href).toBe(openerBytes);
      expect(plate?.rect.y).toBeGreaterThan(f.heightMm*.55);
      expect(openLetterOpener(art,f.widthMm,f.heightMm,true,"Глава")).toBeNull();
      expect(openLetterOpener(art,f.widthMm,f.heightMm,false,"длинное ".repeat(9))).toBeNull();
      expect(openLetterOpener(art,f.widthMm,f.heightMm,false,"Глава","Эпиграф ".repeat(11))).toBeNull();
    }
  });
});
