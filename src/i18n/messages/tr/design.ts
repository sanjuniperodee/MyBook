import type { Messages } from "..";
import { design_ai } from "./design-ai";
import { design_cover } from "./design-cover";
import { design_layouts } from "./design-layouts";
import { design_pages } from "./design-pages";
import { design_ui } from "./design-ui";

/** Book designer: page design, the layered cover builder and ready-made cover layouts. */
export const design: Messages["design"] = {
  readiness: {
    coverLayers: (n: number) => (n === 1 ? "Kapakta fotoğraf eklenmemiş bir alan var." : `Kapakta fotoğraf eklenmemiş ${n} alan var.`),
  },
  cover: design_cover,
  layouts: design_layouts,
  pages: design_pages,
  ui: design_ui,
  ai: design_ai,
};
