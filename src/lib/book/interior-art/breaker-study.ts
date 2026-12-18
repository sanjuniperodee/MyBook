import { n, rng } from "../covers/svg-kit";
import type { Point, Shape } from "./geometry";

/** Art is an original controlled set of continuous contours in tide coordinates, not a tiled pattern.
 * The curl, drift, pigment and lace remain deterministic when printing or rendering an editor tile. */
const noise = (seed:number,x:number) => {
  const i=Math.floor(x), t=x-i, s=t*t*(3-2*t);
  const pick=(k:number)=>{let a=Math.imul(k+seed,0x85ebca6b); a=Math.imul(a^(a>>>13),0xc2b2ae35);return (((a^(a>>>16))>>>0)/4294967295)*2-1;};
  return pick(i)*(1-s)+pick(i+1)*s;
};
const crest = (x:number) => .707-.143*x+.054*Math.sin(x*5.35+.95)+.017*Math.cos(x*12.7-2.3)
  +.045*noise(114,x*4.8)+.009*noise(312,x*23)+.004*noise(167,x*52);
const lace = (seed:number,x:number) => noise(seed,x*18)*.40+noise(seed+1,x*37)*.36+noise(seed+2,x*98)*.24;
const point=(p:Point)=>`${n(p.x)},${n(p.y)}`;
const connect=(a:Point[])=>`M${a.map(point).join(" L")}`;
export interface WaterArt { path:(a:number,b:number,offset:number,seed:number,amplitude?:number)=>string; band:(a:number,b:number,offset:number,width:number,seed:number)=>string; strokes:string[]; spray:string[]; }
export function breaker(w:number,h:number,ox=0,oy=0,levels=7): WaterArt {
  const p=(x:number,dy:number):Point=>({x:ox+w*x,y:oy+h*(crest(x)+dy)});
  const profile=(x:number,dy:number,seed:number,a:number)=>p(x,dy+lace(seed,x)*a);
  const points=(a:number,b:number,dy:number,seed:number,amp=.008)=> {
    const count=Math.max(4,Math.ceil(Math.abs(b-a)*w/1.15));
    return Array.from({length:count+1},(_,i)=>profile(a+(b-a)*i/count,dy,seed,amp));
  };
  const path=(a:number,b:number,dy:number,seed:number,amplitude?:number)=>connect(points(a,b,dy,seed,amplitude));
  const band=(a:number,b:number,dy:number,wide:number,seed:number)=>{
    const line=points(a,b,dy,seed,0.006);
    const second=line.map((v,i)=>{
      const t=i/(line.length-1), u=a+(b-a)*t;
      const feather=Math.pow(Math.sin(Math.PI*t),.62), knots = 1+noise(seed+3,u*16)*.19+noise(seed+5,u*37)*.23;
      return {x:v.x,y:v.y+h*wide*feather*knots};
    });
    return connect([...line,...second.reverse()])+"Z";
  };
  const rand=rng(11709);const strokes=Array.from({length:levels},()=> ""),spray=Array.from({length:levels},()=> "");
  // In the breaker, narrow lace curls branch into one another and collapse into pores.
  // Away from the edge, marking becomes short and thin instead of evenly spaced parallel lines.
  for(let i=0;i<520;i++){
    const a=-.05+rand()*1.10;
    const bandIndex=i%levels;
    const shift=(rand()**1.65)*.145-.053, local=shift+(noise(42,a*13)*.009);
    const span=.004+(rand()**1.5)*(.068- Math.abs(shift)*.21);
    const m=points(a,a+span,local,1846+i,.001+rand()*.007);
    if(i%5===0) {
      const half=m.slice().reverse().map((v,j)=>({x:v.x+h*.002*Math.sin(j*.7),y:v.y+h*(.002+Math.sin(j*.45)*.0015)}));
      strokes[bandIndex]+=connect([...m,...half])+"Z";
    } else strokes[bandIndex]+=connect(m);
  }
  for(let i=0;i<1250;i++){
    const x=-.04+rand()*1.08, away=(rand()**2.3)*.138-.033;
    const at=p(x,away);
    const r=h*(.00031 + rand()**2.5 * .00135)*(1-.6*Math.abs(away)/.137);
    const u=n(at.x),v=n(at.y),d=n(r),l=n(r*(1.5+.4*rand()));
    spray[i%levels]+=`M${u},${v}q${l},${d} ${l},0 q-${l},-${d} -${l},0Z`;
  }
  // Tangled sea-foam membranes: cells build a broken, twisted skin, denser exactly where the
  // crest spills. A hashed seed makes each one separate without the artificial cadence of rows.
  for(let i=0;i<910;i++){
    const x=-.04+rand()*1.11, spread=(rand()**1.5)*.115;
    const j=rand();
    const drift=.003 + spread*.42 + noise(117,x*11)*.016;
    const blob=p(x,spread), r0=w*(.0014+rand()**2.3*.014);
    const pointsCount=4+Math.floor(rand()*4);
    const skew=.54+j*.52, pitch=-.40+noise(198,x*12)*.62;
    const vertices = Array.from({length:pointsCount}, (_,k)=>{
      const angle=k*Math.PI*2/pointsCount+j;
      const rr = r0*(.67+rand()*.56);
      const dx=Math.cos(angle)*rr,dy=Math.sin(angle)*rr*skew;
      return {x:blob.x+dx+dy*pitch,y:blob.y+dy+dx*pitch+drift*h};
    });
    const beginning=vertices[0];
    // Curves converge at vertices but do not form evenly sized bubbles.
    const contour=vertices.slice(1).map((a,k)=>{
      const b=vertices[k]; return ` Q${n(b.x + (a.x-b.x)*.60 + r0*.20)},${n(b.y+(a.y-b.y)*.6 - r0*.18)} ${point(a)}`;
    }).join("");
    strokes[i%levels]+=`M${point(beginning)}${contour}`+(j>.77?"Z":"");
  }
  return {path,band,strokes,spray};
}

/** One small, original waterline ink impression on blank book stock. No illustration behind words. */
export function breakerImprint(w:number,h:number,palette:string): Shape[] {
  const H=h*.25, W=w*.72, x=w*.36, y=h*.817;
  const {path,band,strokes,spray}=breaker(W,H,x,y,4);
  const line=(d:string,opacity:number,width:number): Shape=>({kind:"path",d,stroke:palette,opacity,width,round:true});
  return [
    { kind:"path", d:band(.065,1.27,0,.18,461),fill:palette,opacity:.17 },
    { kind:"path", d:band(.28,1.21,.228,.115,416),fill:palette,opacity:.22 },
    line(path(.11,1.18,-.052,663,.006),.36,.23),
    line(path(.43,1.18,.17,812,.012),.28,.18),
    ...strokes.map((d,i)=>line(d,.12+i*.06,.07+i*.024)),
    ...spray.map((d,i):Shape=>({kind:"path",d,fill:palette,opacity:.12+i*.05})),
  ];
}
