/** An imaginary sunset ridge. Controlled silhouettes and directional rock faces; one native geometry for SVG/PDF. */
import { n, rng } from "../covers/svg-kit";
import type { Rect } from "../formats";
import type { Point, Shape } from "./geometry";
import { polygon } from "./geometry";

type Knot=readonly [number,number];
type Range={crest:readonly Knot[]; rock:string; foot:string; cool:string; light:string; crack:string; grain:number; slope:number};
const far:Range={
  crest:[[-.21,.75],[-.08,.646],[.006,.637],[.062,.60],[.112,.617],[.168,.58],[.204,.583],[.237,.545],[.27,.54],[.295,.553],[.345,.553],[.387,.596],[.434,.58],[.484,.61],[.53,.584],[.564,.552],[.594,.558],[.622,.545],[.651,.58],[.687,.597],[.746,.627],[.805,.609],[.855,.583],[.882,.605],[.92,.59],[.953,.632],[1.02,.59],[1.21,.609]],
  rock:"#bd98a6",foot:"#e0aba7",cool:"#92718c",light:"#ffe0c3",crack:"#9f7d94",grain:.004,slope:.121,
};
const massif:Range={
  crest:[[-.20,.72],[-.09,.68],[-.035,.656],[.009,.675],[.049,.653],[.084,.648],[.116,.632],[.143,.637],[.169,.613],[.216,.601],[.242,.566],[.268,.571],[.29,.554],[.32,.511],[.342,.509],[.372,.49],[.391,.497],[.401,.525],[.429,.548],[.462,.551],[.501,.586],[.531,.59],[.576,.626],[.611,.633],[.65,.658],[.695,.667],[.729,.682],[.78,.678],[.827,.7],[.91,.684],[1.01,.712],[1.2,.731]],
  rock:"#967d9a",foot:"#bea0b0",cool:"#50425f",light:"#ffdbb9",crack:"#574862",grain:.0085,slope:.234,
};
const right:Range={
  crest:[[-.2,.80],[-.10,.805],[.07,.822],[.134,.795],[.24,.804],[.31,.788],[.385,.787],[.46,.751],[.54,.753],[.599,.733],[.65,.728],[.691,.705],[.721,.703],[.764,.664],[.800,.672],[.839,.645],[.884,.631],[.898,.637],[.927,.607],[.95,.608],[.973,.582],[.995,.575],[1.018,.589],[1.072,.562],[1.13,.552],[1.21,.544]],
  rock:"#776582",foot:"#857693",cool:"#37314b",light:"#cba2ad",crack:"#382f4a",grain:.009,slope:.205,
};
const foreground:Range={
  crest:[[-.21,.753],[-.13,.766],[-.091,.737],[-.047,.726],[-.013,.696],[.026,.717],[.046,.716],[.064,.746],[.13,.757],[.168,.786],[.209,.783],[.238,.808],[.30,.817],[.345,.842],[.365,.849],[.412,.839],[.456,.856],[.51,.86],[.561,.875],[.631,.871],[.685,.901],[.753,.889],[.818,.887],[.885,.863],[.923,.857],[.96,.823],[1.016,.804],[1.09,.794],[1.21,.761]],
  rock:"#4b435e",foot:"#302e42",cool:"#211f34",light:"#b098ac",crack:"#2b2b43",grain:.006,slope:.155,
};
const scale=(f:Rect,p:Point):Point=>({x:f.x+p.x*f.w,y:f.y+p.y*f.h});
const pathLine=(f:Rect,a:Point[])=>a.map((p,i)=>{const q=scale(f,p);return `${i?"L":"M"}${n(q.x)} ${n(q.y)}`}).join("");
function paper(s:Shape[],f:Rect,a:Point[],color:string,opacity:number){
  s.push({kind:"path",d:polygon(a.map(p=>scale(f,p))),fill:color,opacity});
}
function ridge(range:Range,f:Rect,seed:number,quiet:boolean){
  const rand=rng(seed), pts:Point[]=[];
  for(let i=0;i<range.crest.length-1;i++){
    const [ax,ay]=range.crest[i], [bx,by]=range.crest[i+1];
    pts.push({x:ax,y:ay});
    const steps=Math.ceil((bx-ax)*200);
    for(let j=1;j<steps;j++){
      const t=j/steps, a=Math.sin(t*Math.PI);
      const gran=range.grain*a*((rand()-.56)*.68+(Math.sin(j*1.94+i*4.6))*.23);
      pts.push({x:ax+(bx-ax)*t,y:ay+(by-ay)*t+gran});
    }
  }
  const [x,y]=range.crest.at(-1)!;pts.push({x,y});
  const height=(u:number)=>{
    let l=0,r=pts.length-1;
    while(r-l>1){const k=(l+r)>>1;if(pts[k].x>u)r=k;else l=k;}
    const a=pts[l],b=pts[r], t=(u-a.x)/(b.x-a.x);
    return a.y+(b.y-a.y)*Math.min(1,Math.max(0,t));
  };
  const shapes:Shape[]=[{
    kind:"path",d:polygon([...pts,{x:1.21,y:1.18},{x:-.21,y:1.18}].map(p=>scale(f,p))),
    fill:range.rock,grad:{type:"linear",x1:.51,y1:0,x2:.36,y2:.78,stops:[[0,range.rock,1],[.95,range.foot,1]]},
  }];
  // Fold ribs grow down from real ridgelines and bend between beds. Shadow is on the left;
  // increasingly narrow streaks of snow/light wrap the sunward edge, not the entire slope.
  for(let i=1;i<range.crest.length-2;i++){
    const [u,top]=range.crest[i], prev=range.crest[i-1],next=range.crest[i+1];
    if ((i%3===1&&top>next[1]) || top>prev[1]+.011 || u<-.07 || u>1.12 || (range!==massif&&i%4===2)) continue;
    const width=.009+rand()*.037, foot=range.slope*(.32+rand()*.91);
    const pitch=next[1]-prev[1], turn=pitch>.011 ? 1 : pitch<-.013 ? -1 : i%4===1 ? -1 : 1;
    const sweep=foot*(.20+rand()*.70)*turn;
    const root= Math.min(1.17,u+width);
    const crest=[{x:u,y:top},{x:u+width*.28,y:height(u+width*.28)+.001},{x:root,y:height(root)+.001}];
    const p=(t:number,dx:number,dy:number)=>{const xx=u+sweep*t+dx;return {x:xx,y:Math.max(height(xx)+.001,top+foot*t+dy)};};
    const valley=[p(.24,width*.34,.003),p(.46,width*.13,.002),p(.64,-width*.20,.009),p(.81,-width*.12,0),p(1,.012,0)];
    const left=[p(.79,-width*.72,.006),p(.61,-width*.63,-.004),p(.39,-width*.59,-.005),p(.26,-width*.55,-.009)];
    paper(shapes,f,[crest[0],...valley,...left],range.cool,(quiet?.13:.26)+rand()*.13);
    const limit=(foot>.145?.43:.58)+rand()*.22;
    const lit=[...crest,p(.27,width*.55,-.001),p(limit,width*.35,-.004),p(limit*.70,width*.06,-.008),p(.24,-width*.08,-.007)];
    paper(shapes,f,lit,range.light,(quiet?.12:.23)+rand()*(range===massif?.29:.12));
  }
  // High pockets keep brighter ice only in the protected channels.
  const cornices=range===massif?[[.369,.031,.071],[.321,.021,.036],[.288,.018,.046],[.388,.019,.039]]:range===far?[[.226,.017,.033],[.617,.016,.037],[.851,.019,.035]]:[];
  for(const [ux,width,drop] of cornices){
    const base=height(ux);
    const p=(dx:number,dy:number)=>{const x=ux+dx*width;return {x,y:Math.max(height(x)+.0006,base+dy*drop)};};
    const snow=[p(0,.01),p(.36,.06),p(.52,.074),p(.72,.124),p(1,.28),p(1.19,.50),p(.98,.44),p(.91,.68),p(.72,.54),p(.69,.89),p(.49,.68),p(.37,1),p(.27,.66),p(.14,.54),p(.17,.36)];
    paper(shapes,f,snow,range.light,quiet?.34:.58);
    paper(shapes,f,[p(0,.01),p(.34,.06),p(.49,.082),p(.69,.13),p(.57,.36),p(.31,.29),p(.19,.49)],"#ffe8ce",quiet?.23:.65);
  }
  // Broken cleavage marks stay below the silhouette. The lower layers hide the rest naturally.
  let hair="", warm="";
  for(let j=0;j<(quiet?55:141);j++){
    const x=-.065+rand()*1.142,y=height(x)+.009+rand()**1.55*range.slope;
    const len=(j%3===0?-.64:1)*(.008+rand()*.036), tilt=(j%3===0?-1:1)*(.37+rand()*1.16);
    const to=(k:number,tweak:number)=>{const xx=x+k*len;return {x:xx,y:Math.max(y+k*len*tilt+tweak,height(xx)+.002)};};
    const d=pathLine(f,[{x,y},to(.27,.0012*(rand()-.5)),to(.58,-.0014*rand()),to(1,0)]);
    if(j%4===0)warm+=d;else hair+=d;
  }
  shapes.push({kind:"path",d:hair,stroke:range.crack,width:Math.max(.11,f.w*.00105),opacity:quiet?.18:.23,round:true},
    {kind:"path",d:warm,stroke:range.light,width:Math.max(.12,f.w*.0012),opacity:quiet?.22:.31,round:true});
  return shapes;
}

