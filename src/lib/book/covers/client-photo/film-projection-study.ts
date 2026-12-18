import type { CoverTemplate } from "../types";
import type { Rect } from "../../formats";
import { bg, n, photoHref, photoSlot, rng } from "../svg-kit";
import { film } from "./film";

const path=(d:string,p:string)=>`<path d="${d}" ${p}/>`;
const rect=(q:Rect,p:string)=>`<rect x="${n(q.x)}" y="${n(q.y)}" width="${n(q.w)}" height="${n(q.h)}" ${p}/>`;

function legacyFrame(f:Rect){
  const filmHeight=Math.min(f.h*.27,f.w*.38);
  const h=filmHeight-(filmHeight*.16)*2-1.2;
  return Math.min(h*1.32, (f.w*.92-6.4)/3)/h;
}

/** One still from a live book: no gallery borrowing, sample injection or blank window. */
export const filmProjectionStudy: CoverTemplate={
  ...film,id:"filmprojectionproof",hidden:true,photoSlots:1,samples:["friends"],texture:undefined,
  swatch:"linear-gradient(158deg,#f8edd8 0 36%,#d3a088 48%,#5d302b 94%)",
  align:"left",justify:"start",namesFirst:true,textArea:{x:.091,y:.078,w:.826,h:.258},
  title:{font:"oswald",weight:600,upper:true,size:.162,tracking:-.024,color:"#582721",lineHeight:.97},
  subtitle:{font:"literata",weight:400,size:.032,color:"#713930",lineHeight:1.12},
  names:{font:"onest",weight:600,upper:true,tracking:.177,size:.027,color:"#754238"},
  ornament:undefined,lines:false,
  spine:{font:"oswald",color:"#fff0d5"},back:{...film.back,font:"literata",color:"#582721",brandPaper:"#f5e8d5"},
  art:(g,ctx)=>{
    const f=g.front,u=ctx.uid;
    const ratio=legacyFrame(f);
    const square=f.w/f.h>.91;
    const w=Math.min(f.w*.888,f.h*(square?.545:.576)*ratio),h=w/ratio;
    const x=f.x+f.w*.938-w, y=f.y+f.h*(square?.409:.352);
    const img={x,y,w,h};
    const cx=x+w*.51, cy=y+h*.52;
    const wrap={x:0,y:0,w:g.width,h:g.height};
    const start=f.x+f.w*.025, end=f.x+f.w*1.02;
    const startY=f.y+f.h*.279, endY=f.y+f.h*1.18;
    const mask=`M${n(start)} ${n(startY)}
      Q${n(.6*x+.4*f.x)} ${n(f.y+f.h*.362)} ${n(f.x+f.w*.28)} ${n(f.y+f.h*.386)}
      L${n(end)} ${n(f.y+f.h*.293)}V${n(endY)}
      H${n(f.x-f.w*.15)}Z`;
    const hasAuthorInput=ctx.photos?.some(p=>!!photoHref(p));
    const context=hasAuthorInput?{...ctx,samples:undefined}:ctx;
    const canView=!!photoHref(ctx.photos?.[0]) || (!hasAuthorInput && !!ctx.samples?.[0]);
    // The projection screen itself stays warmer than the vignette. These masters are underneath all photo pixels.
    let out=`<defs>
      <linearGradient id="${u}sheet" x1=".05" y1="0" x2=".85" y2="1">
       <stop stop-color="#fcf3dc"/><stop offset=".37" stop-color="#f8ead3"/><stop offset=".68" stop-color="#e8c0a5"/><stop offset="1" stop-color="#dda989"/>
      </linearGradient>
      <linearGradient id="${u}shadow" x1=".05" y1=".21" x2=".79" y2="1">
       <stop stop-color="#eac2a4" stop-opacity="0"/><stop offset=".23" stop-color="#d99e83" stop-opacity=".41"/>
       <stop offset=".62" stop-color="#794237"/><stop offset="1" stop-color="#4b2b2a"/>
      </linearGradient>
      <radialGradient id="${u}screen" gradientUnits="userSpaceOnUse" cx="${n(cx)}" cy="${n(cy)}" r="${n(w*.82)}">
       <stop stop-color="#fff4ce" stop-opacity=".97"/><stop offset=".52" stop-color="#ffd7a7" stop-opacity=".71"/>
       <stop offset=".83" stop-color="#d39375" stop-opacity=".26"/><stop offset="1" stop-color="#b27061" stop-opacity="0"/>
      </radialGradient>
      </defs>`+bg(g,"#f5e8d5")+rect(wrap,`fill="url(#${u}sheet)"`);
    // Spill from the beam falls across the paper. Never repeat the same photo behind the screen.
    out+=path(mask,`fill="url(#${u}shadow)"`);
    out+=rect({x:f.x,y:Math.max(0,f.y),w:g.width-f.x,h:g.height-Math.max(0,f.y)},`fill="url(#${u}screen)"`);
    const lights=rng(872);let dust="";
    for(let i=0;i<181;i++){
      const rx=f.x+f.w*(.025+lights()*.95),ry=f.y+f.h*(.27+lights()*.7);
      const taper=lights(),ll=f.w*(.00045+taper*.0017);
      dust+=`M${n(rx)} ${n(ry)}h${n(ll)}`;
    }
    out+=path(dust,'fill="none" stroke="#fff0cf" stroke-width=".11" stroke-linecap="round" opacity=".26"');
    // Warm light transmitted through the transparent carrier and spilled on matte paper below it.
    // The printed optical edge is a projection artifact, not a box filled with graded pixels.
    if(canView){
      const q=(ax:number,ay:number)=>n(x+w*ax)+" "+n(y+h*ay);
      out+=path(`M${q(-.15,.91)}Q${q(.21,.99)} ${q(.54,1.014)}T${q(1.15,.945)}
        Q${q(.965,1.078)} ${q(.66,1.053)}T${q(-.15,.91)}Z`,'fill="#e6a180" opacity=".31"');
      out+=path(`M${q(-.17,.99)}Q${q(.23,1.035)} ${q(.51,1.036)}T${q(1.09,1.007)}
        Q${q(.894,1.061)} ${q(.61,1.064)}T${q(-.17,.99)}Z`,'fill="#ffdfb1" opacity=".24"');
      // Seams are adjacent to the image. Film/reproduction grain is not composited over faces.
      for(let j=11;j>=1;j--){
        const k=j/11;
        out+=rect({x:x-f.w*.019*k,y:y-f.w*.014*k,w:w+f.w*.038*k,h:h+f.w*.032*k},
          `fill="#8d4b39" opacity="${(.009+(1-k)**2*.027).toFixed(4)}"`);
      }
      out+=path(`M${q(-.014,-.010)}Q${q(.38,-.007)} ${q(1.014,-.015)}L${q(1.012,1.015)}
        Q${q(.73,1.020)} ${q(-.014,1.013)}Z`,'fill="#754737" opacity=".68"');
      out+=rect({x:x-.53,y:y-.61,w:w+1.06,h:h+1.51},'fill="#422821"');
      out+=photoSlot(context,0,img,{scene:2});
      out+=path(`M${n(x-.55)} ${n(y-.74)}H${n(x+w*.923)}`,'fill="none" stroke="#ffe6b9" stroke-width=".27" stroke-opacity=".73"');
      out+=path(`M${n(x+w*.13)} ${n(y+h+.69)}H${n(x+w+.45)}`,'fill="none" stroke="#c88d6f" stroke-width=".34" stroke-opacity=".86"');
    } else ctx.onSlot?.({slot:0,rect:img,filled:false});
    if(g.spine)out+=rect({x:g.spine.x,y:0,w:g.spine.w,h:g.height},'fill="#6c3a31"');
    return out;
  },
};
