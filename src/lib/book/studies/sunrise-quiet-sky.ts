import { sunrise } from "../covers/collection/sunrise";
import { watercolor } from "../interiors/collection/watercolor";
import type { CoverTemplate } from "../covers/types";
import type { InteriorDesign } from "../interiors/types";
import { n } from "../covers/svg-kit";
import type { Shape } from "../interior-art/geometry";
import type { ArtContext } from "../interior-art/opener-art";
import { SUNRISE_WASH } from "./sunrise-light-wash";

/** A new study belongs alongside Sunrise, not at its former ID. */
export const quietSkyCover: CoverTemplate={
 ...sunrise,id:"sunrisequietsky",hidden:true,name:{ru:"Рассвет · Тихое небо",kk:"Таң · Тынық аспан"},
 texture:undefined,swatch:"#D8C1CC",
 art:(g,{uid})=>{
  const f=g.front, fx=n(f.x-f.w*.105), fy=n(f.y-f.h*.12), fw=n(f.w*1.21), fh=n(f.h*1.252);
  const id=uid+"dawn-fade", mask=uid+"dawn-mat", light=uid+"dawn-base";
  const W=n(g.width),H=n(g.height);
  return `<defs>
    <linearGradient id="${light}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#D0BFD0"/><stop offset=".54" stop-color="#F4CBBE"/><stop offset="1" stop-color="#CE9DB0"/></linearGradient>
    <linearGradient id="${id}"><stop stop-color="#FFF" stop-opacity="0"/><stop offset=".073" stop-color="#FFF"/><stop offset=".927" stop-color="#FFF"/><stop offset="1" stop-color="#FFF" stop-opacity="0"/></linearGradient>
    <mask id="${mask}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect x="${fx}" y="0" width="${fw}" height="${H}" fill="url(#${id})"/></mask>
    </defs><rect width="${W}" height="${H}" fill="url(#${light})"/>
    <image x="${fx}" y="${fy}" width="${fw}" height="${fh}" preserveAspectRatio="none" mask="url(#${mask})" xlink:href="${SUNRISE_WASH}"/>`;
 },
 align:"left",justify:"center",textArea:{x:.108,y:.085,w:.765,h:.292},
 title:{font:"notodisplay",size:.090,color:"#382C44",weight:400,lineHeight:1.088},
 subtitle:{font:"notodisplay",size:.04,color:"#61465E",italic:true},
 names:{font:"onest",size:.023,color:"#5C455F",weight:500,upper:true,tracking:.205},
 ornament:undefined,spine:{font:"notodisplay",color:"#42334A"},
 back:{color:"#493648",font:"notodisplay",area:{x:.16,y:.28,w:.68,h:.39}},
};
export const quietSkyInterior: Omit<InteriorDesign,"id">&{id:"sunrisequietsky"}={
 ...watercolor,id:"sunrisequietsky",paper:"#FBF6ED",display:{font:"notodisplay",weight:400},
 type:{...watercolor.type,heading:"notodisplay",headingWeight:400,headingItalic:false,body:"literata"},
 label:{font:"onest",weight:500,upper:true,tracking:.205,size:6.6},
 palette:{ink:"#362D3E",muted:"#68576C",accent:"#794E67",rule:"#DDC6CB",ornament:"#A2667B"},
 opener:{...watercolor.opener,align:"center",top:.227,titleSize:29,art:"sunrise-quiet-sky",vignette:false,
 numeral:{font:"notodisplay",weight:400,italic:true,size:47},
 fill:{paper:"#F3E4DA",ink:"#362D3E",muted:"#675464",accent:"#714F68",rule:"#D2B6C0",ornament:"#A16E7E"}},
 folio:{align:"outer",dashes:false},photos:{frame:"none",caption:"italic"},pairsWith:["sunrisequietsky"],
};
/** A soft wash steadies the centered type without inventing a label or a panel. */
export function quietSkyChapter({w,h}:ArtContext):Shape[]{
  return [{kind:"rect",x:-3,y:-3,w:w+6,h:h+6,fill:"#FFF0E6",grad:{
    type:"linear",x1:.3,y1:0,x2:.37,y2:1,stops:[
     [0,"#F2E8EE",.45],[.28,"#F8EFE9",.55],[.52,"#FFF0E6",.63],
     [.68,"#FFF0E6",.38],[.86,"#F9E7E7",.30],[1,"#F0DFE7",.34],
    ],
  }}];
}
