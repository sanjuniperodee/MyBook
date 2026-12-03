import { getPlan, getPlans, LEGACY_FEATURES, UNLIMITED_LIMITS, type PlanFeatures, type PlanId, type PlanLimits } from "@/config/site";
import type { BookKind } from "@/lib/content/kinds";

/**
 * Что тариф даёт книге (docs/features/tariffs-v2.md §3): лимиты и функции — единственное место, откуда их берут сервер,
 * веб, API v1 и приложение. Книга без тарифа (черновик до тарифов v2) и прежние тарифы (hardcover, digital) — без
 * ограничений, как было; неизвестный тариф — тоже (старые записи не ломаются).
 */
export interface BookEntitlements extends PlanFeatures {
  /** Тариф книги; null — книга без тарифа (заказать её можно только после того, как менеджер продаст тариф). */
  plan: PlanId | null;
  /** Прежний тариф или книга без тарифа: без ограничений. */
  legacy: boolean;
  limits: PlanLimits;
}

export function bookEntitlements(planId: string | null | undefined): BookEntitlements {
  const plan = planId ? getPlan(planId) : undefined;
  if (!plan) return { plan: null, legacy: true, limits: { ...UNLIMITED_LIMITS }, ...LEGACY_FEATURES };
  return { plan: plan.id, legacy: !!plan.legacy, limits: { ...plan.limits }, ...plan.features };
}

/** Можно ли начать книгу этого вида на тарифе: своя книга (blank) — только Премиум, по шаблону — все. */
export const kindAllowed = (e: Pick<BookEntitlements, "kinds">, kind: BookKind): boolean => e.kinds.includes(kind);

/** Сколько книга уже заняла: страницы с содержанием и фото. */
export interface BookUsage {
  pages: number;
  photos: number;
}

export type LimitKind = keyof PlanLimits;

/** Какие лимиты книга превысила (больше лимита). Ровно на лимите — ещё не превышено: заказать можно. */
export function limitsExceeded(e: Pick<BookEntitlements, "limits">, usage: BookUsage): LimitKind[] {
  const out: LimitKind[] = [];
  if (e.limits.pages !== null && usage.pages > e.limits.pages) out.push("pages");
  if (usage.photos > e.limits.photos) out.push("photos");
  return out;
}

/** Можно ли добавить ещё одно фото: столько, сколько даёт тариф (и не больше общего предела сайта — его передаёт сервер). */
export const canAddPhoto = (e: Pick<BookEntitlements, "limits">, photos: number, siteMax = Number.POSITIVE_INFINITY): boolean => photos < Math.min(e.limits.photos, siteMax);

/** Новый тариф книги закрепляет тариф заказа (выбора нет); прежний (hardcover, digital) или нет тарифа — null. */
export function bookPlanLock(plan: string | null | undefined): PlanId | null {
  const p = plan ? getPlan(plan) : undefined;
  return p && !p.legacy ? p.id : null;
}

/**
 * Книга на прежнем тарифе (hardcover, digital — куплена до тарифов v2): заказ — только по прежним тарифам, даже снятым с
 * продажи, по их цене или договорённости. Иначе после запуска клиент, оплативший по старым условиям, увидел бы новые тарифы.
 */
export function legacyBookPlans(plan: string | null | undefined): PlanId[] | null {
  return plan && getPlan(plan)?.legacy ? getPlans().filter((p) => p.legacy).map((p) => p.id) : null;
}
