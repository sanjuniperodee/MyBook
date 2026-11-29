import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/shared/infrastructure/db/schema";

const globalForDb = globalThis as unknown as { __mybookPool?: Pool; __mybookDb?: NodePgDatabase<typeof schema> };

/**
 * Пул на процесс: 10 (DATABASE_POOL_SIZE). 24.11 пробовали 6 — в пиках все 6 заняты и до 34 запросов ждали соединения
 * (журнал замеров), а соединение Postgres — всего 2–5 МБ: вернули 10. mybook-worker — 12 (проходы планировщика держат
 * соединение под блокировку, deploy/ecosystem.config.cjs). Простаивающее соединение закрывается через 10 с.
 * Пик занятых и очередь — в журнале замеров (kind: mem, db*), см. poolStats.
 */
/**
 * Параметры сессии Postgres для соединений пула. JIT выключен (29.11): база маленькая (~140 МБ), а планировщик сильно
 * переоценивает коррелированные подзапросы по сделкам (оценка 0,8–6 млн при jit_above_cost 100 000) и компилирует
 * LLVM-ом каждый раз — «Финансы» 525 мс, из них JIT 509; реестр продаж 442 мс, JIT 407. Без JIT — 25 и 33 мс.
 * Вернуть — DATABASE_JIT=on. Свой PGOPTIONS (если задан) дописывается следом.
 */
export function sessionOptions(env: Record<string, string | undefined> = process.env): string | undefined {
  const parts = [env.DATABASE_JIT === "on" ? "" : "-c jit=off", env.PGOPTIONS ?? ""].map((x) => x.trim()).filter(Boolean);
  return parts.length ? parts.join(" ") : undefined;
}

function createPool() {
  const p = new Pool({
    connectionString: process.env.DATABASE_URL ?? "postgres://mybook:mybook@localhost:5432/mybook",
    max: Number(process.env.DATABASE_POOL_SIZE) || 10,
    idleTimeoutMillis: Number(process.env.DATABASE_IDLE_MS) || 10_000,
    options: sessionOptions(),
  });
  const stats = poolStats();
  const note = () => {
    stats.peakBusy = Math.max(stats.peakBusy, p.totalCount - p.idleCount);
    stats.peakWaiting = Math.max(stats.peakWaiting, p.waitingCount);
  };
  p.on("acquire", note);
  p.on("connect", note);
  stats.read = () => ({ total: p.totalCount, idle: p.idleCount, waiting: p.waitingCount, max: Number(process.env.DATABASE_POOL_SIZE) || 10 });
  return p;
}

type PoolStats = { peakBusy: number; peakWaiting: number; read?: () => { total: number; idle: number; waiting: number; max: number } };
/** Счётчики пула — в globalThis: журнал замеров (perfLog) читает их, не загружая этот модуль. */
export function poolStats(): PoolStats {
  const g = globalThis as Record<symbol, unknown>;
  return (g[Symbol.for("mybook.poolStats")] ??= { peakBusy: 0, peakWaiting: 0 }) as PoolStats;
}

export const pool = globalForDb.__mybookPool ?? createPool();
export const db = globalForDb.__mybookDb ?? drizzle(pool, { schema });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__mybookPool = pool;
  globalForDb.__mybookDb = db;
}
