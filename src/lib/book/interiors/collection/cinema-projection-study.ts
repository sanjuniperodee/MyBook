import type { InteriorDesign } from "../types";
import { cinema } from "./cinema";

const paper="#fbf0df";
const palette={ink:"#492823",muted:"#735044",accent:"#aa593f",rule:"#debca3",ornament:"#a95c45"};
export const cinemaProjectionStudy: InteriorDesign = {
  ...cinema,palette:{...cinema.palette},paper:"#f9f2e8",
  type:{...cinema.type,heading:"oswald",headingWeight:600},
  display:{font:"oswald",weight:600,tracking:.012},
  label:{font:"onest",weight:600,upper:true,tracking:.15,size:8.0},
  opener:{...cinema.opener,filmProjection:true,align:"left",vignette:false,
    numeral:{font:"oswald",weight:600,size:15,tracking:.05},titleSize:36,top:.17,
    fill:{...palette,paper}},
  divider:"rule",titlePage:{layout:"left",size:37},
};
