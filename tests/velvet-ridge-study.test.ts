import { expect,test } from "vitest";
import { renderCoverSvg,getCoverTemplate,coverPhotoSlots,isKnownCover } from "../src/lib/book/covers";
import { velvet } from "../src/lib/book/covers/photo/velvet";
import { velvetRidgeStudy } from "../src/lib/book/covers/photo/velvet-ridge-study";
import { luxeIntervalStudy } from "../src/lib/book/interiors/collection/luxe-interval-study";
import { luxe } from "../src/lib/book/interiors/collection/luxe";
import { coverFrontGeometry,coverSpreadGeometry,getFormat } from "../src/lib/book/formats";
import { openerPhotoPlan } from "../src/lib/book/photo-pages";
import { openerFit } from "../src/lib/book/opener-fit";
import { openerPlate } from "../src/lib/book/opener-plate";
const safe=(s:string)=>s.replace(/base64,[^"]+/g,"base64");
for(const id of ["a5","square"]){
 const f=getFormat(id);
 test(id+" staged textile is a new unregistered author study; legacy photograph and attribution are preserved",()=>{
  expect(getCoverTemplate("velvet").art).toBe(velvet.art);
  expect(getCoverTemplate("velvet").photo?.photo.credit).toBe("Kássia Melo / Unsplash");
  expect(coverPhotoSlots(velvetRidgeStudy)).toBe(0);
  expect(velvetRidgeStudy.photo).toBeUndefined();
  expect(isKnownCover(velvetRidgeStudy.id)).toBe(false);
  for(const g of [coverFrontGeometry(f),coverSpreadGeometry(f,128)]){
   const svg=renderCoverSvg(velvetRidgeStudy,g,{uid:"demo"});
   expect(svg).toBe(renderCoverSvg(velvetRidgeStudy,g,{uid:"demo"}));
   expect(safe(svg)).not.toMatch(/NaN|Infinity|<foreignObject/);
   expect(svg.match(/<image /g)).toHaveLength(1);
   expect(svg).toContain("xMidYMid slice");
  }
 });
 test(id+" scenic onset defines full bleed and real safe area, yields to author image",()=>{
  expect(openerPlate(f,luxe,false)).toBeNull();
  const p=openerPlate(f,luxeIntervalStudy,false)!;
  expect(p.box.x).toBe(-3);expect(p.box.y).toBe(-3);
  expect(p.box.w).toBe(f.widthMm+6);expect(p.box.h).toBe(f.heightMm+6);
  expect(p.textBottom).toBeGreaterThan(luxeIntervalStudy.opener.top);
  expect(p.url).toMatch(/^data:image\/jpeg;base64,/);
  expect(openerPlate(f,luxeIntervalStudy,true)).toBeNull();
  expect(openerPhotoPlan(f,luxeIntervalStudy)).toEqual(openerPhotoPlan(f,luxe));
  const normal=openerFit(f,luxeIntervalStudy,{title:"Бәрі қалай басталды",epigraph:"Әр үлкен тарихтың өз алғашқы күні болады.",number:2,photo:false});
  const long=openerFit(f,luxeIntervalStudy,{title:"Жаздан сақталған естеліктеріміз ".repeat(4),epigraph:"Күннің өзі шығады. ".repeat(17),number:2,photo:false});
  expect(normal.epigraphLines).toBeNull();
  expect(long.titleSize).toBeLessThan(normal.titleSize);
 });
}
