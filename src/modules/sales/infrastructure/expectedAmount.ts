import "server-only";
import { sql } from "drizzle-orm";
import { executor } from "@/shared/infrastructure/database";

/**
 * Ожидаемая сумма сделки (crm.aiPrice): цена, названная клиенту в переписке, пока бюджета нет. Хранится отдельно от
 * бюджета (amount): лимит скидки, счёт и заказ её не берут.
 */

/**
 * Сделки «в работе» без бюджета, где после прошлого поиска цены в переписке были новые сообщения и она затихла на
 * quietMinutes (одна проверка на всплеск разговора). Свежие разговоры — первыми.
 */
export async function expectedAmountCandidates(limit: number, quietMinutes: number, now: Date): Promise<string[]> {
  const r = await executor().execute<{ id: string }>(sql`
    select d.id from crm_deals d
    join crm_stages s on s.id = d.stage_id and s.kind = 'open'
    join lateral (
      select max(c.last_message_at) as last_at from crm_conversations c where c.deal_id = d.id
    ) c on c.last_at is not null
    where d.amount = 0
      and (d.expected_checked_at is null or c.last_at > d.expected_checked_at)
      and c.last_at < ${now}::timestamptz - make_interval(mins => ${quietMinutes})
      and exists (select 1 from crm_conversations c2 join crm_messages m on m.conversation_id = c2.id where c2.deal_id = d.id and m.direction = 'out')
    order by c.last_at desc
    limit ${limit}`);
  return r.rows.map((x) => x.id);
}

export async function markExpectedChecked(dealId: string, at: Date) {
  await executor().execute(sql`update crm_deals set expected_checked_at = ${at} where id = ${dealId}`);
}

/** Сколько сделок проверено с момента from — лимит запросов к модели в сутки. */
export async function expectedCheckedSince(from: Date): Promise<number> {
  const r = await executor().execute<{ n: number }>(sql`select count(*)::int as n from crm_deals where expected_checked_at >= ${from}`);
  return r.rows[0]?.n ?? 0;
}

/** Записать ожидаемую сумму, пока бюджета нет. true — сумма изменилась (тогда пишем в ленту). */
export async function setExpectedAmount(dealId: string, amount: number): Promise<boolean> {
  const r = await executor().execute<{ id: string }>(sql`
    update crm_deals set expected_amount = ${amount}, updated_at = now()
    where id = ${dealId} and amount = 0 and expected_amount is distinct from ${amount}
    returning id`);
  return r.rows.length > 0;
}
