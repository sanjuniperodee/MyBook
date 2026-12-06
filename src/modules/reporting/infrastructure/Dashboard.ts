import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, ne, or, sql } from "drizzle-orm";
import { orderEvents, orders, users } from "@/shared/infrastructure/db/schema";
import { executor } from "@/shared/infrastructure/database";
import { progressCols, textStepSql } from "@/shared/infrastructure/db/bookProgress";
import { storeTimeZone } from "@/shared/domain/time";
import { iso, localDay } from "./time";
import { inPipelines, ownClientOrders, type Viewer } from "./conditions";

/**
 * Обзор магазина за период: выручка по дням, сравнение с прошлым периодом, воронка когорты, дедлайны, внимание. Задачи
 * сотрудника на сегодня — в «Моём дне» над обзором (myDay).
 */
export async function dashboard(period: number | { from: Date; to: Date; prev: { from: Date; to: Date } }, viewer: Viewer) {
  // Строки заказов (сроки, внимание, события) — роли «только свои» только по своим клиентам; суммы магазина — общие.
  const own = ownClientOrders(viewer);
  const db = executor();
  // Границы периода в часовом поясе магазина (пояс — параметром запроса)
  const tz = storeTimeZone();
  // Период — последние N дней или даты «с … по …» как в «Финансах» (конец не включается).
  const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`;
  const start = typeof period === "number" ? sql`(${iso(localDay(-(period - 1)))}::date at time zone ${tz})` : ts(period.from);
  const prevStart = typeof period === "number" ? sql`(${iso(localDay(-(2 * period - 1)))}::date at time zone ${tz})` : ts(period.prev.from);
  const end = typeof period === "number" ? sql`'infinity'::timestamptz` : ts(period.to);
  const prevEnd = typeof period === "number" ? start : ts(period.prev.to);

  const [dailyRes, curRes, prevRes, [newUsers], funnelRows, byPlanRes, deadlines, dealDeadlines, attention, events] = await Promise.all([
    // Выручка — единый журнал revenue_events: оплаченные заказы, платежи по ручным сделкам, успешные сделки без заказа.
    db.execute<{ d: string; sum: number; n: number }>(sql`
      select to_char((e.at at time zone ${tz})::date, 'YYYY-MM-DD') as d, sum(e.amount)::int as sum, count(distinct e.sale_id)::int as n
      from revenue_events e where e.at >= ${start} and e.at < ${end} group by 1`),
    // agreed — часть выручки без денег в журнале: успешные сделки без заказа и без платежей (analytics-d6, подписываем).
    db.execute<{ sum: number; n: number; agreed: number }>(sql`
      select coalesce(sum(e.amount), 0)::int as sum, count(distinct e.sale_id)::int as n, coalesce(sum(e.amount) filter (where e.kind = 'deal'), 0)::int as agreed
      from revenue_events e where e.at >= ${start} and e.at < ${end}`),
    db.execute<{ sum: number; n: number }>(sql`
      select coalesce(sum(e.amount), 0)::int as sum, count(distinct e.sale_id)::int as n from revenue_events e where e.at >= ${prevStart} and e.at < ${prevEnd}`),
    db
      .select({
        cur: sql<number>`count(*) filter (where ${users.createdAt} >= ${start} and ${users.createdAt} < ${end})::int`,
        prev: sql<number>`count(*) filter (where ${users.createdAt} >= ${prevStart} and ${users.createdAt} < ${prevEnd})::int`,
      })
      .from(users)
      // «Новые клиенты» — только клиенты: заведённые сотрудники в показатель не входят (analytics-d5).
      .where(eq(users.role, "user")),
    // Воронка по когорте зарегистрировавшихся в периоде
    db.execute<{ registered: number; with_book: number; engaged: number; ordered: number; paid: number }>(sql`
      select
        count(*)::int as registered,
        count(*) filter (where exists (select 1 from books b where b.user_id = u.id))::int as with_book,
        count(*) filter (where exists (
          select 1 from books b where b.user_id = u.id
          and ${textStepSql({ theme: sql`b.theme`, ...progressCols(sql`b.id`) })}))::int as engaged,
        count(*) filter (where exists (select 1 from orders o where o.user_id = u.id) or exists (select 1 from revenue_events e where e.client_id = u.id))::int as ordered,
        count(*) filter (where exists (select 1 from revenue_events e where e.client_id = u.id))::int as paid
      from users u where u.created_at >= ${start} and u.created_at < ${end} and u.role = 'user'`),
    db.execute<{ plan: string; sum: number; n: number }>(sql`
      select e.plan, sum(e.amount)::int as sum, count(distinct e.sale_id)::int as n from revenue_events e where e.at >= ${start} and e.at < ${end} group by e.plan`),
    db
      .select()
      .from(orders)
      .where(and(isNotNull(orders.desiredDate), lte(orders.desiredDate, iso(localDay(14))), inArray(orders.status, ["pending_payment", "paid", "in_production"]), own))
      .orderBy(asc(orders.desiredDate))
      .limit(8),
    // Сроки ручных сделок (без заказа на сайте): дата в поле «Дата события», открытые, с деньгами и без.
    db.execute<{ id: string; number: number; title: string; contact_name: string; due: string; amount: number; paid: number }>(sql`
      select d.id, d.number, d.title, d.contact_name, d.custom_fields->>'event_date' as due, d.amount,
        coalesce((select sum(case when p.kind = 'refund' then -p.amount else p.amount end) from crm_payments p where p.deal_id = d.id), 0)::int as paid
      from crm_deals d join crm_stages s on s.id = d.stage_id
      where s.kind = 'open' and d.order_id is null and (d.custom_fields->>'event_date') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        and (d.custom_fields->>'event_date') <= ${iso(localDay(14))}
        -- Роль «только свои» — свои сделки и неразобранные (как список сделок), без чужих клиентов и денег.
        ${viewer.seesAll ? sql`` : sql`and (d.assignee_id is null or d.assignee_id = ${viewer.userId})`}
        ${viewer.pipelines ? sql`and ${inPipelines(viewer, sql`d.stage_id`)}` : sql``}
      order by due limit 8`),
    db
      .select()
      .from(orders)
      .where(and(or(and(eq(orders.status, "paid"), ne(orders.plan, "digital")), and(eq(orders.status, "pending_payment"), isNotNull(orders.paymentClaimedAt))), own))
      .orderBy(asc(orders.createdAt))
      .limit(10),
    db
      .select({ e: orderEvents, number: orders.number, orderId: orders.id })
      .from(orderEvents)
      .innerJoin(orders, eq(orderEvents.orderId, orders.id))
      .where(and(gte(orderEvents.createdAt, localDay(-14)), own))
      .orderBy(desc(orderEvents.createdAt))
      .limit(10),
  ]);
  const zero = { sum: 0, n: 0, agreed: 0 };
  return { daily: dailyRes.rows, cur: curRes.rows[0] ?? zero, prev: prevRes.rows[0] ?? zero, newUsers, funnelRows: { rows: funnelRows.rows }, byPlan: byPlanRes.rows, deadlines, dealDeadlines: dealDeadlines.rows, attention, events };
}
