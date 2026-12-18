import type { CoverTemplate } from "../types";
import { bg, n, rng } from "../svg-kit";
import { breaker } from "../../interior-art/breaker-study";
import { ocean } from "./ocean";

export const oceanBreakerStudy: CoverTemplate = {
  ...ocean, id:"oceanbreakerproof", hidden:true, texture:undefined, swatch:"#0B2E3D",
  align:"left", justify:"center", namesFirst:true, lines:false,
  textArea:{x:.097,y:.064,w:.82,h:.309},
  title:{font:"notodisplay",size:.151,weight:400,italic:true,color:"#F6F6EC",tracking:-.036,lineHeight:.99},
  subtitle:{font:"notodisplay",size:.045,weight:400,italic:true,color:"#DCEBE4",lineHeight:1.13},
  names:{font:"onest",size:.025,weight:500,tracking:.23,upper:true,color:"#C1D4D4",lineHeight:1},
  spine:{font:"notodisplay",color:"#ECF5F2"},
  back:{...ocean.back,font:"notodisplay",brandPaper:"#0B2E3D",color:"#ECF5F2"},
  art:(g,{uid:u})=>{
    const f=g.front,w=f.w,h=f.h;
    const wave=breaker(w,h,f.x,f.y);
    const add=(d:string,fill:string,stroke="none",width=.2,opacity=1)=>`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${n(width)}" opacity="${n(opacity)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    const defs=`<defs>
      <linearGradient id="${u}deep" x1="0" y1=".04" x2=".76" y2="1"><stop stop-color="#0A293A"/><stop offset=".38" stop-color="#0C3848"/><stop offset=".68" stop-color="#105667"/><stop offset=".87" stop-color="#168988"/><stop offset="1" stop-color="#81AD9C"/></linearGradient>
      <radialGradient id="${u}refraction" cx=".86" cy=".71" r=".65"><stop stop-color="#73C2A8" stop-opacity=".45"/><stop offset="1" stop-color="#207470" stop-opacity="0"/></radialGradient>
      <linearGradient id="${u}curl" x1=".24" y1="0" x2=".74" y2="1"><stop stop-color="#132E3F"/><stop offset=".48" stop-color="#144D55"/><stop offset=".65" stop-color="#4FA496"/><stop offset="1" stop-color="#99C4AF"/></linearGradient>
      <linearGradient id="${u}milk" x1="0" y1=".2" x2=".9" y2="1"><stop stop-color="#719C91"/><stop offset=".47" stop-color="#E6EBDA"/><stop offset=".78" stop-color="#D9E9DF"/><stop offset="1" stop-color="#6FB8A9"/></linearGradient>
      <clipPath id="${u}bound"><path d="M${n(f.x-.1)},0H${n(g.width)}V${n(g.height)}H${n(f.x-.1)}Z"/></clipPath>
    </defs>`;
    const area=`x="${n(f.x)}" width="${n(g.width-f.x)}" height="${n(g.height)}"`;
    const r=rng(611);
    let sea="";
    // The darkest current stays quiet under actual type; the refraction only brushes the front board.
    for(let i=0;i<330;i++){
      const t=r(), l=.014+r()**2*.12;
      const depth=-.265+r()*.667;
      const hi=i%5===0;
      sea+=add(wave.path(t,t+l,depth,938+i,.004+r()*.008),"none",hi?"#A1D0BB":"#5A9B95",.06+(r()**2)*.33,hi?.25:.13);
    }
    let pigment="";
    const rand=rng(16901);
    // Flecks of broken surf outside the leading edge and drops through a stilled cyan undercurrent.
    // These are independent (vary in width, depth, curvature and alpha), so no two sections repeat.
    for(let k=0;k<274;k++){
      const x=-.04+rand()*1.08;
      const shift=-.038+(rand()**.85)*.229;
      const spread=.013+rand()**1.5*.078;
      const shape=wave.band(x,x+spread,shift,.0017+rand()*rand()*.018,432+k);
      const tint=k%9===0?"#217D79":k%7===0?"#568879":k%5===0?"#F4F8EF":"#AACCBC";
      pigment+=add(shape,tint,"none",0,.09+rand()*rand()*.44);
    }
    const colorFlashes = [
      { a:-.07,b:.22,d:.026,w:.135,seed:226,alpha:.29 },
      { a:.14,b:.53,d:.036,w:.11,seed:452,alpha:.24 },
      { a:.46,b:.95,d:.015,w:.18,seed:363,alpha:.31 },
      { a:.83,b:1.10,d:.049,w:.134,seed:119,alpha:.32 },
    ];
    const whiteFlashes = [
      {a:-.07,b:.23,d:.005,w:.025,seed:159,alpha:.75},
      {a:.15,b:.38,d:.003,w:.030,seed:317,alpha:.73},
      {a:.32,b:.56,d:.001,w:.025,seed:11,alpha:.76},
      {a:.51,b:.79,d:-.002,w:.032,seed:451,alpha:.62},
      {a:.75,b:.96,d:-.001,w:.026,seed:726,alpha:.79},
      {a:.92,b:1.10,d:.004,w:.030,seed:18,alpha:.65},
    ];
    return defs+bg(g,"#0B2E3D")+`<g clip-path="url(#${u}bound)"><rect ${area} fill="url(#${u}deep)"/><rect ${area} fill="url(#${u}refraction)"/>`
      +sea
      +add(wave.band(-.21,1.19,-.026,.099,816),`url(#${u}curl)`,"none",0,.59)
      +add(wave.band(-.10,1.315,-.006,.051,874),`url(#${u}milk)`,"none",0,.42)
      +colorFlashes.map(({a,b,d,w,seed,alpha})=>add(wave.band(a,b,d,w,seed),`url(#${u}milk)`,"none",0,alpha)).join("")
      +whiteFlashes.map(({a,b,d,w,seed,alpha})=>add(wave.band(a,b,d,w,seed),"#ECF6E9","none",0,alpha)).join("")
      +pigment
      +wave.strokes.map((s,j)=>add(s,"none",["#F3FAEC","#D5EBDA","#A2C7B5","#EAF0E3","#3D776C","#DEEEE1","#B2D7C4"][j],.09+j*.064,.39+j*.047)).join("")
      +wave.spray.map((s,j)=>add(s,["#EAF2E4","#CBE1CF","#EBF6E8","#F6F9EE","#94C5AE","#D3E4CE","#A3CBB8"][j],"none",0,.34+j*.054)).join("")+"</g>";
  },
};
