import "server-only";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { crmDeals, crmStages, orders, users } from "@/shared/infrastructure/db/schema";
import { phoneKey, normalizePhone } from "@/shared/domain/phone";
import { toAttribution } from "@/shared/domain/channels";
import type { SettingsReader, WorkSchedule } from "@/shared/application";
import { executor } from "@/shared/infrastructure/database";
import { answeredSql, totalSql, wordsSql } from "@/shared/infrastructure/db/bookProgress";
import type { BookProgress, ClientDirectory, PaidFunnelPort, SalesSettings, StaffRouter } from "../application";
import type { StageMilestone } from "@/shared/domain/stageMilestones";
import { DEFAULT_MERGE_CLOSED_DAYS, MERGE_CLOSED_DAYS_MAX } from "../domain";
import { entryGroup } from "../domain/meta";
import { inExtra, phoneDigits } from "./persistence";

export const drizzleClients: ClientDirectory = {
  async findByPhone(phone) {
    const key = phoneKey(phone);
    if (key.length < 10) return null;
    const [u] = await executor()
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "user"), or(sql`${phoneDigits(users.phone)} = ${key}`, inExtra(users.extraPhones, key))))
      .limit(1);
    if (u) return u.id;
    const [o] = await executor().select({ id: orders.userId }).from(orders).where(sql`${phoneDigits(orders.contactPhone)} = ${key}`).orderBy(desc(orders.createdAt)).limit(1);
    return o?.id ?? null;
  },
  async profile(clientId) {
    const [u] = await executor().select({ name: users.name, email: users.email, phone: users.phone, managerId: users.managerId, source: users.source }).from(users).where(eq(users.id, clientId)).limit(1);
    if (!u) return null;
    return { name: u.name, email: u.email, phone: u.phone ? normalizePhone(u.phone) : null, managerId: u.managerId, utm: toAttribution(u.source) as Record<string, string> | null };
  },
  async adoptManager(clientId, managerId) {
    await executor().update(users).set({ managerId }).where(and(eq(users.id, clientId), isNull(users.managerId)));
  },
  /** По индексам crm_deals_client_idx и orders_user_idx; покупка из чата с заказом считается один раз. */
  async purchases(clientId) {
    const { rows } = await executor().execute<{ n: number }>(sql`
      select (
        (select count(*) from ${crmDeals} d join ${crmStages} s on s.id = d.stage_id where d.client_id = ${clientId} and s.kind = 'won')
        + (select count(*) from ${orders} o where o.user_id = ${clientId} and o.paid_at is not null and o.status <> 'cancelled'
            and not exists (select 1 from ${crmDeals} d join ${crmStages} s on s.id = d.stage_id where d.order_id = o.id and s.kind = 'won'))
      )::int as n`);
    return Math.min(99, Number(rows[0]?.n ?? 0));
  },
};

/**
 * Промокод заказа (deals-24): код подарочного сертификата (gift_cards.promo_code_id) — «Сертификат», код-приглашение
 * клиента (promo_codes.owner_user_id) — «Рекомендация».
 */
export async function orderOrigin(orderId: string): Promise<"gift" | "referral" | null> {
  const { rows } = await executor().execute<{ owner: string | null; gift: boolean }>(sql`
    select p.owner_user_id as owner, exists (select 1 from gift_cards g where g.promo_code_id = p.id) as gift
    from orders o join promo_codes p on p.code = upper(o.promo_code)
    where o.id = ${orderId}
    limit 1`);
  const r = rows[0];
  if (!r) return null;
  return r.gift ? "gift" : r.owner ? "referral" : null;
}

/** Настройки CRM, которые читают продажи: «Неразобранное», с какого действия клиента заводить сделку, круг и слияние. */
export type SalesSettingKey = "crm.unsorted" | "crm.autoDealFrom" | "crm.reassignMinutes" | "crm.mergeClosedDays" | "crm.entryStages";

