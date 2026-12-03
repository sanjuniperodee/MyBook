/**
 * Расчёт для калькулятора цены на странице. Формула повторяет серверную (modules/ordering/domain/Pricing): первая книга —
 * цена тарифа (у Премиума — две, вторая в подарок), каждая следующая — цена дополнительного экземпляра, допы — один раз на заказ, у электронной книги один экземпляр.
 * Тарифы и допы приходят с сервера (в них уже учтены цены из админки), поэтому здесь нет обращений к конфигу.
 */
export interface PricePlan {
  id: string;
  price: number;
  extraCopyPrice?: number;
  printed: boolean;
  /** Экземпляров в цене тарифа (Премиум — 2: второй в подарок); нет — 1. */
  includedCopies?: number;
  /** Название и «кому подходит» на языке страницы (тарифы v2: из общего словаря, а не из словаря калькулятора). */
  name?: string;
  note?: string;
}

export interface PriceAddon {
  id: string;
  price: number;
  hiddenFor: string[];
}

export const MAX_COPIES = 20;

export interface PriceResult {
  copies: number;
  book: number;
  extraCopies: number;
  addons: number;
  addonIds: string[];
  total: number;
}

export function calcPrice(plan: PricePlan, copies: number, addons: readonly PriceAddon[], chosen: readonly string[]): PriceResult {
  const included = plan.printed ? Math.max(1, plan.includedCopies ?? 1) : 1;
  const qty = plan.printed ? Math.min(Math.max(included, Math.floor(copies) || 1), MAX_COPIES) : 1;
  const extraCopies = Math.max(0, qty - included) * (plan.extraCopyPrice ?? plan.price);
  const applied = addons.filter((a) => !a.hiddenFor.includes(plan.id) && chosen.includes(a.id));
  const addonsAmount = applied.reduce((s, a) => s + a.price, 0);
  return { copies: qty, book: plan.price, extraCopies, addons: addonsAmount, addonIds: applied.map((a) => a.id), total: plan.price + extraCopies + addonsAmount };
}
