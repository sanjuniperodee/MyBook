import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { inTransaction, executor } from "@/shared/infrastructure/database";
import { crmSettings, outboxEvents, users } from "@/shared/infrastructure/db/schema";
import { pool } from "@/shared/infrastructure/db";
import { DrizzleInboundLog, DrizzleLinkStore, DrizzleOutboundQueue, markSaudaOrigin } from "@/modules/integrations/sauda/infrastructure/persistence";
import { SAUDA_CHANGED } from "@/modules/integrations";

/**
 * Мост Sauda на настоящем PostgreSQL: триггеры миграции 0132 (флаг, пометка origin, только значимые поля), очередь
 * отправки, пары и журнал вебхуков. Запуск: INTEGRATION=1 npx vitest run tests/sauda-bridge.integration.test.ts
 * (база из DATABASE_URL с применёнными миграциями; тест включает и выключает sauda.enabled — только тестовая база).
 */
const run = process.env.INTEGRATION === "1" ? describe : describe.skip;
const TAG = `sauda-it-${Date.now()}`;

const flag = async (value: "on" | "off") => {
  await executor().insert(crmSettings).values({ key: "sauda.enabled", value }).onConflictDoUpdate({ target: crmSettings.key, set: { value } });
};
const captured = async (id: string) =>
  (await executor().select().from(outboxEvents).where(and(eq(outboxEvents.type, SAUDA_CHANGED), sql`${outboxEvents.payload}->>'id' = ${id}`))).map((r) => r.payload as { entity: string; op: string });
const newClient = async () => {
  const [u] = await executor().insert(users).values({ name: "Тест Мостов", email: `${TAG}-${Math.random().toString(36).slice(2)}@example.test`, role: "user", passwordHash: "x" }).returning({ id: users.id });
  return u.id;
};

run("мост Sauda (PostgreSQL)", () => {
  const made: string[] = [];
  beforeAll(() => flag("off"));
  afterAll(async () => {
    await flag("off");
    for (const id of made) await executor().delete(users).where(eq(users.id, id));
    await executor().delete(outboxEvents).where(eq(outboxEvents.type, SAUDA_CHANGED));
    await pool.end();
  });

  it("флаг выключен — триггеры ничего не пишут", async () => {
    const id = await newClient();
    made.push(id);
    expect(await captured(id)).toEqual([]);
  });

  it("флаг включён — новая запись и значимая правка попадают в outbox, правка незначимого поля — нет", async () => {
    await flag("on");
    const id = await newClient();
    made.push(id);
    expect(await captured(id)).toEqual([{ entity: "contact", id, op: "upsert" }]);
    await executor().update(users).set({ lastSeenAt: new Date() }).where(eq(users.id, id));
    expect(await captured(id)).toHaveLength(1);
    await executor().update(users).set({ name: "Тест Мостов-2" }).where(eq(users.id, id));
    expect(await captured(id)).toHaveLength(2);
  });

  it("запись моста (origin=sauda) не возвращается в очередь — нет эха", async () => {
    await flag("on");
    const id = await newClient();
    made.push(id);
    await inTransaction(async () => {
      await markSaudaOrigin();
      await executor().update(users).set({ name: "Из Sauda" }).where(eq(users.id, id));
    });
    expect(await captured(id)).toHaveLength(1);
    // Пометка действует до конца транзакции: следующая правка — снова в очередь.
    await executor().update(users).set({ name: "Из MyBooks" }).where(eq(users.id, id));
    expect(await captured(id)).toHaveLength(2);
  });

  it("очередь: правки склеиваются, done не удаляет строку, если пришло новое событие", async () => {
    const q = new DrizzleOutboundQueue();
    const mybooksId = crypto.randomUUID();
    const first = crypto.randomUUID();
    const second = crypto.randomUUID();
    await q.enqueue({ entity: "deal", mybooksId, op: "upsert", eventId: first, changedAt: new Date("2026-12-01T00:00:00Z") });
    const [claimed] = (await q.claim(100, 60_000, new Date())).filter((i) => i.mybooksId === mybooksId);
    expect(claimed.eventId).toBe(first);
    await q.enqueue({ entity: "deal", mybooksId, op: "upsert", eventId: second, changedAt: new Date("2026-12-02T00:00:00Z") });
    await q.done(claimed);
    const again = (await q.claim(100, 60_000, new Date())).filter((i) => i.mybooksId === mybooksId);
    expect(again.map((i) => i.eventId)).toEqual([second]);
    await q.done(again[0]);
    expect((await q.claim(100, 60_000, new Date())).filter((i) => i.mybooksId === mybooksId)).toEqual([]);
  });

  it("пары уникальны в обе стороны", async () => {
    const links = new DrizzleLinkStore();
    const a = crypto.randomUUID();
    const s = crypto.randomUUID();
    await links.save({ entity: "task", mybooksId: a, saudaId: s, origin: "mybooks", originVersion: 1 });
    await links.save({ entity: "task", mybooksId: a, saudaId: s, origin: "mybooks", originVersion: 2 });
    expect((await links.bySauda("task", s))?.originVersion).toBe(2);
    await expect(links.save({ entity: "task", mybooksId: crypto.randomUUID(), saudaId: s, origin: "mybooks", originVersion: 1 })).rejects.toThrow();
  });

  it("журнал вебхуков: повтор id события отсекается, release снимает отметку", async () => {
    const log = new DrizzleInboundLog();
    const id = crypto.randomUUID();
    expect(await log.claim(id, "deal.updated")).toBe(true);
    expect(await log.claim(id, "deal.updated")).toBe(false);
    await log.release(id);
    expect(await log.claim(id, "deal.updated")).toBe(true);
    await log.finish(id, "applied");
  });
});