function mist(f:Rect,y:number,drift:number,length:number,opacity:number,color:string):Shape{
  const yy=f.y+y*f.h, x0=f.x+drift*f.w,w=f.w*length,h=f.h*.012;
  return {kind:"path",
    d:`M${n(x0)} ${n(yy)}C${n(x0+w*.21)} ${n(yy-h*.57)} ${n(x0+w*.75)} ${n(yy-h*.89)} ${n(x0+w)} ${n(yy-h*.35)}
      C${n(x0+w*.70)} ${n(yy-h*.12)} ${n(x0+w*.26)} ${n(yy+h*.38)} ${n(x0)} ${n(yy)}Z`,
    fill:color,opacity,grad:{type:"linear",x1:0,y1:0,x2:1,y2:.3,stops:[[0,color,0],[.38,color,.8],[.69,color,1],[1,color,0]]}};
}

function birds(f:Rect): Shape[]{
  return [[.19,.456,.016,-9],[.269,.438,.013,12],[.348,.424,.010,-2]].map(([x,y,k,a],i)=>{
    const s=f.w*k,xx=f.x+x*f.w,yy=f.y+y*f.h;
    return {kind:"path",d:i===1?"M-1.3 .19Q-.88 -.51 -.44 -.26Q-.22 -.19 0 0Q.42 -.46 .8 -.41L1.33 -.05Q.81 -.2 .51 -.04Q.21 .12 0 .16Q-.32 -.11 -.55 -.12Q-.93 -.2 -1.3 .19Z":"M-1.3 .11Q-.91 -.39 -.56 -.37Q-.29 -.36 .03 -.02Q.43 -.56 .72 -.50Q1 -.43 1.25 -.14Q.87 -.24 .62 -.22Q.34 -.13 .01 .15Q-.33 -.17 -.56 -.20Q-.88 -.18 -1.3 .11Z",fill:"#483b55",opacity:.83,transform:`translate(${n(xx)} ${n(yy)}) rotate(${a}) scale(${n(s)})`};
  });
}

