/** Versioned admin drafts. Measured caliper is physical; the estimate is for simulation only. */
import { z } from "zod";
import { iso, route, schemas, type RouteDef } from "./core";

export const PrintProfileFormat = z.enum(["a5", "square"]);
const millimetres = (min: number, max: number) => z.number().min(min).max(max);
const caliper = millimetres(0.02, 1);
const values = z.object({
  paperType: z.string().trim().min(1).max(60),
  grammageGsm: z.number().int().min(40).max(500),
  measuredCaliperMm: caliper.nullable(),
  estimatedCaliperMm: caliper,
  formatWidthMm: millimetres(70, 400),
  formatHeightMm: millimetres(70, 400),
  bleedMm: millimetres(0, 15),
  boardExtraWidthMm: millimetres(-25, 25),
  boardExtraHeightMm: millimetres(-25, 25),
  boardOverhangMm: millimetres(0, 12),
  hingeMm: millimetres(0, 25),
  wrapMm: millimetres(0, 50),
  spineExtraMm: millimetres(0, 15),
  safeMarginMm: millimetres(0, 25),
  minPages: z.number().int().min(4).max(512),
  pageMultiple: z.number().int().refine((n) => [2, 4, 8, 16, 32].includes(n), "Invalid signature size"),
}).strict();

export const PrintProfileValues = values.superRefine((p, c) => {
  if (p.wrapMm < p.bleedMm) c.addIssue({code: "custom", path: ["wrapMm"], message: "Wrap must contain bleed"});
  const boardW = p.formatWidthMm + p.boardExtraWidthMm, boardH = p.formatHeightMm + p.boardExtraHeightMm;
  const trimW = Math.min(p.formatWidthMm, boardW - p.boardOverhangMm);
  const trimH = Math.min(p.formatHeightMm, boardH - 2 * p.boardOverhangMm);
  if (2 * p.safeMarginMm >= Math.min(boardW, boardH, trimW, trimH)) {
    c.addIssue({code: "custom", path: ["safeMarginMm"], message: "No usable area inside safety guides"});
  }
}).register(schemas, {id: "PrintProfileValues"});
export const PrintProfileSnapshot = z.object({
  format: PrintProfileFormat, revision: z.number().int().nonnegative(), updatedAt: iso.nullable(), values: PrintProfileValues,
}).register(schemas, {id: "PrintProfileSnapshot"});
export const PrintProfileList = z.object({
  profiles: z.array(PrintProfileSnapshot),
}).register(schemas, {id: "PrintProfileList"});
export const PrintProfileWrite = z.object({
  expectedRevision: z.number().int().min(0).max(999_999_998), values: PrintProfileValues,
}).strict().register(schemas, {id: "PrintProfileWrite"});
const params = z.object({format: PrintProfileFormat});
const root = "/api/v1/crm/print-profiles";
export const crmPrintProfileRoutes = {
  crmPrintProfiles: route({method: "GET", path: root, auth: "staff", tag: "crm", summary: "Последние черновики параметров печати по форматам", response: PrintProfileList}),
  crmPrintProfileSave: route({method: "PUT", path: root + "/{format}", auth: "staff", tag: "crm", summary: "Сохранить новую ревизию черновика без изменения заказов и PDF", params, body: PrintProfileWrite, response: PrintProfileSnapshot}),
  crmPrintProfileHistory: route({method: "GET", path: root + "/{format}/history", auth: "staff", tag: "crm", summary: "Последние 20 сохранённых ревизий черновика", params, response: PrintProfileList}),
} satisfies Record<string, RouteDef>;
