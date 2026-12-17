import "server-only";
import { and, asc, count, eq, isNotNull, isNull, lt, lte, min, or, sql } from "drizzle-orm";
import { executor, rootDb } from "@/shared/infrastructure/database";
import { saudaInbound, saudaLinks, saudaOutbound, saudaProvisions } from "@/shared/infrastructure/db/schema";
import type { InboundLog, Link, LinkStore, OutboundItem, OutboundQueue, SaudaEntity } from "../application/ports";
import type { ProvisionRecord, ProvisionStore } from "../application/provision";

export class DrizzleLinkStore implements LinkStore {
  async get(entity: SaudaEntity, mybooksId: string): Promise<Link | null> {
    const [r] = await executor().select().from(saudaLinks).where(and(eq(saudaLinks.entity, entity), eq(saudaLinks.mybooksId, mybooksId))).limit(1);
    return r ?? null;
  }
  async bySauda(entity: SaudaEntity, saudaId: string): Promise<Link | null> {
    const [r] = await executor().select().from(saudaLinks).where(and(eq(saudaLinks.entity, entity), eq(saudaLinks.saudaId, saudaId))).limit(1);
    return r ?? null;
  }
  async save(link: Omit<Link, "syncedAt">): Promise<void> {
    await executor()
      .insert(saudaLinks)
      .values({ ...link, syncedAt: new Date() })
      .onConflictDoUpdate({
        target: [saudaLinks.entity, saudaLinks.mybooksId],
        set: { saudaId: link.saudaId, originVersion: sql`coalesce(excluded.origin_version, ${saudaLinks.originVersion})`, syncedAt: new Date() },
      });
  }
}

const item = (r: typeof saudaOutbound.$inferSelect): OutboundItem => ({ entity: r.entity, mybooksId: r.mybooksId, op: r.op, eventId: r.eventId, changedAt: r.updatedAt, attempts: r.attempts });

export class DrizzleOutboundQueue implements OutboundQueue {
  async enqueue(i: Omit<OutboundItem, "attempts">): Promise<void> {
    // Новая правка той же записи склеивается с ждущей: последнее событие, сразу в очередь, попытки с нуля.
    await executor()
      .insert(saudaOutbound)
      .values({ entity: i.entity, mybooksId: i.mybooksId, op: i.op, eventId: i.eventId, updatedAt: i.changedAt, availableAt: new Date() })
      .onConflictDoUpdate({
        target: [saudaOutbound.entity, saudaOutbound.mybooksId],
        set: { op: i.op, eventId: i.eventId, updatedAt: sql`greatest(${saudaOutbound.updatedAt}, excluded.updated_at)`, availableAt: new Date(), attempts: 0 },
      });
  }

  async claim(limit: number, leaseMs: number, now: Date): Promise<OutboundItem[]> {
    return rootDb.transaction(async (tx) => {
      const free = await tx
        .select({ entity: saudaOutbound.entity, mybooksId: saudaOutbound.mybooksId })
        .from(saudaOutbound)
        .where(and(lte(saudaOutbound.availableAt, now), or(isNull(saudaOutbound.lockedUntil), lte(saudaOutbound.lockedUntil, now))))
        // Клиенты и сделки — раньше заметок, задач, платежей и заказов, которые на них ссылаются.
        .orderBy(sql`case ${saudaOutbound.entity} when 'contact' then 0 when 'deal' then 1 when 'order' then 2 else 3 end`, asc(saudaOutbound.availableAt))
        .limit(limit)
        .for("update", { skipLocked: true });
      const out: OutboundItem[] = [];
      for (const f of free) {
        const [r] = await tx
          .update(saudaOutbound)
          .set({ lockedUntil: new Date(now.getTime() + leaseMs) })
          .where(and(eq(saudaOutbound.entity, f.entity), eq(saudaOutbound.mybooksId, f.mybooksId)))
          .returning();
        if (r) out.push(item(r));
      }
      return out;
    });
  }

  async done(i: OutboundItem): Promise<void> {
    const deleted = await rootDb
      .delete(saudaOutbound)
      .where(and(eq(saudaOutbound.entity, i.entity), eq(saudaOutbound.mybooksId, i.mybooksId), eq(saudaOutbound.eventId, i.eventId)))
      .returning({ id: saudaOutbound.mybooksId });
    // За время отправки пришла новая правка — строка осталась с новым событием: снять аренду, отправить снова.
    if (!deleted.length) await rootDb.update(saudaOutbound).set({ lockedUntil: null }).where(and(eq(saudaOutbound.entity, i.entity), eq(saudaOutbound.mybooksId, i.mybooksId)));
  }

