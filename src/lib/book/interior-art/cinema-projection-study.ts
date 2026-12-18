import type { Rect } from "../formats";
import { n, rng } from "../covers/svg-kit";
import type { Shape } from "./geometry";

export function cinemaProjectionChapter(q:Rect,W:number,H:number,left:number):{under:Shape[];over:Shape[]} {
  const {x,y,w,h}=q;
  const bandStart=y-5;
  const d=`M-3 ${n(bandStart-2.2)} Q${n(W*.4)} ${n(bandStart+.42)} ${n(W+3)} ${n(bandStart-4.8)}
    V${n(H+3)}H-3Z`;
  const under:Shape[]=[
    {kind:"path",d,fill:"#c89779",grad:{type:"linear",x1:.36,y1:0,x2:.61,y2:1,
      stops:[[0,"#f3d4b6",1],[.38,"#dba689",1],[1,"#794638",1]]}},
    {kind:"rect",x:x-.74,y:y-.58,w:w+1.64,h:h+1.49,fill:"#724c41",opacity:.28},
    {kind:"rect",x:x-.32,y:y-.27,w:w+.87,h:h+.83,fill:"#442b25",opacity:.76},
  ];
  const r=rng(9171);let highlights="";
  for(let i=0;i<100;i++){
    const xx=-2+r()*(W+4), yy=bandStart+r()*(H+3-bandStart);
    highlights+=`M${n(xx)} ${n(yy)}h${n(.14+r()*.22)}`;
  }
  under.push({kind:"path",d:highlights,stroke:"#fff1d2",opacity:.23,width:.11,round:true});
  return {under,over:[
    {kind:"path",d:`M${n(x-.4)} ${n(y-.62)}H${n(x+w*.86)}`,stroke:"#fff2ce",width:.18,opacity:.81},
    {kind:"path",d:`M${n(left)} ${n(bandStart-7.2)}h${n(W*.10)}`,stroke:"#a05945",width:.31,opacity:.71},
  ]};
}
