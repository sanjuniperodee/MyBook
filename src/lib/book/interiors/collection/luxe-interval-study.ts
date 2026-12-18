import type { InteriorDesign } from "../types";
import { velvetInterval } from "../../studies/generated/velvet-staged-art";
import { luxe } from "./luxe";

/** Diffuse lights come up on the inside. The live chapter title belongs to the authored quiet part of the image. */
export const luxeIntervalStudy: InteriorDesign = {
  ...luxe, paper:"#F5E5E0", frame:"none",
  type:{...luxe.type,heading:"intertight",headingWeight:600,headingItalic:false,body:"spectral",bodySize:10.65},
  display:{font:"intertight",weight:800,tracking:-.027},
  label:{font:"onest",weight:500,upper:true,tracking:.145,size:7.2},
  palette:{ink:"#301D2A",muted:"#482C3C",accent:"#51293C",rule:"#CDB0B6",ornament:"#A57E8C"},
  opener:{align:"left",number:"padded",numeral:{font:"onest",weight:500,size:11,tracking:.12},
    titleSize:37,top:.095,vignette:false,plate:{href:velvetInterval,top:.581,mode:"scene"}},
  heading:{align:"left",size:1.53,accent:true,face:{font:"intertight",weight:600}},
  divider:"space",runningHead:"none",folio:{align:"outer",font:"label"},photos:{frame:"none",caption:"italic"},
  text:{align:"left",indent:0,paraGap:.50,measure:.92},dropCap:{style:"raised",lines:2,face:{font:"intertight",weight:800},color:"accent"},
  titlePage:{layout:"left",size:42},pairsWith:["velvetridgeproof"],
};
