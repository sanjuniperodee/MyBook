import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { StaffContext } from "@/modules/access/domain/StaffContext";
import { isPhoneEmail } from "@/modules/identity";
import { STAFF_ACCESS, type StaffAccessPort } from "../src/core/auth/staff";
import { initialProfile, PRINT_PROFILE_STORE, type PrintProfileStore } from "../src/modules/crm-admin/print-profile.store";
import { bootTestApp, sessionOf, testUser } from "./app";

const operator = testUser("11111111-aaaa-4000-8000-000000000001", {role: "admin"});
const ordinary = testUser("11111111-aaaa-4000-8000-000000000002", {role: "admin"});
const customer = testUser("11111111-aaaa-4000-8000-000000000003");
const access: StaffAccessPort = {async resolve(user) {
  if (user.role !== "admin") return null;
  return {context: new StaffContext(user.id, "Test", null, "all", new Set(user.id === operator.id ? ["settings.manage"] : []), false, {isPhoneEmail}), gate: null};
}};
const append = vi.fn<PrintProfileStore["append"]>();
const store: PrintProfileStore = {current: async (fmt) => initialProfile(fmt), history: async () => [], append};
const headers = (user: typeof operator) => ({cookie: "mb_session="+sessionOf(user)});
const root = "/api/v1/crm/print-profiles";
const valid = {expectedRevision: 0, values: initialProfile("a5").values};
let app: NestFastifyApplication;
beforeAll(async () => {
  ({app} = await bootTestApp({users: [operator, ordinary, customer], overrides: [[STAFF_ACCESS, access], [PRINT_PROFILE_STORE, store]]}));
});
afterAll(async () => { if (app) await app.close(); });

describe("draft print profiles through the real staff API", () => {
  it("requires login and settings.manage on GET, history and PUT", async () => {
    for (const [method, url] of [["GET",root],["GET",root+"/a5/history"],["PUT",root+"/a5"]] as const) {
      const opts = {method, url, ...(method === "PUT" ? {payload: valid} : {})};
      expect((await app.inject(opts)).statusCode).toBe(401);
      for (const user of [ordinary, customer]) expect((await app.inject({...opts, headers: headers(user)})).statusCode).toBe(403);
    }
    expect(append).not.toHaveBeenCalled();
  });
  it("returns both virtual defaults with a real density but no purported measurement", async () => {
    const res = await app.inject({method: "GET", url: root, headers: headers(operator)});
    expect(res.statusCode).toBe(200);
    expect(res.json().profiles).toEqual([initialProfile("a5"), initialProfile("square")]);
    expect(valid.values).toMatchObject({grammageGsm: 160, measuredCaliperMm: null, estimatedCaliperMm: 0.2});
    expect((await app.inject({method: "GET", url: root+"/square/history", headers: headers(operator)})).json()).toEqual({profiles: []});
  });
  it("rejects invalid formats, nonphysical settings and unknown write fields", async () => {
    for (const values of [
      {...valid.values, measuredCaliperMm: 0}, {...valid.values, grammageGsm: 160.5}, {...valid.values, pageMultiple: 3},
      {...valid.values, wrapMm: 2, bleedMm: 3}, {...valid.values, formatHeightMm: 70, boardExtraHeightMm: -25, boardOverhangMm: 12, safeMarginMm: 12},
      {...valid.values, measuredCaliperMm: "0.2"}, {...valid.values, publishToOrders: true},
    ]) {
      expect((await app.inject({method: "PUT", url: root+"/a5", payload: {...valid, values}, headers: headers(operator)})).statusCode).toBe(400);
    }
    expect((await app.inject({method: "PUT", url: root+"/unknown", payload: valid, headers: headers(operator)})).statusCode).toBe(400);
    expect(append).not.toHaveBeenCalled();
  });
  it("returns saved snapshot only after storage success; stale writes are 409", async () => {
    const snapshot = {...initialProfile("square"), values: {...valid.values, measuredCaliperMm: 0.18}, revision: 1, updatedAt: "2026-01-01T00:00:00.000Z"};
    append.mockResolvedValueOnce(snapshot).mockResolvedValueOnce(null);
    const req = {method: "PUT" as const, url:root+"/square", headers: headers(operator), payload:{...valid, values: snapshot.values}};
    const ok = await app.inject(req);
    expect(ok.statusCode).toBe(200); expect(ok.json()).toEqual(snapshot);
    expect(append).toHaveBeenCalledWith("square", req.payload, operator.id);
    const stale = await app.inject(req); expect(stale.statusCode).toBe(409); expect(stale.json().code).toBe("print_profile_conflict");
  });
});
