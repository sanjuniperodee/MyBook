import { describe, expect, it } from "vitest";
import { formats } from "@/lib/book/formats";
import { designEditionIds, OPEN_LETTER_INTERIOR } from "@/lib/book/design-edition-ids";
import { editorialProfile, editorialProfiles } from "@/lib/book/editorial-edition";
import { readFolioSelection } from "@/lib/book/editorial-edition/revision";
import { folioArtwork, folioPhotoMounts, occupiedPhotoBoxes, titleLayout } from "@/lib/book/editorial-edition/plan";
import { applyInteriorStyle, getInteriorDesign, parseInteriorStyle } from "@/lib/book/interiors";
import { photoArea, photoPagePlan } from "@/lib/book/photo-pages";
import { interiorMetrics } from "@/lib/book/page-geometry";
import { interiorSizes } from "@/lib/book/typesetting";

describe("opt-in front matter: persistent identity & shared geometry", () => {
  it("ships exactly 11 official editions with a distinct plate for each of their 33 roles", () => {
    expect(editorialProfiles.map((p) => p.interior).sort()).toEqual([...designEditionIds.map((x) => x.interior), OPEN_LETTER_INTERIOR].sort());
    const plates = new Set<string>();
    for (const p of editorialProfiles) for (const role of ["title", "photos", "toc"] as const) {
      expect(p[role].ornament.length).toBeGreaterThan(0);
      plates.add(JSON.stringify(p[role].ornament));
    }
    expect(plates.size).toBe(33);
  });
  it("preserves identity, including unknown input and a stale selection for another book", () => {
    const old = getInteriorDesign("herbariumopalv1-pages"), other = getInteriorDesign("classic");
    expect(readFolioSelection({ revision:"folios-v2", interior:"classic" })).toBeUndefined();
    expect(readFolioSelection({ revision:"future", interior:old.id })).toBeUndefined();
    expect(applyInteriorStyle(old, parseInteriorStyle({}))).toBe(old);
    expect(applyInteriorStyle(other, parseInteriorStyle({ folios:{ revision:"folios-v2", interior:old.id } }))).toBe(other);
  });
  for (const p of editorialProfiles) it(p.interior + ": appearance only; image/caption geometry and full-bleed input remain valid", () => {
    const design = getInteriorDesign(p.interior);
    const saved = JSON.stringify(design);
    expect(editorialProfile(design)).toBeUndefined();
    const folios = {revision:"folios-v2",interior:p.interior};
    const candidate = applyInteriorStyle(design, parseInteriorStyle({folios}));
    expect(editorialProfile(candidate)).toBe(p);
    expect(candidate.titlePage?.layout).toBe(titleLayout(p));
    expect(candidate.opener).toBe(design.opener);
    expect(JSON.stringify(design)).toBe(saved);
    expect(applyInteriorStyle(design, parseInteriorStyle({folios,elements:{titlePage:"stack",photoFrame:"double"}})).titlePage?.layout).toBe("stack");
    for(const f of Object.values(formats)){
      const group=[{id:"one",width:1050,height:1600,caption:"Общая подпись",layout:"grid"}, {id:"two",width:1340,height:850,caption:"Фото",layout:"grid"}];
      const sizes=interiorSizes(design,interiorMetrics[f.id].scale);
      const a=photoPagePlan(group,photoArea(f),design,sizes);
      const b=photoPagePlan(group,photoArea(f),candidate,interiorSizes(candidate,interiorMetrics[f.id].scale));
      expect(b.cells.map((x)=>({id:x.id,img:x.img,fit:x.fit}))).toEqual(a.cells.map((x)=>({id:x.id,img:x.img,fit:x.fit})));
      const boxes=occupiedPhotoBoxes(b.cells), input=JSON.stringify(b.cells);
      expect(folioPhotoMounts(p,b.cells).length).toBeGreaterThan(0);
      for(const role of ["title","photos","toc"] as const) {
        const draw=folioArtwork(p,role,f,boxes);
        expect(JSON.stringify(draw)).not.toMatch(/NaN|Infinity|undefined/);
        expect(draw.length).toBeGreaterThan(0);
      }
      expect(JSON.stringify(b.cells)).toBe(input);
      expect(folioArtwork(p,"photos",f,[{x:0,y:0,w:f.widthMm,h:f.heightMm}])).toEqual([]);
    }
  });
});