/** По умолчанию не взятая заявка уходит следующему через 15 минут. */
export const DEFAULT_REASSIGN_MINUTES = 15;

export const crmSalesSettings = (settings: SettingsReader<SalesSettingKey>): SalesSettings => ({
  unsortedEnabled: async () => (await settings.get("crm.unsorted")) !== "off",
  autoDealFrom: async () => (await settings.get("crm.autoDealFrom")) as StageMilestone | "off",
  async reassignMinutes() {
    const raw = await settings.get("crm.reassignMinutes");
    const n = raw === null || raw === undefined || raw === "" ? DEFAULT_REASSIGN_MINUTES : Number(raw);
    return Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), 24 * 60) : DEFAULT_REASSIGN_MINUTES;
  },
  async entryStageId(source) {
    const group = entryGroup(source);
    if (!group) return null;
    try {
      const map = JSON.parse((await settings.get("crm.entryStages")) || "{}") as Record<string, unknown>;
      return typeof map[group] === "string" && map[group] ? (map[group] as string) : null;
    } catch {
      return null;
    }
  },
  async mergeClosedDays() {
    const raw = await settings.get("crm.mergeClosedDays");
    const n = raw === null || raw === undefined || raw === "" ? DEFAULT_MERGE_CLOSED_DAYS : Number(raw);
    return Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), MERGE_CLOSED_DAYS_MAX) : DEFAULT_MERGE_CLOSED_DAYS;
  },
});

/**
 * Номер advisory-блокировки раздачи заявок (до конца транзакции). Свой: прежде он совпадал с блокировкой сверки Kaspi
 * (раз в 5 секунд, с запросами в Kaspi), и новая заявка из WhatsApp ждала конца сверки — вебхук шлюза не укладывался в 10 секунд.
 */
const ROUTING_LOCK = 7_310_460;

/**
 * Круг на SQL. Кто в круге: активный сотрудник на смене с правом deals.edit, роль не «Руководитель» (своя роль без ключа —
 * тоже в круге). Очередь: меньше назначений за сегодня (день — в поясе магазина), при равенстве — кому дольше не назначали.
 */
export const roundRobinRouter = (schedule: WorkSchedule, timeZone: () => string): StaffRouter => ({
  isWorkTime: () => schedule.isWorkTime(new Date()),
  workMinutesBetween: (from, to) => schedule.workMinutesBetween(from, to),
  async lock() {
    await executor().execute(sql`select pg_advisory_xact_lock(${ROUTING_LOCK})`);
  },
  async next(exclude) {
    const tz = timeZone();
    const today = sql`(date_trunc('day', now() at time zone ${tz}) at time zone ${tz})`;
    const { rows } = await executor().execute<{ id: string }>(sql`
      select u.id from users u join crm_roles r on r.id = u.crm_role_id
      where u.role = 'admin' and not u.staff_disabled and u.on_shift
        and 'deals.edit' = any(r.permissions) and r.key is distinct from 'owner'
        and not (u.id = any(${`{${exclude.join(",")}}`}::uuid[]))
      order by
        (select count(*) from crm_deals d where d.assignee_id = u.id and d.assigned_at >= ${today}) asc,
        (select max(d.assigned_at) from crm_deals d where d.assignee_id = u.id) asc nulls first,
        u.created_at asc
      limit 1`);
    return rows[0]?.id ?? null;
  },
  async isActive(userId) {
    const [u] = await executor().select({ id: users.id }).from(users).where(and(eq(users.id, userId), eq(users.role, "admin"), eq(users.staffDisabled, false))).limit(1);
    return !!u;
  },
});

/** Прогресс книги: те же счётчики, что у фильтров CRM и хаба (bookProgress.ts — слова и ответы как в countWords). */
export const sqlBookProgress: BookProgress = {
  async progress(bookId) {
    const { rows } = await executor().execute<{ theme: string; answered: number; total: number; words: number }>(sql`
      select b.theme, ${answeredSql(bookId)} as answered, ${totalSql(bookId)} as total, ${wordsSql(bookId)} as words
      from books b where b.id = ${bookId}`);
    return rows[0] ?? null;
  },
};

