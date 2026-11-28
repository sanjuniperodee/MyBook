import "server-only";
import { and, asc, desc, eq, gte, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { books, crmLinkClicks, crmLinks, landingVisits, marketingSpend, orders, users } from "@/shared/infrastructure/db/schema";
import { executor } from "@/shared/infrastructure/database";
import { zonedDay } from "@/shared/domain/time";
import type { ClientContext, LandingReportSource, LandingVisitRepository, LinkRepository, ReportSource, SpendRepository } from "../application";

/** Заказ клиента (алиас o) оплачен по paid_at и не отменён — выручка канала; не isPaid() из ordering (тот — по статусу). */
const paidAndNotCancelled = sql`o.paid_at is not null and o.status <> 'cancelled'`;

/** Выборки для отчёта по каналам: когорта клиентов, заявки, переходы по ссылкам. */
export const sqlReportSource: ReportSource = {
  async rows(since, until) {
    const from = since ? sql`${since.toISOString()}::timestamptz` : sql`'-infinity'::timestamptz`;
    const to = until ? sql`${until.to.toISOString()}::timestamptz` : sql`'infinity'::timestamptz`;
    const fromDay = until ? until.first : since ? zonedDay(since) : "0000-00-00";
    const toDay = until ? until.last : "9999-12-31";
    const db = executor();
    const [clients, deals, clicks, spend] = await Promise.all([
      db.execute<{ source: unknown; started: boolean; paid: boolean; revenue: number }>(sql`
        select u.source,
          exists (select 1 from books b where b.user_id = u.id) as started,
          exists (select 1 from orders o where o.user_id = u.id and ${paidAndNotCancelled}) as paid,
          coalesce((select sum(o.amount) from orders o where o.user_id = u.id and ${paidAndNotCancelled}), 0)::int as revenue
        from users u where u.role = 'user' and u.created_at >= ${from} and u.created_at < ${to}`),
      db.execute<{ utm: unknown; source: string; client_id: string | null; won: boolean; amount: number; has_order: boolean; paid: number }>(sql`
        select d.utm, d.source, d.client_id, s.kind = 'won' as won, d.amount, d.order_id is not null as has_order,
          coalesce((select sum(case when p.kind = 'refund' then -p.amount else p.amount end) from crm_payments p where p.deal_id = d.id), 0)::int as paid
        from crm_deals d join crm_stages s on s.id = d.stage_id where d.created_at >= ${from} and d.created_at < ${to}`),
      db.execute<{ slug: string; source: string; medium: string; campaign: string; clicks: number }>(sql`
        select l.slug, l.utm_source as source, l.utm_medium as medium, l.utm_campaign as campaign, coalesce(sum(c.clicks), 0)::int as clicks
        from crm_links l left join crm_link_clicks c on c.link_id = l.id and c.day >= ${fromDay} and c.day <= ${toDay}
        group by l.id`),
      // Расход на рекламу за период по каналам — по marketing_spend_day_idx. Ровно N дней, как у когорты (N×24 ч до сейчас):
      // день начала окна — неполный, его не берём; будущие дни (запись наперёд) — тоже.
      db.execute<{ channel: string; amount: number }>(sql`select channel, coalesce(sum(amount), 0)::int as amount from marketing_spend where ${until ? sql`day >= ${fromDay} and day <= ${toDay} and ` : since ? sql`day > ${fromDay} and ` : sql``}day <= ${zonedDay(new Date())} group by channel`),
    ]);
    return {
      clients: clients.rows,
      deals: deals.rows.map((d) => ({ utm: d.utm, source: d.source, clientId: d.client_id, won: d.won, amount: d.amount, hasOrder: d.has_order, paid: d.paid })),
      clicks: clicks.rows,
      spend: spend.rows.map((r) => ({ channel: r.channel, amount: Number(r.amount) })),
    };
  },
};

export const drizzleLinks: LinkRepository = {
  async bySlug(slug) {
    const [l] = await executor().select().from(crmLinks).where(eq(crmLinks.slug, slug.toLowerCase())).limit(1);
    return l ?? null;
  },
  async byCampaign(campaign) {
    const [l] = await executor().select().from(crmLinks).where(sql`lower(${crmLinks.utmCampaign}) = ${campaign.toLowerCase()}`).orderBy(desc(crmLinks.createdAt)).limit(1);
    return l ?? null;
  },
  all: () => executor().select().from(crmLinks).orderBy(desc(crmLinks.createdAt)),
  add: async (link) => void (await executor().insert(crmLinks).values(link)),
  setArchived: async (id, archived) => void (await executor().update(crmLinks).set({ archived }).where(eq(crmLinks.id, id))),
  async recordClick(linkId, at) {
    await executor().update(crmLinks).set({ clicks: sql`${crmLinks.clicks} + 1` }).where(eq(crmLinks.id, linkId));
    await executor()
      .insert(crmLinkClicks)
      .values({ linkId, day: zonedDay(at), clicks: 1 })
      .onConflictDoUpdate({ target: [crmLinkClicks.linkId, crmLinkClicks.day], set: { clicks: sql`${crmLinkClicks.clicks} + 1` } });
  },
};

export const drizzleClientContext: ClientContext = {
  async load(clientId) {
    if (!clientId) return { locale: "ru", order: null, book: null };
    const db = executor();
    const [[client], [order], [book]] = await Promise.all([
      db.select({ locale: users.locale }).from(users).where(eq(users.id, clientId)).limit(1),
      db.select({ id: orders.id, number: orders.number }).from(orders).where(and(eq(orders.userId, clientId), eq(orders.status, "pending_payment"))).orderBy(desc(orders.createdAt)).limit(1),
      db.select({ id: books.id, title: books.title }).from(books).where(and(eq(books.userId, clientId), eq(books.status, "draft"))).orderBy(desc(books.updatedAt)).limit(1),
    ]);
    return { locale: client?.locale ?? "ru", order: order ?? null, book: book ?? null };
  },
};

export const drizzleSpend: SpendRepository = {
  async add(row) {
    const [r] = await executor().insert(marketingSpend).values(row).returning({ id: marketingSpend.id });
    return r.id;
  },
  recent: (limit) =>
    executor()
      .select({ id: marketingSpend.id, channel: marketingSpend.channel, day: marketingSpend.day, amount: marketingSpend.amount, note: marketingSpend.note, createdAt: marketingSpend.createdAt })
      .from(marketingSpend)
      .orderBy(desc(marketingSpend.day), desc(marketingSpend.createdAt))
      .limit(limit),
  async remove(id) {
    const [r] = await executor().delete(marketingSpend).where(eq(marketingSpend.id, id)).returning({ channel: marketingSpend.channel, day: marketingSpend.day, amount: marketingSpend.amount });
    return r ?? null;
  },
};

const visitColumns = {
  id: landingVisits.id,
  code: landingVisits.code,
  landing: landingVisits.landing,
  utmSource: landingVisits.utmSource,
  utmMedium: landingVisits.utmMedium,
  utmCampaign: landingVisits.utmCampaign,
  utmContent: landingVisits.utmContent,
  utmTerm: landingVisits.utmTerm,
  adId: landingVisits.adId,
  creative: landingVisits.creative,
  inApp: landingVisits.inApp,
  device: landingVisits.device,
  createdAt: landingVisits.createdAt,
  clickedAt: landingVisits.clickedAt,
  conversationId: landingVisits.conversationId,
};

export const drizzleLandingVisits: LandingVisitRepository = {
  async record(visit, clickedAt) {
    // Заход и нажатие приходят отдельно (и в любом порядке): метки берём из первого, нажатие ставим один раз.
    await executor()
      .insert(landingVisits)
      .values({ ...visit, clickedAt })
      .onConflictDoUpdate({
        target: landingVisits.code,
        set: {
          clickedAt: sql`coalesce(${landingVisits.clickedAt}, excluded.clicked_at)`,
          // Cookie пикселя появляются после загрузки счётчика — к нажатию они обычно уже есть.
          fbp: sql`coalesce(nullif(${landingVisits.fbp}, ''), excluded.fbp)`,
          fbc: sql`coalesce(nullif(${landingVisits.fbc}, ''), excluded.fbc)`,
        },
      });
  },
  async byCode(code) {
    const [v] = await executor().select(visitColumns).from(landingVisits).where(eq(landingVisits.code, code)).limit(1);
    return v ?? null;
  },
  freeClicks: (from, to) =>
    executor()
      .select(visitColumns)
      .from(landingVisits)
      .where(and(isNull(landingVisits.conversationId), isNotNull(landingVisits.clickedAt), gte(landingVisits.clickedAt, from), lte(landingVisits.clickedAt, to)))
      .orderBy(asc(landingVisits.clickedAt))
      .limit(50),
  async claim(id, conversationId, match, at, onlyFree) {
    const rows = await executor()
      .update(landingVisits)
      .set({ conversationId, match, matchedAt: at })
      .where(onlyFree ? and(eq(landingVisits.id, id), isNull(landingVisits.conversationId)) : eq(landingVisits.id, id))
      .returning({ id: landingVisits.id });
    return rows.length > 0;
  },
};

/**
 * Переходы на лендинг за период по времени захода: диалог (имя, номер), сделка с оплатой (платежи за вычетом возвратов
 * или оплаченный заказ), первое входящее сообщение после нажатия (диалог мог быть и раньше — тогда это сообщение, по
 * которому CRM связала заявку). Индекс по created_at не нужен: переходов — сотни в день.
 */
export const sqlLandingReport: LandingReportSource = {
  async rows(from, to) {
    const r = await executor().execute<{
      id: string;
      utm_source: string;
      utm_campaign: string;
      utm_content: string;
      ad_id: string;
      creative: string;
      in_app: string;
      created_at: string | Date;
      clicked_at: string | Date | null;
      conversation_id: string | null;
      match: "code" | "time" | null;
      contact_name: string | null;
      phone: string | null;
      deal_id: string | null;
      deal_number: number | null;
      paid: boolean | null;
      first_text: string | null;
      first_at: string | Date | null;
    }>(sql`
      select v.id, v.utm_source, v.utm_campaign, v.utm_content, v.ad_id, v.creative, v.in_app, v.created_at, v.clicked_at,
        v.conversation_id, v.match,
        coalesce(nullif(d.contact_name, ''), c.contact_name) as contact_name,
        coalesce(nullif(d.contact_phone, ''), case when c.chat_id ~ '^[0-9]{10,15}$' then c.chat_id end) as phone,
        d.id as deal_id, d.number as deal_number,
        (coalesce((select sum(case when p.kind = 'refund' then -p.amount else p.amount end) from crm_payments p where p.deal_id = d.id), 0) > 0
          or exists (select 1 from orders o where o.id = d.order_id and ${paidAndNotCancelled})) as paid,
        m.text as first_text, m.created_at as first_at
      from landing_visits v
      left join crm_conversations c on c.id = v.conversation_id
      left join crm_deals d on d.id = c.deal_id
      left join lateral (
        select x.text, x.created_at from crm_messages x
        where x.conversation_id = v.conversation_id and x.direction = 'in' and x.deleted_at is null
          and x.created_at >= coalesce(v.clicked_at, v.created_at) - interval '1 minute'
        order by x.created_at limit 1
      ) m on v.conversation_id is not null
      where v.created_at >= ${from.toISOString()}::timestamptz and v.created_at < ${to.toISOString()}::timestamptz
      order by v.created_at`);
    const date = (v: string | Date) => (v instanceof Date ? v : new Date(v));
    return r.rows.map((x) => ({
      id: x.id,
      utmSource: x.utm_source,
      utmCampaign: x.utm_campaign,
      utmContent: x.utm_content,
      adId: x.ad_id,
      creative: x.creative,
      inApp: x.in_app,
      createdAt: date(x.created_at),
      clickedAt: x.clicked_at ? date(x.clicked_at) : null,
      conversationId: x.conversation_id,
      match: x.match,
      contactName: x.contact_name ?? "",
      phone: x.phone ?? "",
      dealId: x.deal_id,
      dealNumber: x.deal_number,
      paid: !!x.paid,
      firstMessage: x.first_text ?? "",
      firstMessageAt: x.first_at ? date(x.first_at) : null,
    }));
  },
};
