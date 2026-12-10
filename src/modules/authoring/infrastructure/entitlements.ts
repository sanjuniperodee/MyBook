import "server-only";
import { and, asc, desc, eq, isNull, notExists, sql } from "drizzle-orm";
import { bookEntitlements, books, users } from "@/shared/infrastructure/db/schema";
import { executor } from "@/shared/infrastructure/database";
import type { Entitlement, EntitlementRepository } from "../domain";

type Row = typeof bookEntitlements.$inferSelect;

const toEntitlement = (r: Row): Entitlement => ({
  id: r.id,
  userId: r.userId,
  plan: r.plan,
  source: r.source,
  dealId: r.dealId,
  invoiceId: r.invoiceId,
  bookId: r.bookId,
  usedAt: r.usedAt,
  issuedBy: r.issuedBy,
  note: r.note,
  revokedAt: r.revokedAt,
  createdAt: r.createdAt,
});

const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

/** Действующий сотрудник (роль admin, не отключён): книги начинает без права на книгу — для своих тестов. */
export async function isActiveStaff(userId: string): Promise<boolean> {
  if (!isUuid(userId)) return false;
  const [r] = await executor().select({ role: users.role, staffDisabled: users.staffDisabled }).from(users).where(eq(users.id, userId)).limit(1);
  return !!r && r.role === "admin" && !r.staffDisabled;
}

/** Права на книгу (тарифы v2) в book_entitlements. */
export class DrizzleEntitlementRepository implements EntitlementRepository {
  async claim(userId: string, allowed: (e: Entitlement) => boolean, entitlementId?: string) {
    if (entitlementId !== undefined && !isUuid(entitlementId)) return { reason: "none" as const };
    // Свободные права клиента под блокировкой: параллельный мастер, начавший книгу, ждёт и увидит право занятым.
    const rows = await executor()
      .select()
      .from(bookEntitlements)
      .where(and(eq(bookEntitlements.userId, userId), isNull(bookEntitlements.bookId), isNull(bookEntitlements.revokedAt), entitlementId ? eq(bookEntitlements.id, entitlementId) : undefined))
      .orderBy(asc(bookEntitlements.createdAt), asc(bookEntitlements.id))
      .for("update");
    if (!rows.length) return { reason: "none" as const };
    const fit = rows.map(toEntitlement).find(allowed);
    return fit ? { entitlement: fit } : { reason: "kind" as const };
  }

  async attach(entitlementId: string, bookId: string, at: Date) {
    await executor().update(bookEntitlements).set({ bookId, usedAt: at, updatedAt: at }).where(eq(bookEntitlements.id, entitlementId));
  }

  async listForUser(userId: string) {
    return (await executor().select().from(bookEntitlements).where(eq(bookEntitlements.userId, userId)).orderBy(asc(bookEntitlements.createdAt))).map(toEntitlement);
  }

  async listForDeal(dealId: string) {
    return (await executor().select().from(bookEntitlements).where(eq(bookEntitlements.dealId, dealId)).orderBy(asc(bookEntitlements.createdAt))).map(toEntitlement);
  }

  async findById(id: string, opts: { lock?: boolean } = {}) {
    if (!isUuid(id)) return null;
    const q = executor().select().from(bookEntitlements).where(eq(bookEntitlements.id, id)).limit(1);
    const [r] = opts.lock ? await q.for("update") : await q;
    return r ? toEntitlement(r) : null;
  }

  async findByBook(bookId: string) {
    if (!isUuid(bookId)) return null;
    const [r] = await executor().select().from(bookEntitlements).where(eq(bookEntitlements.bookId, bookId)).limit(1);
    return r ? toEntitlement(r) : null;
  }

  async issue(input: Omit<Entitlement, "id" | "bookId" | "usedAt" | "revokedAt" | "createdAt"> & { invoiceIndex?: number | null }) {
    // Повтор выдачи по тому же счёту и номеру книги — ничего (уникальный индекс): возвращаем null.
    const [r] = await executor()
      .insert(bookEntitlements)
      .values({ userId: input.userId, plan: input.plan, source: input.source, dealId: input.dealId, invoiceId: input.invoiceId, invoiceIndex: input.invoiceIndex ?? null, issuedBy: input.issuedBy, note: input.note })
      .onConflictDoNothing()
      .returning();
    return r ? toEntitlement(r) : null;
  }

  async setPlan(id: string, plan: string) {
    await executor().update(bookEntitlements).set({ plan, updatedAt: new Date() }).where(eq(bookEntitlements.id, id));
  }

  async revoke(id: string, at: Date) {
    await executor().update(bookEntitlements).set({ revokedAt: at, updatedAt: at }).where(and(eq(bookEntitlements.id, id), isNull(bookEntitlements.bookId)));
  }

  async draftsWithoutPlan(userId: string) {
    return executor()
      .select({ id: books.id, theme: books.theme })
      .from(books)
      .where(
        and(
          eq(books.userId, userId),
          eq(books.status, "draft"),
          isNull(books.plan),
          notExists(executor().select({ id: bookEntitlements.id }).from(bookEntitlements).where(eq(bookEntitlements.bookId, books.id))),
        ),
      )
      .orderBy(desc(books.updatedAt));
  }

  async paidDealsWithoutRights(limit: number) {
    const { rows } = (await executor().execute(sql`
      select d.id as "dealId", d.client_id as "userId", d.agreed_plan as "plan"
      from crm_deals d
      join crm_stages s on s.id = d.stage_id
      where d.client_id is not null and d.order_id is null and s.kind <> 'lost'
        and not exists (select 1 from book_entitlements e where e.deal_id = d.id)
        and (select coalesce(sum(case when p.kind = 'refund' then -p.amount else p.amount end), 0) from crm_payments p where p.deal_id = d.id) > 0
      order by d.updated_at desc
      limit ${limit}
    `)) as unknown as { rows: { dealId: string; userId: string; plan: string | null }[] };
    return rows;
  }

  async lockDeal(dealId: string) {
    await executor().execute(sql`select 1 from crm_deals where id = ${dealId} for update`);
  }

  async planUsage(planId: string) {
    const { rows } = (await executor().execute(sql`
      select (select count(*) from books where plan = ${planId}) + (select count(*) from orders where plan = ${planId})
        + (select count(*) from book_entitlements where plan = ${planId}) + (select count(*) from crm_deals where agreed_plan = ${planId})
        + (select count(*) from deal_invoices where plan = ${planId}) + (select count(*) from gift_cards where plan = ${planId}) as "n"
    `)) as unknown as { rows: { n: string | number }[] };
    return Number(rows[0]?.n ?? 0);
  }
}
