import type { InteriorDesign } from "../types";
import { mountains } from "./mountains";
const palette={ ink:"#392c3d",muted:"#624e63",accent:"#705269",rule:"#dac4c9",ornament:"#987b8e" };

export const mountainsLightStudyInterior: InteriorDesign = {
  ...mountains, paper:"#fbf4e9",palette,
  type:{...mountains.type,heading:"notodisplay",headingWeight:400},
  display:{font:"notodisplay",weight:400,tracking:-.024},
  label:{font:"onest",weight:600,upper:true,tracking:.15,size:8.0},
  opener:{...mountains.opener, art:"mountainLightStudy", number:"label", numeral:undefined, kicker:undefined,
    align:"left",titleSize:34,top:.236,vignette:false, fill:{...palette,paper:"#fbf4e9"}},
  divider:"rule", folio:{align:"outer",font:"label"},titlePage:{layout:"left",size:37},
};
