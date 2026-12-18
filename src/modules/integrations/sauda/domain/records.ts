/**
 * Записи MyBooks в том виде, в каком их отправляет мост, и тела запросов публичного API Sauda. Чистые функции: мост
 * отправляет состояние записи (а не разницу), поэтому повтор и склейка правок безопасны.
 */
import { normalizePhone } from "@/shared/domain/phone";
import { MemberMap, saudaPayForm, saudaStage, toTiyn, type MyBooksOrderStatus, type SaudaMapping, type SaudaPayForm } from "./mapping";

export interface ContactSnapshot {
  id: string;
  name: string;
  phone: string | null;
  extraPhones: string[];
  /** Настоящая почта (заглушка входа по телефону сюда не попадает). */
  email: string | null;
  locale: string;
  managerId: string | null;
  deleted: boolean;
  updatedAt: Date;
}

export interface DealSnapshot {
  id: string;
  number: number;
  title: string;
  stageId: string;
  amount: number;
  clientId: string | null;
  contactName: string;
  contactPhone: string | null;
  assigneeId: string | null;
  customFields: Record<string, unknown>;
  agreedPlan: string | null;
  agreedCopies: number;
  agreedGifts: string[];
  batchSize: number | null;
  lostReason: string | null;
  updatedAt: Date;
}

export interface NoteSnapshot {
  id: string;
  dealId: string | null;
  clientId: string | null;
  text: string;
}

export interface TaskSnapshot {
  id: string;
  title: string;
  description: string | null;
  dealId: string | null;
  clientId: string | null;
  orderId: string | null;
  dueAt: Date | null;
  assigneeId: string | null;
  doneAt: Date | null;
  result: string | null;
  archived: boolean;
  updatedAt: Date;
}

export interface PaymentSnapshot {
  id: string;
  /** Платёж сделки (crm_payments) или заказа (order_payments). */
  table: "deal" | "order";
  dealId: string | null;
  orderId: string | null;
  clientId: string | null;
  amount: number;
  kind: "payment" | "prepayment" | "refund";
  method: string;
  payForm: string | null;
  paidAt: Date;
  note: string;
  receiptId: string | null;
  voided: boolean;
  /** Операция платёжной системы (у оплаты заказа счётом Sauda — ext:<счёт Sauda>). */
  externalRef: string | null;
}

export interface OrderSnapshot {
  id: string;
  number: number;
  userId: string;
  dealId: string | null;
  plan: string;
  planName: string;
  quantity: number;
  itemsAmount: number;
  discountAmount: number;
  deliveryAmount: number;
  addons: string[];
  addonsAmount: number;
  prepaidAmount: number;
  amount: number;
  status: MyBooksOrderStatus;
  trackingNumber: string | null;
  contactName: string;
  contactPhone: string;
  deliveryMethod: string | null;
  city: string | null;
  address: string | null;
  desiredDate: string | null;
  assigneeId: string | null;
  updatedAt: Date;
}

/** Номер для Sauda — E.164 с «+»; короче 10 цифр — не номер. */
export function e164(raw: string | null | undefined): string | null {
  const d = normalizePhone(raw);
  return d.length >= 10 ? `+${d}` : null;
}

const SAUDA_LANGS = new Set(["ru", "kk"]);

export function contactBody(c: ContactSnapshot, members: MemberMap) {
  const numbers = [...new Set([c.phone, ...c.extraPhones].map(e164).filter((p): p is string => !!p))];
  return {
    name: c.name.trim() || numbers[0] || "Клиент",
    phones: numbers.map((phone, i) => ({ phone, kind: "mobile" as const, isPrimary: i === 0 })),
    emails: c.email ? [c.email] : [],
    language: SAUDA_LANGS.has(c.locale) ? (c.locale as "ru" | "kk") : null,
    ownerMemberId: members.member(c.managerId),
  };
}

/** Свои поля договорённости сделки: тариф, цена за книгу (тиыны), тираж, книг в пакете, подарки + перечисленные в dealCustom. */
export function dealCustom(d: DealSnapshot, m: SaudaMapping): Record<string, unknown> {
  const f = m.dealFields;
  const out: Record<string, unknown> = {};
  if (d.agreedPlan) out[f.plan] = d.agreedPlan;
  if (d.amount > 0) out[f.pricePerBook] = toTiyn(d.amount);
  out[f.copies] = d.agreedCopies;
  out[f.books] = d.batchSize ?? 1;
  out[f.gifts] = d.agreedGifts;
  for (const [mine, theirs] of Object.entries(m.dealCustom)) if (d.customFields[mine] !== undefined && d.customFields[mine] !== null && d.customFields[mine] !== "") out[theirs] = d.customFields[mine];
  return out;
}

export function dealCreateBody(d: DealSnapshot, m: SaudaMapping, members: MemberMap, contactId: string) {
  const stageId = saudaStage(m, d.stageId);
  return {
    title: d.title || `Сделка Д${d.number}`,
    contactId,
    // Этап сам задаёт воронку (у MyBooks их несколько). Воронка из настроек — только для сделки без сопоставленного этапа:
    // этап другой воронки вместе с ней Sauda отвергает (404 deal.stage_not_found).
    ...(stageId ? { stageId } : m.pipelineId ? { pipelineId: m.pipelineId } : {}),
    amount: toTiyn(d.amount),
    ownerMemberId: members.member(d.assigneeId),
    custom: dealCustom(d, m),
  };
}

