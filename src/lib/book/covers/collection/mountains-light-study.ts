import type { Rect } from "../../formats";
import { sunsetMountainLight } from "../../interior-art/mountain-light-study";
import type { Shape } from "../../interior-art/geometry";
import type { CoverTemplate } from "../types";
import { bg, n } from "../svg-kit";
import { mountains } from "./mountains";

/** Adapter for the shapes shared with the chapter artwork. No browser filters or raster. */
function svg(s:Shape,uid:string,i:number){
  const g=s.grad,id=uid+"ea"+i;
  const defs=g?`<defs>${g.type==="linear"?
    `<linearGradient id="${id}" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}">`:
    `<radialGradient id="${id}" cx="${g.cx}" cy="${g.cy}" r="${g.r}">`}
    ${g.stops.map(([at,color,o])=>`<stop offset="${at}" stop-color="${color}" stop-opacity="${o}"/>`).join("")}
    </${g.type}Gradient></defs>`:"";
  const fill=g?`url(#${id})`:s.fill??"none", alpha=s.opacity??1;
  if(s.kind==="circle") return defs+`<circle cx="${n(s.cx)}" cy="${n(s.cy)}" r="${n(s.r)}" fill="${fill}" opacity="${alpha}"/>`;
  if(s.kind==="rect") return defs+`<rect x="${n(s.x)}" y="${n(s.y)}" width="${n(s.w)}" height="${n(s.h)}" fill="${fill}" opacity="${alpha}"/>`;
  return defs+`<path d="${s.d}" fill="${fill}" opacity="${alpha}"${s.transform?` transform="${s.transform}"`:""}${s.stroke?` stroke="${s.stroke}" stroke-width="${s.width}" stroke-linejoin="round" stroke-linecap="round"`:""}/>`;
}
const panel=(f:Rect,id:string,variant:"cover"|"back",x:number,y:number,w:number,h:number)=>
  `<defs><clipPath id="${id}clip"><rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"/></clipPath></defs>
  <g clip-path="url(#${id}clip)">${sunsetMountainLight(f,variant).map((s,i)=>svg(s,id,i)).join("")}</g>`;

export const mountainsLightStudy: CoverTemplate = {
  ...mountains,id:"mountainslightproof",hidden:true,texture:undefined,
  swatch:"linear-gradient(#f7d9c3 0 54%,#9b819c 55% 73%,#49415b 100%)",
  textArea:{x:.106,y:.104,w:.788,h:.306},align:"left",justify:"center",
  title:{font:"notodisplay",weight:400,size:.112,lineHeight:.98,color:"#392c3d",tracking:-.031},
  subtitle:{font:"literata",weight:400,size:.038,lineHeight:1.1,italic:true,color:"#604657"},
  names:{font:"onest",weight:600,size:.026,upper:true,tracking:.158,color:"#5f4659"},
  spine:{font:"notodisplay",color:"#fff0dc"},
  back:{...mountains.back,font:"literata",color:"#442f45",brandPaper:"#f5d9c3"},
  art:(g,{uid})=>{
    let out=bg(g,"#f5d9c3");
    const {front:f,back,spine,width,height}=g;
    if(back) out+=panel(back,uid+"b","back",0,0,spine?.x??back.w,height);
    const x=spine?spine.x+spine.w:0;
    out+=panel(f,uid+"f","cover",x,0,width-x,height);
    if(spine)out+=`<rect x="${n(spine.x)}" y="0" width="${n(spine.w)}" height="${n(height)}" fill="#4b3d52"/>`;
    return out;
  },
};
