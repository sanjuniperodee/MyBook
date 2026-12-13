import "server-only";
import { asc, desc, eq, sql } from "drizzle-orm";
import { books, crmAssigneeHistory, crmCalls, crmConversations, crmDeals, crmNotes, crmRoles, crmTasks, orders, photos, users } from "@/shared/infrastructure/db/schema";
import { booksId } from "@/shared/infrastructure/db/refs";
import { answeredSql, totalSql, wordsSql } from "@/shared/infrastructure/db/bookProgress";
import { executor } from "@/shared/infrastructure/database";

export async function dealById(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [deal] = await executor().select().from(crmDeals).where(eq(crmDeals.id, id)).limit(1);
  return deal ?? null;
}

/** Карточка сделки: лента, задачи, звонки, переписка, клиент и его книги, заказ. */
export async function dealCard(deal: { id: string; clientId: string | null; orderId: string | null }, sections: { calls: boolean; chats: boolean }) {
  const db = executor();
  const [noteRows, taskRows, callRows, convs, [client], [order], bookRows] = await Promise.all([
    db.select().from(crmNotes).where(eq(crmNotes.dealId, deal.id)).orderBy(desc(crmNotes.createdAt)).limit(100),
    db.select().from(crmTasks).where(eq(crmTasks.dealId, deal.id)).orderBy(sql`${crmTasks.doneAt} nulls first`, asc(crmTasks.dueAt)),
    sections.calls ? db.select().from(crmCalls).where(eq(crmCalls.dealId, deal.id)).orderBy(desc(crmCalls.startedAt)).limit(30) : Promise.resolve([]),
    sections.chats ? db.select().from(crmConversations).where(eq(crmConversations.dealId, deal.id)).orderBy(desc(crmConversations.lastMessageAt)) : Promise.resolve([]),
    deal.clientId ? db.select({ id: users.id, name: users.name, email: users.email, phone: users.phone, lastSeenAt: users.lastSeenAt }).from(users).where(eq(users.id, deal.clientId)).limit(1) : Promise.resolve([]),
    deal.orderId ? db.select({ id: orders.id, number: orders.number, status: orders.status, amount: orders.amount, plan: orders.plan }).from(orders).where(eq(orders.id, deal.orderId)).limit(1) : Promise.resolve([]),
    deal.clientId
      ? db
          .select({
            id: books.id,
            title: books.title,
            theme: books.theme,
            authorName: books.authorName,
            recipientName: books.recipientName,
            status: books.status,
            updatedAt: books.updatedAt,
            answered: answeredSql(booksId),
            total: totalSql(booksId),
            words: wordsSql(booksId),
            photos: sql<number>`(select count(*)::int from ${photos} p where p.book_id = ${booksId})`,
          })
          .from(books)
          .where(eq(books.userId, deal.clientId))
          .orderBy(desc(books.updatedAt))
          .limit(3)
      : Promise.resolve([]),
  ]);
  return { noteRows, taskRows, callRows, convs, client: client ?? null, order: order ?? null, bookRows };
}

/** Клиент коротко: кого предлагаем привязать к сделке (нашёлся по телефону), язык кабинета и роль — для счёта из чата. */
export async function clientBrief(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [u] = await executor().select({ id: users.id, name: users.name, email: users.email, phone: users.phone, locale: users.locale, role: users.role, managerId: users.managerId }).from(users).where(eq(users.id, id)).limit(1);
  return u ?? null;
}

/**
 * «Нить» сделки — история смен ответственного (crm_assignee_history): кому, кем и с какой причиной сделка передавалась
 * (круг, принятие, передача в сервис после оплаты, возврат продавцу при отмене). Имена — на странице по списку сотрудников.
 */
export async function dealAssigneeHistory(dealId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(dealId)) return [];
  return executor()
    .select({
      at: crmAssigneeHistory.createdAt,
      fromAssigneeId: crmAssigneeHistory.fromAssigneeId,
      toAssigneeId: crmAssigneeHistory.toAssigneeId,
      reason: crmAssigneeHistory.reason,
      actorId: crmAssigneeHistory.actorId,
      stageId: crmAssigneeHistory.stageId,
    })
    .from(crmAssigneeHistory)
    .where(eq(crmAssigneeHistory.dealId, dealId))
    .orderBy(asc(crmAssigneeHistory.createdAt));
}

/** Ключ роли сотрудника (null — без роли или не найден): «Передать в сервис» скрыта, когда сделку уже ведёт отдел сервиса. */
export async function staffRoleKey(userId: string | null) {
  if (!userId) return null;
  const [row] = await executor().select({ key: crmRoles.key }).from(users).leftJoin(crmRoles, eq(users.crmRoleId, crmRoles.id)).where(eq(users.id, userId)).limit(1);
  return row?.key ?? null;
}