/** Правка сделки (PATCH): только поля, которые в Sauda отличаются. Пусто — PATCH не нужен (защита от эха). */
export function dealPatch(d: DealSnapshot, m: SaudaMapping, current: { title: string; amount: number; custom: Record<string, unknown> }) {
  const patch: { title?: string; amount?: number; custom?: Record<string, unknown> } = {};
  const title = d.title || current.title;
  if (title !== current.title) patch.title = title;
  if (toTiyn(d.amount) !== current.amount) patch.amount = toTiyn(d.amount);
  const custom = dealCustom(d, m);
  const changed = Object.fromEntries(Object.entries(custom).filter(([k, v]) => JSON.stringify(current.custom[k] ?? null) !== JSON.stringify(v ?? null)));
  if (Object.keys(changed).length) patch.custom = changed;
  return patch;
}

/** Срок в прошлом Sauda не принимает (400 task.due_in_past) — выполненная задача уходит без срока, открытая просроченная — со сроком через минуту (сразу станет просроченной и видна в «Сегодня»). */
export const PAST_DUE_SHIFT_MS = 60_000;

export function taskDue(t: Pick<TaskSnapshot, "dueAt" | "doneAt">, now: Date): string | null {
  if (!t.dueAt) return null;
  if (t.dueAt.getTime() >= now.getTime()) return t.dueAt.toISOString();
  return t.doneAt ? null : new Date(now.getTime() + PAST_DUE_SHIFT_MS).toISOString();
}

export function taskBody(t: TaskSnapshot, ids: { dealId: string | null; contactId: string | null; orderId: string | null }, members: MemberMap, now: Date) {
  const assignee = members.member(t.assigneeId);
  const dueAt = taskDue(t, now);
  return {
    title: t.title.slice(0, 500) || "Задача",
    description: t.description,
    dealId: ids.dealId,
    contactId: ids.contactId,
    orderId: ids.orderId,
    ...(assignee ? { assigneeMemberId: assignee } : {}),
    ...(dueAt ? { dueAt } : {}),
  };
}

/** Тело ручного платежа Sauda (createManualPayment): деньги — тиыны, возврат так не пишется (refund-records). */
export function paymentBody(p: PaymentSnapshot, m: SaudaMapping, target: { type: "deal" | "order"; id: string } | null, receiptFileId: string | null) {
  const form: SaudaPayForm = saudaPayForm(m, p.payForm, p.method);
  return {
    ...(target ? { target } : {}),
    amount: toTiyn(p.amount),
    payForm: form,
    paidAt: p.paidAt.toISOString(),
    ...(receiptFileId ? { receiptFileId } : {}),
    // Платёж Kaspi из кассы MyBooks подтверждён банком, ручной — по чеку (сверка другим сотрудником в Sauda).
    ...(p.method === "kaspi" ? { bankConfirmed: true } : {}),
    comment: [`MyBooks ${p.table === "order" ? "платёж заказа" : "платёж сделки"}`, p.note].filter(Boolean).join(": ").slice(0, 500),
  };
}

/**
 * Позиции заказа Sauda: тариф (товар организации, если сопоставлен) × количество со скидкой, допуслуги, доставка.
 * Итог Sauda = полная стоимость заказа (предоплата по сделке — платёж сделки, не скидка): amount + prepaidAmount.
 */
export function orderItems(o: OrderSnapshot, m: SaudaMapping) {
  const qty = Math.max(1, o.quantity);
  const items: { productId: string | null; name: string; price: number; quantity: number; discount: number }[] = [
    { productId: m.products[o.plan] ?? null, name: `Книга, тариф «${o.planName}»`, price: toTiyn(Math.round(o.itemsAmount / qty)), quantity: qty, discount: toTiyn(o.discountAmount) },
  ];
  // Остаток от деления цены на количество — в первую позицию не влез: отдельной строкой, чтобы итог сошёлся до тиына.
  const rest = o.itemsAmount - Math.round(o.itemsAmount / qty) * qty;
  if (rest) items.push({ productId: null, name: "Округление цены", price: toTiyn(rest), quantity: 1, discount: 0 });
  if (o.addonsAmount > 0) items.push({ productId: null, name: o.addons.length ? `Доп. услуги: ${o.addons.join(", ")}` : "Доп. услуги", price: toTiyn(o.addonsAmount), quantity: 1, discount: 0 });
  if (o.deliveryAmount > 0) items.push({ productId: null, name: "Доставка", price: toTiyn(o.deliveryAmount), quantity: 1, discount: 0 });
  return items;
}

/** Полная стоимость заказа MyBooks в тиынах — так её считает Sauda по позициям. */
export const orderTotalTiyn = (o: OrderSnapshot) => toTiyn(o.amount + o.prepaidAmount);

/** Доставка и получатель — своими полями заказа (11в.4). */
export function orderCustom(o: OrderSnapshot, m: SaudaMapping): Record<string, unknown> {
  const f = m.orderFields;
  const out: Record<string, unknown> = {};
  if (o.contactName) out[f.recipient] = o.contactName;
  if (o.contactPhone) out[f.phone] = e164(o.contactPhone) ?? o.contactPhone;
  if (o.deliveryMethod) out[f.method] = o.deliveryMethod;
  if (o.city) out[f.city] = o.city;
  if (o.address) out[f.address] = o.address;
  if (o.desiredDate) out[f.desiredDate] = o.desiredDate;
  if (o.trackingNumber) out[f.track] = o.trackingNumber;
  return out;
}

/** Сравнение позиций заказа с тем, что уже в Sauda (защита от лишних правок и эха). */
export function sameItems(a: ReturnType<typeof orderItems>, b: { productId: string | null; name: string; price: number; quantity: number; discount: number }[]) {
  const key = (i: { productId: string | null; name: string; price: number; quantity: number; discount: number }) => `${i.productId ?? ""}|${i.name}|${i.price}|${i.quantity}|${i.discount}`;
  return a.length === b.length && a.map(key).join("\n") === b.map(key).join("\n");
}
