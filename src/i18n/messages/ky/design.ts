import type { Messages } from "..";
import { design_ai } from "./design-ai";
import { design_cover } from "./design-cover";
import { design_layouts } from "./design-layouts";
import { design_pages } from "./design-pages";
import { design_ui } from "./design-ui";

/** Китеп дизайнери: беттерди жасалгалоо, катмарлардан турган мукаба куруучусу жана мукаба макеттери. */
export const design: Messages["design"] = {
  readiness: {
    coverLayers: (n: number) => (n === 1 ? "Мукабада сүрөт коюлбаган бир орун бар." : `Мукабада сүрөт коюлбаган ${n} орун бар.`),
  },
  cover: design_cover,
  layouts: design_layouts,
  pages: design_pages,
  ui: design_ui,
  ai: design_ai,
};
