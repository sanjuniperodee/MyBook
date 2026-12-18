import "server-only";
import { and, desc, eq, gte, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { executor } from "@/shared/infrastructure/database";
import { crmDeals, crmNotes, crmPayments, crmReceipts, crmStages, crmTasks, orderPayments, orders, paymentInvoices, users } from "@/shared/infrastructure/db/schema";
import { getFile } from "@/shared/infrastructure/storage";
import type { MyBooksRecords } from "../application/ports";
import { saudaPayForm, toTiyn, MYBOOKS_ORDER_STATUSES, type MyBooksOrderStatus, type SaudaMapping } from "../domain/mapping";
import type { ContactSnapshot, DealSnapshot, NoteSnapshot, OrderSnapshot, PaymentSnapshot, TaskSnapshot } from "../domain/records";
import { EXTERNAL_PAY_PREFIX } from "../domain/orderpay";
import { paymentKey, type Totals } from "../domain/reconcile";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Почта-заглушка входа по телефону (identity, Login.ts): в Sauda не отправляется. */
const PHONE_EMAIL = /@phone\.invalid$/i;

/** Записи MyBooks для моста — чтение таблиц через общую схему (запись в них — только сервисами модулей). */
export class DrizzleMyBooksRecords implements MyBooksRecords {
  async contact(id: string): Promise<ContactSnapshot | null> {
    if (!UUID.test(id)) return null;
    const [u] = await executor().select().from(users).where(and(eq(users.id, id), eq(users.role, "user"))).limit(1);
    if (!u) return null;
    return {
      id: u.id,
      name: u.name,
      phone: u.phone,
      extraPhones: u.extraPhones,
      email: u.email && !PHONE_EMAIL.test(u.email) ? u.email : null,
      locale: u.locale,
      managerId: u.managerId,
      deleted: !!u.deletedAt,
      updatedAt: u.updatedAt,
    };
  }

  async deal(id: string): Promise<DealSnapshot | null> {
    if (!UUID.test(id)) return null;
    const [d] = await executor().select().from(crmDeals).where(eq(crmDeals.id, id)).limit(1);
    if (!d) return null;
    return {
      id: d.id,
      number: d.number,
      title: d.title,
      stageId: d.stageId,
      amount: d.amount,
      clientId: d.clientId,
      contactName: d.contactName,
      contactPhone: d.contactPhone,
      assigneeId: d.assigneeId,
      customFields: (d.customFields ?? {}) as Record<string, unknown>,
      agreedPlan: d.agreedPlan,
      agreedCopies: d.agreedCopies,
      agreedGifts: d.agreedGifts,
      batchSize: d.batchSize,
      lostReason: d.lostReason,
      updatedAt: d.updatedAt,
    };
  }

  async openDeals(phone: string | null, clientId: string | null): Promise<string[]> {
    const tail = (phone ?? "").replace(/\D/g, "").slice(-10);
    const byPhone = tail.length === 10 ? sql`right(regexp_replace(coalesce(${crmDeals.contactPhone}, ''), '\D', '', 'g'), 10) = ${tail}` : undefined;
    const byClient = clientId && UUID.test(clientId) ? eq(crmDeals.clientId, clientId) : undefined;
    const who = byPhone && byClient ? sql`(${byPhone} or ${byClient})` : (byPhone ?? byClient);
    if (!who) return [];
    const rows = await executor()
      .select({ id: crmDeals.id })
      .from(crmDeals)
      .innerJoin(crmStages, eq(crmStages.id, crmDeals.stageId))
      .where(and(eq(crmStages.kind, "open"), who))
      .orderBy(desc(crmDeals.updatedAt))
      .limit(10);
    return rows.map((r) => r.id);
  }

  async note(id: string): Promise<NoteSnapshot | null> {
    if (!UUID.test(id)) return null;
    const [n] = await executor().select().from(crmNotes).where(eq(crmNotes.id, id)).limit(1);
    return n ? { id: n.id, dealId: n.dealId, clientId: n.clientId, text: n.text } : null;
  }

  async task(id: string): Promise<TaskSnapshot | null> {
    if (!UUID.test(id)) return null;
    const [t] = await executor().select().from(crmTasks).where(eq(crmTasks.id, id)).limit(1);
    if (!t) return null;
    return {
      id: t.id,
      title: t.title,
      description: t.description,
      dealId: t.dealId,
      clientId: t.clientId,
      orderId: t.orderId,
      dueAt: t.dueAt,
      assigneeId: t.assigneeId,
      doneAt: t.doneAt,
      result: t.result,
      archived: !!t.archivedAt,
      updatedAt: t.updatedAt,
    };
  }

  async account(userId: string): Promise<{ phone: string | null; name: string } | null> {
    if (!UUID.test(userId)) return null;
    const [u] = await executor().select({ phone: users.phone, name: users.name }).from(users).where(and(eq(users.id, userId), isNull(users.deletedAt))).limit(1);
    return u ?? null;
  }

  async payment(id: string): Promise<PaymentSnapshot | null> {
    if (!UUID.test(id)) return null;
    const [p] = await executor().select().from(crmPayments).where(eq(crmPayments.id, id)).limit(1);
    if (p) {
      const [r] = await executor().select({ id: crmReceipts.id }).from(crmReceipts).where(eq(crmReceipts.paymentId, p.id)).limit(1);
      return { id: p.id, table: "deal", dealId: p.dealId, orderId: null, clientId: p.clientId, amount: p.amount, kind: p.kind, method: p.method, payForm: p.payForm, paidAt: p.paidAt, note: p.note, receiptId: r?.id ?? null, voided: false, externalRef: p.externalRef };
    }
    const [o] = await executor().select().from(orderPayments).where(eq(orderPayments.id, id)).limit(1);
    if (!o) return null;
    return {
      id: o.id,
      table: "order",
      dealId: null,
      orderId: o.orderId,
      clientId: null,
      amount: o.amount,
      kind: o.kind,
      method: o.method,
      payForm: o.payForm,
      paidAt: o.paidAt,
      note: o.note,
      receiptId: o.receiptStorageKey ? o.id : null,
      voided: !!o.voidedAt,
      externalRef: o.externalRef,
    };
  }

  async receipt(p: PaymentSnapshot): Promise<{ fileName: string; mime: string; data: Uint8Array } | null> {
    if (!p.receiptId) return null;
    if (p.table === "deal") {
      const [r] = await executor().select().from(crmReceipts).where(eq(crmReceipts.id, p.receiptId)).limit(1);
      return r ? { fileName: r.fileName, mime: r.mime, data: new Uint8Array(await getFile(r.storageKey)) } : null;
    }
    const [o] = await executor().select().from(orderPayments).where(eq(orderPayments.id, p.receiptId)).limit(1);
    if (!o?.receiptStorageKey) return null;
    return { fileName: o.receiptFileName ?? "receipt", mime: o.receiptMime ?? "application/octet-stream", data: new Uint8Array(await getFile(o.receiptStorageKey)) };
  }

  async order(id: string): Promise<OrderSnapshot | null> {
    if (!UUID.test(id)) return null;
    const [o] = await executor().select().from(orders).where(eq(orders.id, id)).limit(1);
    if (!o) return null;
    // Сделка заказа — первая по времени создания (у пакета книг их несколько), как в подписчиках CRM.
    const [deal] = await executor().select({ id: crmDeals.id }).from(crmDeals).where(eq(crmDeals.orderId, o.id)).orderBy(crmDeals.createdAt).limit(1);
    return {
      id: o.id,
      number: o.number,
      userId: o.userId,
      dealId: deal?.id ?? null,
      plan: o.plan,
      planName: o.plan,
      quantity: o.quantity,
      itemsAmount: o.itemsAmount,
      discountAmount: o.discountAmount,
      deliveryAmount: o.deliveryAmount,
      addons: o.addons,
      addonsAmount: o.addonsAmount,
      prepaidAmount: o.prepaidAmount,
      amount: o.amount,
      status: (MYBOOKS_ORDER_STATUSES as readonly string[]).includes(o.status) ? (o.status as MyBooksOrderStatus) : "pending_payment",
      trackingNumber: o.trackingNumber,
      contactName: o.contactName,
      contactPhone: o.contactPhone,
      deliveryMethod: o.deliveryMethod,
      city: o.city,
      address: o.address,
      desiredDate: o.desiredDate,
      assigneeId: o.assigneeId,
      updatedAt: o.updatedAt,
    };
  }

  async paymentByRef(externalRef: string): Promise<{ id: string } | null> {
    const [r] = await executor().select({ id: orderPayments.id }).from(orderPayments).where(eq(orderPayments.externalRef, externalRef)).limit(1);
    if (r) return r;
    // Счёт из чата, оплаченный счётом Sauda: платёж сделки MyBooks с той же операцией.
    const [d] = await executor().select({ id: crmPayments.id }).from(crmPayments).where(eq(crmPayments.externalRef, externalRef)).limit(1);
    return d ?? null;
  }

  async newestTask(dealId: string, title: string): Promise<{ id: string } | null> {
    const [r] = await executor().select({ id: crmTasks.id }).from(crmTasks).where(and(eq(crmTasks.dealId, dealId), eq(crmTasks.title, title))).orderBy(desc(crmTasks.createdAt)).limit(1);
    return r ?? null;
  }

  async totals(from: Date, to: Date, m: SaudaMapping): Promise<Totals> {
    const ex = executor();
    const payments: Record<string, number> = {};
    const add = (paidAt: Date, form: string, amount: number) => {
      const k = paymentKey(paidAt, form);
      payments[k] = (payments[k] ?? 0) + toTiyn(amount);
    };
    // Поступления (без возвратов: в Sauda возврат — отдельная запись к платежу, а не минус в день возврата).
    const dealRows = await ex
      .select({ paidAt: crmPayments.paidAt, amount: crmPayments.amount, method: crmPayments.method, payForm: crmPayments.payForm })
      .from(crmPayments)
      .where(and(gte(crmPayments.paidAt, from), lt(crmPayments.paidAt, to), ne(crmPayments.kind, "refund")));
    for (const p of dealRows) add(p.paidAt, saudaPayForm(m, p.payForm, p.method), p.amount);
    const orderRows = await ex
      .select({ paidAt: orderPayments.paidAt, amount: orderPayments.amount, method: orderPayments.method, payForm: orderPayments.payForm })
      .from(orderPayments)
      .where(and(gte(orderPayments.paidAt, from), lt(orderPayments.paidAt, to), eq(orderPayments.kind, "payment"), isNull(orderPayments.voidedAt)));
    for (const p of orderRows) add(p.paidAt, saudaPayForm(m, p.payForm, p.method), p.amount);

    // Сделки — по этапам, которые сопоставлены с этапами Sauda (воронка MyBooks в Sauda).
    const deals: Record<string, number> = {};
    const mapped = Object.keys(m.stages);
    if (mapped.length) {
      const rows = await ex.select({ stageId: crmDeals.stageId, n: sql<number>`count(*)::int` }).from(crmDeals).innerJoin(crmStages, eq(crmStages.id, crmDeals.stageId)).where(inArray(crmDeals.stageId, mapped)).groupBy(crmDeals.stageId);
      for (const r of rows) {
        const to = m.stages[r.stageId];
        if (to) deals[to] = (deals[to] ?? 0) + r.n;
      }
    }

    // Заказы, оформленные в окне, — по статусам: число и полная стоимость (как итог заказа в Sauda).
    const orderStats = await ex
      .select({ status: orders.status, n: sql<number>`count(*)::int`, total: sql<number>`coalesce(sum(${orders.amount} + ${orders.prepaidAmount}), 0)::bigint` })
      .from(orders)
      .where(and(gte(orders.createdAt, from), lt(orders.createdAt, to)))
      .groupBy(orders.status);
    const ordersOut: Totals["orders"] = {};
    for (const r of orderStats) {
      const code = m.orderStatuses[r.status as MyBooksOrderStatus];
      if (!code) continue;
      const cur = ordersOut[code] ?? { count: 0, total: 0 };
      ordersOut[code] = { count: cur.count + r.n, total: cur.total + toTiyn(Number(r.total)) };
    }

    // Сертификаты и пакеты, оплаченные счётом Sauda: в Sauda это заказ продажи и платёж по нему, в MyBooks — только
    // попытка оплаты ext:… (денег по заказу или сделке нет). Считаем их так же, как их видит Sauda.
    const sales = await ex
      .select({ kind: paymentInvoices.targetKind, targetId: paymentInvoices.targetId, status: paymentInvoices.status, amount: paymentInvoices.amount, paidAt: paymentInvoices.paidAt, createdAt: paymentInvoices.createdAt })
      .from(paymentInvoices)
      .where(and(inArray(paymentInvoices.targetKind, ["gift", "ai_pack", "media_pack"]), sql`${paymentInvoices.externalId} like ${`${EXTERNAL_PAY_PREFIX}%`}`))
      .orderBy(paymentInvoices.createdAt);
    const saleOrders = new Map<string, { createdAt: Date; amount: number; paid: boolean }>();
    for (const r of sales) {
      if (r.status === "paid" && r.paidAt && r.paidAt >= from && r.paidAt < to) add(r.paidAt, saudaPayForm(m, null, "kaspi"), r.amount);
      const key = `${r.kind}:${r.targetId}`;
      const cur = saleOrders.get(key) ?? { createdAt: r.createdAt, amount: r.amount, paid: false };
      saleOrders.set(key, { ...cur, paid: cur.paid || r.status === "paid" });
    }
    for (const sale of saleOrders.values()) {
      if (sale.createdAt < from || sale.createdAt >= to) continue;
      const code = m.orderStatuses[sale.paid ? "paid" : "pending_payment"];
      if (!code) continue;
      const cur = ordersOut[code] ?? { count: 0, total: 0 };
      ordersOut[code] = { count: cur.count + 1, total: cur.total + toTiyn(sale.amount) };
    }
    return { payments, deals, orders: ordersOut };
  }
}
