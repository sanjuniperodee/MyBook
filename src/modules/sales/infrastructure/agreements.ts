import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { executor } from "@/shared/infrastructure/database";
import type { DealMoney } from "../application";
import { readGifts, type AgreementGift } from "@/shared/domain/agreementGifts";
import { agreementCopies } from "@/shared/domain/pricing";

export interface DealAgreement {
  dealId: string;
  dealNumber: number;
  /** Цена книги (первого экземпляра выбранного тарифа или тиража из copies экземпляров), о которой договорились, ₸. Доставка и допы считаются сверху. */
  agreedTotal: number;
  /** Экземпляров одной книги, которые покрывает agreedTotal (тираж); 1 — обычная договорённость на книгу. */
  copies?: number;
  /** Уже принято менеджером (платежи минус возвраты), ₸. */
  prepaid: number;
  /** Тариф, о котором договорились (PlanId), если менеджер его указал. */
  plan: string | null;
  /** Что по договорённости бесплатно: упаковка, доставка (если клиент их выберет). */
  gifts?: AgreementGift[];
  /** Срок, к которому клиенту нужна книга (поле «дата события» сделки), YYYY-MM-DD. */
  deadline: string | null;
  /** Клиент оплатил сразу несколько книг: какая по счёту сейчас, сколько всего и сколько ещё осталось оформить (и денег по ним). */
  /** implicit — сделки заведены по отдельности (не пакетом): сколько всего книг оплачено, неизвестно, считаем оставшиеся. */
  batch?: { index: number; size: number; left: number; agreedLeft: number; prepaidLeft: number; implicit?: boolean } | null;
  /** Кому книга (поле сделки «получатель»), если указано. */
  recipient?: string | null;
}

/**
 * «Договорённость» по сделке d (chat-invoices 1.3) — одно правило для всех мест, где решается, вычитать ли предоплату:
 * сделка заведена менеджером (источник «вручную») или оплачена по счёту из чата (тариф договорённости и деньги).
 * Без тарифа сделка с деньгами договорённостью не считается: иначе её цена стала бы потолком для любого тарифа.
 */
const isAgreement = (d: SQL) => sql`(${d}.source = 'manual' or (${d}.agreed_plan is not null and exists (select 1 from crm_payments p where p.deal_id = ${d}.id)))`;

/**
 * Принято по сделке: платежи минус возвраты. У книги пакета (клиент оплатил сразу несколько) — её доля общих денег пакета:
 * деньги делятся поровну по номеру книги (остаток — первым), не больше цены книги. Так не важно, в какой сделке пакета лежит платёж
 * (счёт — в первой, форма клиента — в каждой), и каждая книга забирает свою часть.
 */
const paidSum = (d: SQL) => sql`(case when ${d}.batch_id is null
  then coalesce((select sum(case when p.kind = 'refund' then -p.amount else p.amount end) from crm_payments p where p.deal_id = ${d}.id), 0)
  else least(${d}.amount, (select (t.total / ${d}.batch_size) + case when ${d}.batch_index < (t.total % ${d}.batch_size) then 1 else 0 end
      from (select coalesce(sum(case when p.kind = 'refund' then -p.amount else p.amount end), 0)::int as total from crm_payments p join crm_deals b on b.id = p.deal_id where b.batch_id = ${d}.batch_id) t)) end)::int`;

/**
 * Договорённость с клиентом: сделка-договорённость (см. isAgreement) с суммой, по которой ещё нет заказа, — открытая или
 * в «успехе» с принятыми деньгами. Когда клиент оформляет заказ на сайте, цена берётся отсюда, а предоплата вычитается из «к оплате».
 */
