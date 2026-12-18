import { velvet } from "./velvet";
import { bg, n } from "../svg-kit";
import type { CoverTemplate } from "../types";
import { velvetRidge } from "../../studies/generated/velvet-staged-art";

/** Private study: a new staged textile sculpture. Existing catalog photography remains unchanged. */
export const velvetRidgeStudy: CoverTemplate = {
  ...velvet, id:"velvetridgeproof", photo:undefined, hidden:true, texture:undefined, swatch:"#280D1B",
  align:"left", justify:"center", namesFirst:true, ornament:undefined, lines:false,
  textArea:{x:.084,y:.093,w:.770,h:.289},
  title:{font:"intertight",size:.162,weight:800,tracking:-.032,lineHeight:.97,color:"#FFEFE4"},
  subtitle:{font:"intertight",size:.048,weight:400,tracking:-.012,lineHeight:1.1,color:"#F3D6C8"},
  names:{font:"onest",size:.024,weight:500,upper:true,tracking:.19,lineHeight:1.04,color:"#F4CABB"},
  spine:{font:"intertight",color:"#FDF1E4"},
  back:{font:"intertight",color:"#FDF1E4",brandPaper:"#280D1B",area:{x:.15,y:.12,w:.75,h:.50}},
  art:(g,ctx)=>{
    if(ctx.layer==="decor")return "";
    const f=g.front,u=ctx.uid;
    const left=f.x-(g.spine?1.8:0);
    const h=g.height, w=g.width-left;
    const hinge=g.spine?`<defs><linearGradient id="${u}hinge"><stop stop-color="#280D1B"/><stop offset="1" stop-color="#280D1B" stop-opacity="0"/></linearGradient></defs><rect x="${n(left)}" y="0" width="${n(f.w*.11)}" height="${n(h)}" fill="url(#${u}hinge)"/>`:"";
    const flag=`<defs><linearGradient id="${u}grazing" gradientUnits="userSpaceOnUse" x1="${n(f.x+f.w*.84)}" y1="0" x2="${n(f.x+f.w*.96)}" y2="${n(f.h*.60)}"><stop stop-color="#280D1B" stop-opacity=".34"/><stop offset=".41" stop-color="#280D1B" stop-opacity=".28"/><stop offset="1" stop-color="#280D1B" stop-opacity="0"/></linearGradient></defs><rect x="${n(left)}" y="0" width="${n(w)}" height="${n(h)}" fill="url(#${u}grazing)"/>`;
    return bg(g,"#280D1B")+`<image x="${n(left)}" y="0" width="${n(w)}" height="${n(h)}" href="${velvetRidge}" preserveAspectRatio="xMidYMid slice"/>`+flag+hinge;
  },
};
