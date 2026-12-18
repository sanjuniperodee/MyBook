import { expect, test } from "vitest";
import { oceanBreakerStudy } from "../src/lib/book/covers/classic/ocean-breaker-study";
import { seaBreakerStudy } from "../src/lib/book/interiors/collection/sea-breaker-study";
import { ocean } from "../src/lib/book/covers/classic/ocean";
import { sea } from "../src/lib/book/interiors/collection/sea";
import { coverFrontGeometry, coverSpreadGeometry, getFormat } from "../src/lib/book/formats";
import { coverPhotoSlots, getCoverTemplate, renderCoverSvg } from "../src/lib/book/covers";
import { openerArtShapes } from "../src/lib/book/interior-art";
import { openerPhotoPlan } from "../src/lib/book/photo-pages";
import { openerFit } from "../src/lib/book/opener-fit";
for (const id of ["a5","square"]) {
  const f=getFormat(id);
  test(id+" original template unchanged, reef study has deterministic native vector art",()=>{
    expect(getCoverTemplate("ocean").art).toBe(ocean.art);
    expect(coverPhotoSlots(oceanBreakerStudy)).toBe(0);
    for(const g of [coverFrontGeometry(f),coverSpreadGeometry(f,128)]){
      const svg=renderCoverSvg(oceanBreakerStudy,g,{uid:"reef"});
      expect(svg).toBe(renderCoverSvg(oceanBreakerStudy,g,{uid:"reef"}));
      expect(svg).toContain("reefmilk");
      expect(svg).not.toMatch(/NaN|Infinity|<image |http:\/\/[^/]*?\.jpg/);
    }
  });
  test(id+" interior retains photo selection and has original ink impression below readable type",()=>{
    expect(openerPhotoPlan(f,seaBreakerStudy)).toEqual(openerPhotoPlan(f,sea));
    const art = openerArtShapes("breaker-study",{w:f.widthMm,h:f.heightMm,palette:seaBreakerStudy.palette,flowTop:f.heightMm*.27,seed:2,k:1});
    expect(art.every(s=>s.kind==="path")).toBe(true);
    expect(art.length).toBeGreaterThan(8);
    expect(JSON.stringify(art)).not.toMatch(/NaN|Infinity/);
    const layout=openerFit(f,seaBreakerStudy,{title:"Есімізде мәңгі қалатын шуақты жаз естеліктері ".repeat(3),epigraph:"Әр үлкен тарихтың өз алғашқы күні болады. ".repeat(7),number:2,photo:false});
    expect(layout.titleSize).toBeGreaterThan(20);
  });
}