export async function agreementForClient(userId: string): Promise<DealAgreement | null> {
  const d = sql.raw("d");
  const r = await executor().execute<{ id: string; number: number; amount: number; paid: number; deadline: string | null; recipient: string | null; plan: string | null; copies: number | null; gifts: string[] | null; batch_id: string | null; batch_index: number | null; batch_size: number | null }>(sql`
    select d.id, d.number, d.amount, d.agreed_plan as plan, d.agreed_copies as copies, d.agreed_gifts as gifts, d.batch_id, d.batch_index, d.batch_size, nullif(d.custom_fields->>'event_date', '') as deadline, nullif(d.custom_fields->>'recipient', '') as recipient, ${paidSum(d)} as paid
    from crm_deals d join crm_stages s on s.id = d.stage_id
    where d.client_id = ${userId} and d.order_id is null and d.amount > 0 and ${isAgreement(d)}
      -- Сделку без заказа, но с деньгами, могли перевести в «успех» вручную: договорённость по ней всё равно действует.
      and (s.kind = 'open' or (s.kind = 'won' and exists (select 1 from crm_payments p where p.deal_id = d.id)))
    order by (s.kind = 'open') desc, d.created_at::date desc, d.batch_index asc nulls last, d.created_at desc limit 1`);
  const row = r.rows[0];
  if (!row) return null;
  let batch: DealAgreement["batch"] = null;
  if (row.batch_id && (row.batch_size ?? 1) > 1) {
    // Пакет: сколько книг по нему ещё не оформлено и сколько денег по ним внесено.
    const left = await executor().execute<{ n: number; agreed: number; paid: number }>(sql`
      select count(*)::int as n, coalesce(sum(d.amount), 0)::int as agreed, coalesce(sum(${paidSum(d)}), 0)::int as paid
      from crm_deals d join crm_stages s on s.id = d.stage_id
      where d.batch_id = ${row.batch_id} and d.order_id is null and d.amount > 0 and ${isAgreement(d)}
        and (s.kind = 'open' or (s.kind = 'won' and exists (select 1 from crm_payments p where p.deal_id = d.id)))`);
    const l = left.rows[0];
    batch = { index: row.batch_index ?? 0, size: row.batch_size ?? 1, left: l?.n ?? 1, agreedLeft: l?.agreed ?? row.amount, prepaidLeft: Math.max(0, l?.paid ?? row.paid) };
  }
  if (!batch) {
    // Сделки заведены по отдельности: у клиента несколько договорённостей сразу — для кабинета это те же «оплаченные книги».
    const all = await executor().execute<{ n: number; agreed: number; paid: number }>(sql`
      select count(*)::int as n, coalesce(sum(d.amount), 0)::int as agreed, coalesce(sum(${paidSum(d)}), 0)::int as paid
      from crm_deals d join crm_stages s on s.id = d.stage_id
      where d.client_id = ${userId} and d.order_id is null and d.amount > 0 and ${isAgreement(d)}
        and (s.kind = 'open' or (s.kind = 'won' and exists (select 1 from crm_payments p where p.deal_id = d.id)))`);
    const a = all.rows[0];
    if (a && a.n > 1) batch = { index: 0, size: a.n, left: a.n, agreedLeft: a.agreed, prepaidLeft: Math.max(0, a.paid), implicit: true };
  }
  return { recipient: row.recipient, dealId: row.id, dealNumber: row.number, agreedTotal: row.amount, copies: agreementCopies(row.copies), prepaid: Math.max(0, row.paid), plan: row.plan, gifts: readGifts(row.gifts ?? []), deadline: row.deadline && /^\d{4}-\d{2}-\d{2}$/.test(row.deadline) ? row.deadline : null, batch };
}

/**
 * Доля сделки в деньгах без потолка цены книги: у одиночной сделки — её платежи минус возвраты, у книги пакета — её часть
 * общих денег пакета (как в paidSum, но переплата пакета остаётся видна). Тем же правилом считает «Финансы»
 * (reporting/infrastructure/Finance.ts) — держать одинаковыми.
 */
const shareSum = (d: SQL) => sql`(case when ${d}.batch_id is null
  then coalesce((select sum(case when p.kind = 'refund' then -p.amount else p.amount end) from crm_payments p where p.deal_id = ${d}.id), 0)
  else (select (t.total / ${d}.batch_size) + case when ${d}.batch_index < (t.total % ${d}.batch_size) then 1 else 0 end
      from (select coalesce(sum(case when p.kind = 'refund' then -p.amount else p.amount end), 0)::int as total from crm_payments p join crm_deals b on b.id = p.deal_id where b.batch_id = ${d}.batch_id) t) end)::int`;

/**
 * Сколько можно вернуть клиенту по сделке, у которой уже есть заказ: заказ отменён — всё, что внесено по сделке (её доля);
 * заказ в работе — только внесённое сверх предоплаты, учтённой в заказе. Деньги заказа возвращаются не отсюда.
 * null — у сделки нет заказа (возврат по обычным правилам).
 */
export async function dealRefundAfterOrder(dealId: string): Promise<number | null> {
  if (!/^[0-9a-f-]{36}$/i.test(dealId)) return null;
  const d = sql.raw("d");
  const r = await executor().execute<{ share: number; prepaid: number; cancelled: boolean }>(sql`
    select ${shareSum(d)} as share, o.prepaid_amount as prepaid, o.status = 'cancelled' as cancelled
    from crm_deals d join orders o on o.id = d.order_id where d.id = ${dealId}`);
  const row = r.rows[0];
  if (!row) return null;
  return Math.max(0, row.cancelled ? Number(row.share) : Number(row.share) - Number(row.prepaid));
}

/** Деньги клиента по сделке и договорённость по ней — тем же правилом, что и agreementForClient. */
export async function dealMoney(dealId: string): Promise<DealMoney> {
  if (!/^[0-9a-f-]{36}$/i.test(dealId)) return { paid: 0, agreement: false };
  const d = sql.raw("d");
  const r = await executor().execute<{ paid: number; agreement: boolean }>(sql`select ${paidSum(d)} as paid, ${isAgreement(d)} as agreement from crm_deals d where d.id = ${dealId}`);
  const row = r.rows[0];
  return row ? { paid: row.paid, agreement: !!row.agreement } : { paid: 0, agreement: false };
}

/**
 * Заказ по договорённости — к её сделке, в транзакции оформления: с этого момента «у сделки есть заказ» видят и счета
 * из чата (новый не выставить, оплата старого — «нужен возврат или зачёт»), а не только после подписчика воронки.
 * false — у сделки уже другой заказ.
 */
export async function attachAgreementOrder(dealId: string, orderId: string): Promise<boolean> {
  const r = await executor().execute(sql`update crm_deals set order_id = ${orderId}, updated_at = now() where id = ${dealId} and (order_id is null or order_id = ${orderId}) returning id`);
  return r.rows.length > 0;
}
