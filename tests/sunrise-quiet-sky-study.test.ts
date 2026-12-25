import {describe,expect,it} from "vitest";
import {getCoverTemplate,isKnownCover,renderCoverSvg} from "../src/lib/book/covers";
import {sunrise} from "../src/lib/book/covers/collection/sunrise";
import {getInteriorDesign} from "../src/lib/book/interiors/catalog";
import {watercolor} from "../src/lib/book/interiors/collection/watercolor";
import {quietSkyCover as c,quietSkyInterior as i} from "../src/lib/book/studies/sunrise-quiet-sky";
import {SUNRISE_WASH} from "../src/lib/book/studies/sunrise-light-wash";
import {getFormat,coverFrontGeometry,coverSpreadGeometry} from "../src/lib/book/formats";
import {openerArtShapes} from "../src/lib/book/interior-art/opener-art";

describe("Sunrise / Quiet Sky private study",()=>{
 it("leaves the original pair and catalogue alone",()=>{
  expect(getCoverTemplate("sunrise")).toEqual({ ...sunrise, hidden: true });
  expect(getInteriorDesign("watercolor")).toBe(watercolor);
  expect(isKnownCover(c.id)).toBe(false);expect(c.hidden).toBe(true);
  expect(c.id).toBe(i.id);
  expect(SUNRISE_WASH.slice(0,30)).toMatch(/^data:image\/jpeg;base64,\//);
 });
 for (const id of ["a5","square"] as const) {
  const f=getFormat(id);
  for(const pages of [0,32,148])it(id+" holds a self-contained sunrise on board "+pages,()=>{
    const g=pages?coverSpreadGeometry(f,pages):coverFrontGeometry(f);
    const render=(uid:string)=>renderCoverSvg(c,g,{uid},{noTexture:true}),s=render("dawnX");
    expect(s).toBe(render("dawnX"));
    expect(s.replace(/base64,[^"]+/g,"base64")).not.toMatch(/NaN|Infinity|undefined|url\(https?|<circle/);
    expect(s).toContain("maskUnits");
    expect(render("dawnY")).not.toContain('id="dawnXdawn-mat"');
  });
  it(id+" opening keeps centered chapter rhythm and low-opacity tinted sky",()=>{
    expect(i.opener.number).toBe("digits"); expect(i.opener.align).toBe("center");
    const a=openerArtShapes("sunrise-quiet-sky",{w:f.widthMm,h:f.heightMm,flowTop:0,k:1,palette:i.palette,seed:1});
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({kind:"rect",x:-3,y:-3,grad:{type:"linear"}});
    if(a[0].grad)expect(a[0].grad.stops.every(p=>p[2]<.7)).toBe(true);
  });
 }
});