  async fail(i: OutboundItem, error: string, nextAt: Date): Promise<void> {
    await rootDb
      .update(saudaOutbound)
      .set({ attempts: sql`${saudaOutbound.attempts} + 1`, lastError: error, availableAt: nextAt, lockedUntil: null })
      .where(and(eq(saudaOutbound.entity, i.entity), eq(saudaOutbound.mybooksId, i.mybooksId), eq(saudaOutbound.eventId, i.eventId)));
    // Новое событие пришло во время отправки — его строка уже ждёт; аренду снимаем, попытки не трогаем.
    await rootDb.update(saudaOutbound).set({ lockedUntil: null }).where(and(eq(saudaOutbound.entity, i.entity), eq(saudaOutbound.mybooksId, i.mybooksId)));
  }

  async stats(now: Date) {
    const [r] = await rootDb
      .select({ pending: count(), oldestAt: min(saudaOutbound.createdAt) })
      .from(saudaOutbound);
    const [f] = await rootDb.select({ failing: count() }).from(saudaOutbound).where(and(isNotNull(saudaOutbound.lastError), lte(saudaOutbound.createdAt, now)));
    const [last] = await rootDb.select({ lastError: saudaOutbound.lastError }).from(saudaOutbound).where(isNotNull(saudaOutbound.lastError)).orderBy(sql`${saudaOutbound.attempts} desc`).limit(1);
    return { pending: r?.pending ?? 0, failing: f?.failing ?? 0, oldestAt: r?.oldestAt ?? null, lastError: last?.lastError ?? null };
  }
}

export class DrizzleInboundLog implements InboundLog {
  async claim(eventId: string, type: string): Promise<boolean> {
    const rows = await rootDb.insert(saudaInbound).values({ eventId, type, outcome: "processing" }).onConflictDoNothing().returning({ id: saudaInbound.eventId });
    return rows.length > 0;
  }
  async finish(eventId: string, outcome: string): Promise<void> {
    await rootDb.update(saudaInbound).set({ outcome }).where(eq(saudaInbound.eventId, eventId));
  }
  async release(eventId: string): Promise<void> {
    await rootDb.delete(saudaInbound).where(and(eq(saudaInbound.eventId, eventId), eq(saudaInbound.outcome, "processing")));
  }
  /** Принятые события старше 30 дней не нужны: Sauda повторяет доставку не дольше суток. */
  async purge(olderThanDays = 30) {
    await rootDb.delete(saudaInbound).where(lt(saudaInbound.receivedAt, new Date(Date.now() - olderThanDays * 86_400_000)));
  }
}

export class DrizzleProvisionStore implements ProvisionStore {
  async get(saudaDealId: string): Promise<ProvisionRecord | null> {
    const [r] = await executor().select().from(saudaProvisions).where(eq(saudaProvisions.saudaDealId, saudaDealId)).limit(1);
    return r ? { saudaDealId: r.saudaDealId, dealId: r.dealId, userId: r.userId, login: r.login, locale: r.locale, accessLinkEnc: r.accessLinkEnc, accessExpiresAt: r.accessExpiresAt, rights: r.rights } : null;
  }
  async save(r: ProvisionRecord): Promise<void> {
    await executor()
      .insert(saudaProvisions)
      .values({ ...r, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: saudaProvisions.saudaDealId,
        set: { userId: r.userId, dealId: r.dealId, login: r.login, locale: r.locale, accessLinkEnc: r.accessLinkEnc, accessExpiresAt: r.accessExpiresAt, rights: r.rights, updatedAt: new Date() },
      });
  }
}

/**
 * Пометить текущую транзакцию «запись моста»: триггеры 0132 не кладут её изменения в outbox, и правка из Sauda не
 * уходит обратно эхом. Действует до конца транзакции (set_config(…, true)); вне транзакции — бессмысленна.
 */
export async function markSaudaOrigin(): Promise<void> {
  await executor().execute(sql`select set_config('mybooks.origin', 'sauda', true)`);
}
