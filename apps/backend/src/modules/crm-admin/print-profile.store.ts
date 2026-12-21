import type { Output, Parsed } from "@mybook/contracts";
import { PrintProfileValues } from "@mybook/contracts";
import { BOARD_OVERHANG_MM, formats, print } from "@/lib/book/formats";
import { desc, like } from "drizzle-orm";
import { db } from "@/shared/infrastructure/db";
import { crmAudit, crmSettings } from "@/shared/infrastructure/db/schema";

export type Snapshot = Output<"crmPrintProfileSave">;
type Format = Snapshot["format"];
type Write = Parsed<"crmPrintProfileSave">["body"];
export const PRINT_PROFILE_STORE = Symbol("print-profile-drafts");
const revisionLimit = 20;
const prefix = (format: Format) => "production.print-draft.v1." + format + ".";

/** Virtual revision zero: never written on GET. Density is operator-provided, thickness is unmeasured. */
export function initialProfile(format: Format): Snapshot {
  return {
    format, revision: 0, updatedAt: null, values: {
      paperType: "offset", grammageGsm: 160, measuredCaliperMm: null, estimatedCaliperMm: 0.2,
      formatWidthMm: formats[format].widthMm, formatHeightMm: formats[format].heightMm,
      bleedMm: print.bleedMm, boardExtraWidthMm: print.cover.boardExtraWidthMm, boardExtraHeightMm: print.cover.boardExtraHeightMm,
      boardOverhangMm: BOARD_OVERHANG_MM, wrapMm: print.cover.wrapMm, hingeMm: print.cover.hingeMm, spineExtraMm: print.cover.spineExtraMm,
      safeMarginMm: 5, minPages: print.minPages, pageMultiple: print.pageMultiple,
    },
  };
}

export interface PrintProfileStore {
  current(format: Format): Promise<Snapshot>;
  history(format: Format): Promise<Snapshot[]>;
  append(format: Format, body: Write, actorId: string): Promise<Snapshot | null>;
}

type Database = typeof db;
type Reader = Pick<Database, "select">;
async function revisions(reader: Reader, format: Format, limit: number): Promise<Snapshot[]> {
  const p = prefix(format);
  const rows = await reader.select({ key: crmSettings.key, value: crmSettings.value, updatedAt: crmSettings.updatedAt })
    .from(crmSettings).where(like(crmSettings.key, p + "%")).orderBy(desc(crmSettings.key)).limit(limit);
  return rows.map((row) => {
    const suffix = row.key.slice(p.length);
    if (!/^\d{9}$/.test(suffix)) throw new Error("Malformed print draft revision");
    return {format, revision: Number(suffix), updatedAt: row.updatedAt.toISOString(), values: PrintProfileValues.parse(JSON.parse(row.value))};
  });
}

/** Separate append-only namespace in the existing, site-scoped CRM settings table. No references from order/PDF generation.
 * The immutable (format, next revision) primary key is also the compare-and-swap for concurrent writers, including
 * first writes. Never rewrite a snapshot: a restore is just a new revision copying older values. Audit shares the transaction. */
export const printProfileStore = (database: Database = db): PrintProfileStore => ({
  current: async (format) => (await revisions(database, format, 1))[0] ?? initialProfile(format),
  history: (format) => revisions(database, format, revisionLimit),
  append: (format, body, actorId) => database.transaction(async (tx) => {
    const current = (await revisions(tx, format, 1))[0]?.revision ?? 0;
    if (current !== body.expectedRevision) return null;
    const revision = current + 1;
    const key = prefix(format) + String(revision).padStart(9, "0");
    const [inserted] = await tx.insert(crmSettings).values({key, value: JSON.stringify(body.values), updatedById: actorId})
      .onConflictDoNothing({target: crmSettings.key}).returning({updatedAt: crmSettings.updatedAt});
    if (!inserted) return null;
    await tx.insert(crmAudit).values({ actorId, action: "print_profile.draft_saved", entity: "print_profile", entityId: format,
      details: {revision, previousRevision: current, scope: "admin-preview"} });
    return {format, revision, updatedAt: inserted.updatedAt.toISOString(), values: body.values};
  }),
});