export function sunsetMountainLight(f:Rect, variant:"cover"|"interior"|"back"="cover", chapter=0):Shape[]{
  const interior=variant==="interior", back=variant==="back", quiet=interior||back;
  const land = interior?{...f,y:f.y+f.h*.468,h:f.h*.556}:back?{...f,y:f.y+f.h*.20,h:f.h*.84}:f;
  const shapes:Shape[]=[];
  if(!quiet){
    shapes.push({kind:"rect",x:f.x-f.w*.21,y:f.y-f.h*.12,w:f.w*1.42,h:f.h*1.32,fill:"#f0c4b0",grad:{type:"linear",x1:.44,y1:0,x2:.50,y2:.71,
      stops:[[0,"#f7dfc8",1],[.39,"#f5d8c3",1],[.7,"#ecc0b2",1],[1,"#dfabaf",1]]}});
  }
  const disc=scale(land,{x:back?.54:.746,y:quiet?.51:.529});
  if(!back){
    shapes.push({kind:"circle",cx:disc.x,cy:disc.y,r:f.w*(quiet?.094:.25),fill:"#ffdcc1",
      grad:{type:"radial",cx:.50,cy:.50,r:.50,stops:[[0,"#ffdbb9",quiet?.50:.95],[.39,"#ffe1c5",quiet?.24:.50],[1,"#ffd6ba",0]]}},
      {kind:"circle",cx:disc.x,cy:disc.y,r:f.w*(quiet?.059:.114),fill:quiet?"#f2c5a8":"#ffefd1"});
    if(!quiet) shapes.push(...birds(f));
  }
  if(!back){
    shapes.push(mist(land,.589,.48,.65,quiet?.41:.60,"#ffe7ce"),mist(land,.602,-.21,.65,.37,"#fff0d8"));
    if(!quiet) shapes.push(mist(land,.45,.52,.60,.41,"#fff3d7"),mist(land,.573,-.15,1,.39,"#ffe6c8"));
  }
  shapes.push(...ridge(far,land,thirdSeed(108,chapter),quiet),
    mist(land,.703,.04,1.08,quiet?.52:.62,"#dfb3aa"),
    ...ridge(massif,land,thirdSeed(26,chapter),quiet),
    mist(land,.777,.35,.74,quiet?.58:.74,"#dfb8b0"),mist(land,.805,-.16,.76,quiet?.38:.53,"#deb3b1"),
    ...ridge(right,land,thirdSeed(235,chapter),quiet),
    mist(land,.866,.25,.79,quiet?.30:.48,"#e4c4bc"),
    ...ridge(foreground,land,thirdSeed(506,chapter),quiet));
  return shapes;
}

const thirdSeed=(seed:number,chapter:number)=>seed+(chapter%29)*1951;
