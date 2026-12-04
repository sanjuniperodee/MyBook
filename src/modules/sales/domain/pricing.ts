import { getPlan, getVisiblePlans } from "@/config/site";
import type { DealSource } from "@/shared/domain/dealSources";
import { DiscountPolicy } from "@/shared/domain/discount";
import { copiesListPrice } from "@/shared/domain/pricing";

/** Источник сделки; формы присылают строку — важно лишь, «вручную» ли сделка. */
type Source = DealSource | (string & {});

/** Цена сделки против прайса: для лимита скидки, журнала deal.discount и подсказки у бюджета. */
export interface DealPrice {
  /** Тариф договорённости; null — не указан. */
  plan: string | null;
  /** Прайс: тариф договорённости, без тарифа — самый дорогой из продающихся. */
  listPrice: number;
  planless: boolean;
  /** Цена одной книги — тиража из copies экземпляров (сумма сделки). */
  price: number;
  /** На сколько процентов ниже прайса (0 — не ниже). */
  percent: number;
}

/**
 * С каким прайсом сравнивается сумма сделки. Тариф договорённости указан — с его ценой из «Цен и тарифов». Сделка «вручную»
 * без тарифа — с самым дорогим из продающихся: договорённость без тарифа — потолок цены любого тарифа, который выберет клиент
 * (chat-invoices 1.2). null — сумма не цена продажи: бюджет заявки без тарифа — только оценка. Договорённость на тираж
 * (copies экземпляров одной книги) сравнивается с прайсом тиража: первый экземпляр по цене тарифа, остальные — допэкземпляры.
 */
export function dealListPrice(plan: string | null, source: Source, copies = 1): { listPrice: number; planless: boolean } | null {
  const p = plan ? getPlan(plan) : undefined;
  if (p) return { listPrice: copiesListPrice(p.id, copies), planless: false };
  if (source !== "manual") return null;
  const top = Math.max(0, ...getVisiblePlans().map((x) => copiesListPrice(x.id, copies)));
  return top > 0 ? { listPrice: top, planless: true } : null;
}

/**
 * Цена сделки после смены тарифа книги (апсейл или понижение): прайс сдвигается на разницу тарифов, договорённая скидка в
 * тенге остаётся. Бюджета не было — цена нового тарифа. Тираж (copies) — по прайсу тиража. Не ниже нуля.
 */
export function repricedForPlan(amount: number, from: string | null, to: string, copies = 1): number {
  const toList = copiesListPrice(to, copies);
  const fromList = from && getPlan(from) ? copiesListPrice(from, copies) : null;
  if (!(amount > 0) || fromList === null) return toList;
  return Math.max(0, amount + toList - fromList);
}

/** Цена сделки против прайса без проверки лимита; null — сумма не цена продажи или пуста. */
export function dealPrice(plan: string | null, source: Source, price: number, copies = 1): DealPrice | null {
  const list = price > 0 ? dealListPrice(plan, source, copies) : null;
  return list ? { plan, ...list, price, percent: DiscountPolicy.percent(list.listPrice, price) } : null;
}

/** То же с лимитом скидки сотрудника (null — без лимита): цена ниже прайса сверх лимита — DiscountError. */
export function checkDealPrice(plan: string | null, source: Source, price: number, maxPercent: number | null, copies = 1): DealPrice | null {
  const p = dealPrice(plan, source, price, copies);
  if (p) DiscountPolicy.check({ listPrice: p.listPrice, price, maxPercent, planless: p.planless });
  return p;
}
