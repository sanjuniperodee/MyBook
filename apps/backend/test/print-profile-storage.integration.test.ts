import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { describe } from "vitest";
import * as schema from "@/shared/infrastructure/db/schema";
import { printProfileStore } from "../src/modules/crm-admin/print-profile.store";
import { exercisePrintProfiles, printProfileFixtureDdl } from "./print-profile-storage.cases";

/** Opt-in, independent of DATABASE_URL. Requires a disposable local PostgreSQL called mybook_print_test. */
const url = process.env.MYBOOK_PRINT_TEST_DATABASE_URL;
describe.skipIf(!url)("print drafts on PostgreSQL", () => exercisePrintProfiles(async () => {
  const parsed = new URL(url!);
  if (!["postgresql:", "postgres:"].includes(parsed.protocol) || !["localhost","127.0.0.1","[::1]"].includes(parsed.hostname)
    || parsed.pathname !== "/mybook_print_test" || parsed.search) throw new Error("Only a local disposable print test database is allowed");
  const space = "print_test_" + randomUUID().replaceAll("-", "");
  const admin = new Pool({connectionString:url});
  await admin.query("create schema " + space);
  const pool = new Pool({connectionString:url, options:"-c search_path="+space});
  const close = async () => { await pool.end(); await admin.query("drop schema " + space + " cascade"); await admin.end(); };
  try {
    await pool.query(printProfileFixtureDdl);
    return {store:printProfileStore(drizzle(pool,{schema})), sql: async s => (await pool.query(s)).rows, close};
  } catch (e) { await close(); throw e; }
}));
