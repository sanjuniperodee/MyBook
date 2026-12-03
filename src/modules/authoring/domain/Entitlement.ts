import type { BookKind } from "@/lib/content/kinds";
import { getPlan } from "@/config/site";

/**
 * Право на книгу (тарифы v2, docs/features/tariffs-v2.md §2): оплаченная возможность начать одну книгу на тарифе.
 * Выдают оплата счёта сделки (invoice), другая оплата по сделке — вручную, Kaspi (payment), менеджер (manager), активация сертификата (gift), перенос до тарифов v2 (legacy).
 */
export type EntitlementSource = "invoice" | "payment" | "manager" | "gift" | "legacy";

export interface Entitlement {
  id: string;
  userId: string;
  plan: string;
  source: EntitlementSource;
  dealId: string | null;
  invoiceId: string | null;
  bookId: string | null;
  usedAt: Date | null;
  issuedBy: string | null;
  note: string;
  revokedAt: Date | null;
  createdAt: Date;
}

/** Свободно: не отозвано и книга по нему ещё не начата. */
export const isFree = (e: Pick<Entitlement, "bookId" | "revokedAt">): boolean => !e.bookId && !e.revokedAt;

/** Какие книги можно начать по праву (виды тарифа права; неизвестный тариф — никакие). */
export function entitlementKinds(e: Pick<Entitlement, "plan">): readonly BookKind[] {
  return getPlan(e.plan)?.features.kinds ?? [];
}