/** Последняя правка книги — сама книга или любой её ответ. */
const bookActivity = sql.raw(`greatest(b.updated_at, (select max(q.updated_at) from book_questions q where q.book_id = b.id))`);
const PAID_ORDER = sql.raw(`('paid', 'in_production', 'shipped', 'delivered')`);
const dealPaidSum = sql.raw(`(select coalesce(sum(case when p.kind = 'refund' then -p.amount else p.amount end), 0) from crm_payments p where p.deal_id = d.id)`);
const idList = (ids: string[]) => sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `);

/** Воронка оплаченных: заказ сделки, книга клиента, выборки для прохода планировщика. */
export const sqlPaidFunnel: PaidFunnelPort = {
  async serviceAgent() {
    const { rows } = await executor().execute<{ id: string; name: string }>(sql`
      select u.id, coalesce(nullif(u.name, ''), u.email) as name
      from users u join crm_roles r on r.id = u.crm_role_id
      where r.key = 'service' and u.role = 'admin' and not u.staff_disabled
      order by (select count(*) from crm_deals d where d.assignee_id = u.id and d.closed_at is null), u.created_at
      limit 1`);
    const r = rows[0];
    return r ? { id: String(r.id), name: String(r.name) } : null;
  },
  async facts(dealId) {
    const { rows } = await executor().execute<{ order_status: string | null; book_id: string | null; book_at: Date | string | null }>(sql`
      select o.status as order_status, b.id as book_id, ${bookActivity} as book_at
      from crm_deals d
      left join orders o on o.id = d.order_id
      left join lateral (select b.* from books b where b.user_id = d.client_id order by b.updated_at desc limit 1) b on true
      where d.id = ${dealId}`);
    const r = rows[0];
    return { orderStatus: r?.order_status ?? null, bookId: r?.book_id ?? null, bookUpdatedAt: r?.book_at ? new Date(r.book_at) : null };
  },
  async paidOutside(pipelineIds, limit) {
    if (!pipelineIds.length) return [];
    const { rows } = await executor().execute<{ id: string }>(sql`
      select d.id from crm_deals d
      join crm_stages s on s.id = d.stage_id
      left join orders o on o.id = d.order_id
      where s.pipeline_id not in (${idList(pipelineIds)})
        and (
          (s.kind = 'open' and (o.status in ${PAID_ORDER} or ${dealPaidSum} > 0))
          or (s.kind = 'won' and o.id is not null and o.status <> 'cancelled' and (o.status in ${PAID_ORDER} or ${dealPaidSum} > 0))
        )
      order by d.stage_changed_at
      limit ${limit}`);
    return rows.map((r) => String(r.id));
  },
  async stalled(stageIds, before, limit) {
    if (!stageIds.length) return [];
    const { rows } = await executor().execute<{ id: string }>(sql`
      select d.id from crm_deals d
      where d.stage_id in (${idList(stageIds)})
        and coalesce((select min(p.paid_at) from crm_payments p where p.deal_id = d.id), d.stage_changed_at) < ${before}
        and not exists (select 1 from books b where b.user_id = d.client_id and ${bookActivity} >= ${before})
      order by d.stage_changed_at
      limit ${limit}`);
    return rows.map((r) => String(r.id));
  },
  async revived(stageId, limit) {
    const { rows } = await executor().execute<{ id: string }>(sql`
      select d.id from crm_deals d
      where d.stage_id = ${stageId}
        and exists (select 1 from books b where b.user_id = d.client_id and ${bookActivity} > d.stage_changed_at)
      order by d.stage_changed_at
      limit ${limit}`);
    return rows.map((r) => String(r.id));
  },
};
