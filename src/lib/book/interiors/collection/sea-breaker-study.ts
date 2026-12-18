import type { InteriorDesign } from "../types";
import { sea } from "./sea";

/** Opt-in oceanic study, with a warm tidal-paper stock and a single engraving below the type. */
export const seaBreakerStudy: InteriorDesign = {
  ...sea, paper:"#F6F5ED",
  type:{...sea.type,heading:"notodisplay",headingWeight:400,headingItalic:true,body:"literata"},
  display:{font:"notodisplay",weight:400,italic:true,tracking:-.027},
  label:{font:"onest",weight:500,size:7.5,tracking:.16,upper:true},
  palette:{ink:"#15313B",muted:"#4E6869",accent:"#2F6667",rule:"#C8D7CE",ornament:"#698F8A"},
  opener:{align:"left",number:"padded",numeral:{font:"onest",size:12,weight:500,tracking:.09},titleSize:42,top:.275,art:"breaker-study",vignette:false},
  heading:{align:"left",size:1.64,accent:true},runningHead:"none",divider:"space",leadIn:false,
  folio:{align:"outer",font:"label"},photos:{frame:"none",caption:"italic"},pairsWith:["oceanbreakerproof"],
};
