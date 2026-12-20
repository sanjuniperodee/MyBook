import { afterAll, beforeAll, expect, it } from "vitest";
import { initialProfile, printProfileStore } from "../src/modules/crm-admin/print-profile.store";

/** A disposable schema with the same key/audit constraints, never shared with application or order data. */
export const printProfileFixtureDdl = `
  create table crm_settings (key text primary key, value text not null, updated_by_id uuid, updated_at timestamptz not null default now());
  create table crm_audit (id uuid primary key default gen_random_uuid(), actor_id uuid, action text not null,
    entity text not null, entity_id text, details jsonb, ip text, created_at timestamptz not null default now());
`;
export interface PrintProfileFixture {
  store: ReturnType<typeof printProfileStore>;
  sql: (source: string) => Promise<Record<string, unknown>[]>;
  close: () => Promise<void>;
}

export function exercisePrintProfiles(open: () => Promise<PrintProfileFixture>) {
  let f: PrintProfileFixture;
  const actor = "aaaa1111-1234-4000-8000-000000000001";
  const values = initialProfile("a5").values;
  beforeAll(async () => { f = await open(); });
  afterAll(async () => { if (f) await f.close(); });

  it("never writes virtual defaults and keeps both formats independent", async () => {
    expect(await f.store.current("a5")).toEqual(initialProfile("a5"));
    expect(await f.store.history("square")).toEqual([]);
    expect(await f.sql("select count(*)::int as n from crm_settings")).toEqual([{n: 0}]);
  });

  it("serialises concurrent first saves, writes one audit, and retains immutable older values", async () => {
    const writes = await Promise.all(Array.from({length: 6}, () => f.store.append("a5", {values, expectedRevision: 0}, actor)));
    expect(writes.filter(Boolean)).toHaveLength(1);
    expect(await f.sql("select count(*)::int as n from crm_audit")).toEqual([{n:1}]);
    const next = {...values, measuredCaliperMm: 0.18};
    expect(await f.store.append("a5", {values: next, expectedRevision:1}, actor)).toMatchObject({format:"a5", revision:2, values:next});
    expect(await f.store.append("a5", {values, expectedRevision:1}, actor)).toBeNull();
    expect((await f.store.history("a5")).map(p => [p.revision,p.values.measuredCaliperMm])).toEqual([[2,.18],[1,null]]);
    expect(await f.store.current("square")).toEqual(initialProfile("square"));
    expect(await f.sql("select count(*)::int as n from crm_audit")).toEqual([{n:2}]);
  });

  it("rolls back the entire append if the audit insert fails", async () => {
    await f.sql("alter table crm_audit add constraint synthetic_failure check (entity_id <> 'square')");
    try {
      await expect(f.store.append("square", {values: initialProfile("square").values,expectedRevision:0}, actor)).rejects.toThrow();
      expect(await f.store.current("square")).toEqual(initialProfile("square"));
      expect(await f.store.history("square")).toEqual([]);
    } finally { await f.sql("alter table crm_audit drop constraint synthetic_failure"); }
  });

  it("restores by appending; caps returned history without deleting earlier snapshots", async () => {
    const newer = {...values, measuredCaliperMm:0.19};
    for (let n = 2; n < 24; n++) expect(await f.store.append("a5", {values:n === 23 ? values : newer, expectedRevision:n}, actor)).not.toBeNull();
    const history = await f.store.history("a5");
    expect(history).toHaveLength(20); expect(history.at(-1)?.revision).toBe(5); expect(history[0]).toMatchObject({revision:24, values});
    expect(await f.sql("select count(*)::int as n from crm_settings")).toEqual([{n:24}]);
    expect(await f.sql("select count(*)::int as n from crm_audit")).toEqual([{n:24}]);
  });
}
