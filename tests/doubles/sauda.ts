/**
 * Двойники моста Sauda для тестов: публичное API Sauda в памяти (без сети), пары, журнал вебхуков, записи MyBooks и
 * запись в MyBooks. Все данные — вымышленные.
 */
import { SaudaApiError, type Page, type Query, type SaudaApi, type SaudaAttempt, type SaudaContact, type SaudaDeal, type SaudaInvoice, type SaudaOrder, type SaudaOrderStatus, type SaudaPayment, type SaudaRecords, type SaudaTask } from "@/modules/integrations/sauda/application/api";
import type { BridgeSettings, InboundLog, Link, LinkStore, MyBooksRecords, MyBooksWriter, OutboundItem, OutboundQueue, SaudaEntity } from "@/modules/integrations/sauda/application/ports";
import type { ProvisionRecord, ProvisionStore } from "@/modules/integrations/sauda/application/provision";
import { MemberMap, parseMapping } from "@/modules/integrations/sauda/domain/mapping";
import type { ContactSnapshot, DealSnapshot, NoteSnapshot, OrderSnapshot, PaymentSnapshot, TaskSnapshot } from "@/modules/integrations/sauda/domain/records";
import type { Totals } from "@/modules/integrations/sauda/domain/reconcile";

let seq = 0;
export const uuid = () => {
  seq += 1;
  return `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`;
};

export const STAGE_MB_NEW = "10000000-0000-4000-8000-000000000001";
export const STAGE_MB_PAID = "10000000-0000-4000-8000-000000000002";
export const STAGE_S_NEW = "20000000-0000-4000-8000-000000000001";
export const STAGE_S_PAID = "20000000-0000-4000-8000-000000000002";
export const PIPELINE = "20000000-0000-4000-8000-0000000000aa";
/** Тег сделки Sauda «MyBooks: завести кабинет». */
export const TAG_PROVISION = "20000000-0000-4000-8000-0000000000bb";
export const STAFF_MB = "30000000-0000-4000-8000-000000000001";
export const MEMBER_S = "40000000-0000-4000-8000-000000000001";
export const BRIDGE_KEY_ID = "50000000-0000-4000-8000-000000000001";

export function settings(over: Partial<BridgeSettings> = {}): BridgeSettings {
  return {
    enabled: true,
    orderPay: true,
    baseUrl: "https://sauda.test",
    apiKeyId: BRIDGE_KEY_ID,
    webhookSecret: "whsec-test",
    provisionSecret: "prov-test",
    source: "mybooks",
    members: MemberMap.parse(JSON.stringify({ [STAFF_MB]: MEMBER_S })),
    mapping: parseMapping(
      JSON.stringify({
        pipelineId: PIPELINE,
        stages: { [STAGE_MB_NEW]: STAGE_S_NEW, [STAGE_MB_PAID]: STAGE_S_PAID },
        payForms: { "Kaspi Gold": "kaspi_gold", Наличные: "cash" },
        provisionTagId: TAG_PROVISION,
      }),
    ),
    ...over,
  };
}

const iso = (d = new Date()) => d.toISOString();

/** Публичное API Sauda в памяти: версии, внешние id, 409 при устаревшей версии, журнал вызовов. */
export class FakeSauda implements SaudaApi {
  contacts = new Map<string, SaudaContact>();
  deals = new Map<string, SaudaDeal>();
  tasks = new Map<string, SaudaTask>();
  orders = new Map<string, SaudaOrder>();
  /** Товары, выключенные в каталоге: заказ с ними Sauda не принимает (404 product.not_found). */
  inactiveProducts = new Set<string>();
  private checkProducts(items: { productId?: string | null }[] | undefined) {
    if (items?.some((i) => i.productId && this.inactiveProducts.has(i.productId))) throw new SaudaApiError(404, "product.not_found", "Товар не найден.");
  }
  payments = new Map<string, SaudaPayment>();
  invoices = new Map<string, SaudaInvoice>();
  refs = new Map<string, string>(); // `${records}|${source}|${externalId}` → id
  calls: string[] = [];
  /** Этап → воронка: этап другой воронки вместе с pipelineId Sauda не принимает (404 deal.stage_not_found). */
  stagePipelines = new Map<string, string>();
  /** Сделки с активным заказом: сумму считает заказ (422 deal.amount_locked_by_order). */
  amountLocked = new Set<string>();
  /** Ключи идемпотентности, с которыми пришли запросы (заголовок HTTP — только ASCII). */
  idems: string[] = [];
  private header(idem: string | undefined) {
    if (idem === undefined) return;
    if (/[^\x20-\x7e]/.test(idem)) throw new TypeError("Cannot convert argument to a ByteString because the character is greater than 255.");
    this.idems.push(idem);
  }
  /** Сколько следующих правок сделки ответят 409 (кто-то успел изменить сделку). */
  dealConflicts = 0;
  statuses: SaudaOrderStatus[] = ["awaiting_payment", "paid", "in_production", "shipped", "delivered", "cancelled"].map((code) => ({ id: uuid(), code, name: code, kind: code, archivedAt: null }));
  clock = () => new Date();

  private bump<T extends { version: number; updatedAt?: string }>(x: T): T {
    x.version += 1;
    if ("updatedAt" in x) x.updatedAt = iso(this.clock());
    return x;
  }

  async findByExternal(records: SaudaRecords, source: string, externalId: string) {
    this.calls.push(`findByExternal ${records}`);
    return this.refs.get(`${records}|${source}|${externalId}`) ?? null;
  }
  async linkExternal(records: SaudaRecords, id: string, source: string, externalId: string) {
    this.calls.push(`linkExternal ${records}`);
    const key = `${records}|${source}|${externalId}`;
    for (const [k, v] of this.refs) if (v === id && k.startsWith(`${records}|${source}|`) && k !== key) throw new SaudaApiError(409, "external_ref.conflict", "занято");
    this.refs.set(key, id);
  }

  async getContact(id: string) {
    return this.contacts.get(id) ?? null;
  }
  async searchContacts(q: string) {
    return [...this.contacts.values()].filter((c) => c.phones.some((p) => p.value === q));
  }
  async createContact(body: object) {
    this.calls.push("createContact");
    const b = body as { name: string; phones?: { phone: string; isPrimary?: boolean }[]; emails?: string[]; language?: string | null };
    // Как Sauda: запись шлёт номер полем phone, ответ отдаёт его в value; номер уникален в организации.
    const phones = (b.phones ?? []).map((p) => ({ value: p.phone, isPrimary: p.isPrimary, masked: false }));
    if (phones.some((p) => [...this.contacts.values()].some((c) => c.phones.some((x) => x.value === p.value)))) {
      throw new SaudaApiError(422, "contact.phone_taken", "Контакт с этим номером телефона уже существует.");
    }
    const c: SaudaContact = { id: uuid(), version: 1, name: b.name, phones, emails: b.emails ?? [], ownerMemberId: null, language: b.language ?? null, updatedAt: iso(this.clock()) };
    this.contacts.set(c.id, c);
    return c;
  }
  async updateContact(id: string, version: number, body: object) {
    this.calls.push("updateContact");
    const c = this.contacts.get(id)!;
    if (c.version !== version) throw new SaudaApiError(409, "common.version_conflict", "версия");
    const b = body as { phones?: { phone: string; isPrimary?: boolean }[] };
    Object.assign(c, body, b.phones ? { phones: b.phones.map((p) => ({ value: p.phone, isPrimary: p.isPrimary, masked: false })) } : {});
    return this.bump(c);
  }
  async addContactNote() {
    this.calls.push("addContactNote");
    return { id: uuid() };
  }

  async getDeal(id: string) {
    const d = this.deals.get(id);
    return d ? { ...d } : null;
  }
  async listDeals(query: Query): Promise<Page<SaudaDeal>> {
    const items = [...this.deals.values()].filter(
      (d) =>
        (!query.stageId || d.stageId === query.stageId) &&
        (!query.pipelineId || d.pipelineId === query.pipelineId) &&
        (!query.contactId || (d.contacts ?? []).some((c) => (c.contactId ?? c.id) === query.contactId)) &&
        (query.status !== "open" || !d.closedAt),
    );
    return { items: items.slice(0, Number(query.limit ?? 100)), nextCursor: null, total: items.length };
  }
  async createDeal(body: object) {
    this.calls.push("createDeal");
    const pb = body as { pipelineId?: string; stageId?: string };
    const own = pb.stageId ? this.stagePipelines.get(pb.stageId) : undefined;
    if (pb.pipelineId && own && own !== pb.pipelineId) throw new SaudaApiError(404, "deal.stage_not_found", "Этап не найден — проверьте воронку сделки.");
    const b = body as { title: string; stageId?: string; amount: number; ownerMemberId?: string | null; contactId?: string; custom?: Record<string, unknown>; createdByKind?: string };
    const d: SaudaDeal = { id: uuid(), version: 1, title: b.title, pipelineId: PIPELINE, stageId: b.stageId ?? STAGE_S_NEW, amount: b.amount, ownerMemberId: b.ownerMemberId ?? null, custom: b.custom ?? {}, closedAt: null, wonAt: null, lostReasonId: null, contacts: b.contactId ? [{ contactId: b.contactId, isPrimary: true }] : [], createdByKind: b.createdByKind ?? "api_key", updatedAt: iso(this.clock()) };
    this.deals.set(d.id, d);
    return { ...d };
  }
  async updateDeal(id: string, version: number, body: object) {
    this.calls.push("updateDeal");
    const d = this.deals.get(id)!;
    if (this.dealConflicts > 0) {
      this.dealConflicts -= 1;
      this.bump(d); // кто-то другой изменил сделку
      throw new SaudaApiError(409, "common.version_conflict", "версия");
    }
    if (d.version !== version) throw new SaudaApiError(409, "common.version_conflict", "версия");
    if ((body as { amount?: number }).amount !== undefined && this.amountLocked.has(id)) throw new SaudaApiError(422, "deal.amount_locked_by_order", "Сумма сделки считается по заказу.");
    // Как Sauda: custom сливается с прежним ({ ...prev, ...body.custom }), остальные поля заменяются.
    const b = body as { custom?: Record<string, unknown> };
    Object.assign(d, body, b.custom ? { custom: { ...d.custom, ...b.custom } } : {});
    return { ...this.bump(d) };
  }
  async moveDeal(id: string, body: { stageId: string }) {
    this.calls.push("moveDeal");
    const d = this.deals.get(id)!;
    d.stageId = body.stageId;
    return { ...this.bump(d) };
  }
  async assignDeal(id: string, ownerMemberId: string | null) {
    this.calls.push("assignDeal");
    const d = this.deals.get(id)!;
    d.ownerMemberId = ownerMemberId;
    return { ...this.bump(d) };
  }
  dealNotes: { dealId: string; body: string }[] = [];
  async addDealNote(dealId: string, body: string) {
    this.calls.push("addDealNote");
    this.dealNotes.push({ dealId, body });
    return { id: uuid() };
  }
  /** Как Sauda: тег не меняет версию сделки. */
  async removeDealTag(dealId: string, tagId: string) {
    this.calls.push("removeDealTag");
    const d = this.deals.get(dealId)!;
    d.tagIds = (d.tagIds ?? []).filter((t) => t !== tagId);
  }

  async listTasks(query: Query): Promise<Page<SaudaTask>> {
    return { items: [...this.tasks.values()].filter((t) => !query.dealId || t.dealId === query.dealId), nextCursor: null };
  }
  async createTask(body: object) {
    this.calls.push("createTask");
    const b = body as { title: string; dealId?: string; dueAt?: string };
    if (b.dueAt && new Date(b.dueAt).getTime() < this.clock().getTime()) throw new SaudaApiError(400, "task.due_in_past", "Срок задачи нельзя поставить в прошлом.");
    const t: SaudaTask = { id: uuid(), version: 1, title: b.title, status: "open", dealId: b.dealId ?? null, contactId: null, orderId: null, assigneeMemberId: MEMBER_S, dueAt: b.dueAt ?? null, result: null, updatedAt: iso(this.clock()) };
    this.tasks.set(t.id, t);
    return t;
  }
  async updateTask(id: string) {
    return this.tasks.get(id)!;
  }
  async completeTask(id: string, result: string | null) {
    const t = this.tasks.get(id)!;
    t.status = "done";
    t.result = result;
    return this.bump(t);
  }

  async getOrder(id: string) {
    return this.orders.get(id) ?? null;
  }
  async listOrders(query: Query): Promise<Page<SaudaOrder>> {
    const items = [...this.orders.values()].filter((o) => !query.statusId || o.statusId === query.statusId);
    return { items, nextCursor: null, total: items.length };
  }
  async createOrder(body: object) {
    this.calls.push("createOrder");
    const b = body as { statusId: string; items: SaudaOrder["items"]; dealId?: string; contactId?: string; customFields?: Record<string, unknown> };
    this.checkProducts(b.items);
    const st = this.statuses.find((s) => s.id === b.statusId)!;
    const total = b.items.reduce((s, i) => s + i.price * i.quantity - (i.discount ?? 0), 0);
    const o: SaudaOrder = { id: uuid(), version: 1, number: this.orders.size + 1, contactId: b.contactId ?? null, dealId: b.dealId ?? null, statusId: st.id, statusKind: st.kind, total, paidTotal: 0, paymentState: null, trackingNumber: null, ownerMemberId: null, items: b.items, custom: b.customFields ?? {}, updatedAt: iso(this.clock()) };
    this.orders.set(o.id, o);
    return o;
  }
  async updateOrder(id: string, _v: number, body: object) {
    this.calls.push("updateOrder");
    this.checkProducts((body as { items?: { productId?: string | null }[] }).items);
    const o = this.orders.get(id)!;
    if ((body as { items?: unknown }).items !== undefined && o.paymentState && o.paymentState !== "none") throw new SaudaApiError(422, "order.paid_cannot_edit_items", "Заказ оплачен — менять его состав нельзя.");
    // Как Sauda: customFields запроса сливаются с прежними и отдаются полем custom.
    const { customFields, ...rest } = body as { customFields?: Record<string, unknown> };
    Object.assign(o, rest, customFields ? { custom: { ...o.custom, ...customFields } } : {});
    return this.bump(o);
  }
  async setOrderStatus(id: string, statusId: string) {
    const o = this.orders.get(id)!;
    o.statusId = statusId;
    return this.bump(o);
  }
  async setOrderTracking(id: string, trackingNumber: string | null, idem?: string) {
    this.header(idem);
    const o = this.orders.get(id)!;
    o.trackingNumber = trackingNumber;
    return this.bump(o);
  }
  async cancelOrder(id: string) {
    return this.setOrderStatus(id, this.statuses.find((s) => s.code === "cancelled")!.id);
  }
  async listOrderStatuses() {
    return this.statuses;
  }

  async listPayments(query: Query): Promise<Page<SaudaPayment>> {
    const items = [...this.payments.values()].filter((p) => (!query.paidFrom || p.paidAt >= String(query.paidFrom)) && (!query.paidTo || p.paidAt < String(query.paidTo)));
    return { items, nextCursor: null, total: items.length };
  }
  /** Отказ Sauda на ближайшее создание платежа (например, 409 file.not_ready). */
  failNextPayment: SaudaApiError | null = null;
  async createManualPayment(body: object, idem?: string) {
    this.calls.push("createManualPayment");
    this.header(idem);
    if (this.failNextPayment) {
      const e = this.failNextPayment;
      this.failNextPayment = null;
      throw e;
    }
    const b = body as { target: { type: "deal" | "order"; id: string }; amount: number; payForm: string; paidAt?: string };
    const p: SaudaPayment = { id: uuid(), version: 1, invoiceId: null, target: b.target, contactId: null, amount: b.amount, payForm: b.payForm, origin: "manual", provider: null, status: "received", refundedAmount: 0, paidAt: b.paidAt ?? iso(this.clock()) };
    this.payments.set(p.id, p);
    return p;
  }
  async voidPayment(id: string) {
    this.calls.push("voidPayment");
    const p = this.payments.get(id)!;
    p.status = "voided";
    return p;
  }
  async createRefundRecord() {
    this.calls.push("createRefundRecord");
    return { id: uuid() };
  }

  lastInvoiceBody: object | null = null;
  async createInvoice(body: object) {
    this.calls.push("createInvoice");
    this.lastInvoiceBody = body;
    const b = body as { target: { type: "deal" | "order"; id: string }; purpose: string; amount: number };
    const inv: SaudaInvoice = { id: uuid(), version: 1, number: "S-1", target: b.target, purpose: b.purpose, amount: b.amount, status: "open", payUrl: "https://app.sauda.test/pay/token-1", expiresAt: null, paidAt: null };
    this.invoices.set(inv.id, inv);
    return inv;
  }
  async getInvoice(id: string) {
    return this.invoices.get(id) ?? null;
  }
  /** Как в Sauda: попытку Kaspi выпускает сотрудник или публичная страница счёта, API-ключ — нет. */
  async createAttempt(_invoiceId: string, body: { method: string }): Promise<SaudaAttempt> {
    this.calls.push(`createAttempt ${body.method}`);
    throw new SaudaApiError(403, "permission.denied", "Недостаточно прав для этого действия.");
  }
  async cancelInvoice(id: string) {
    this.calls.push("cancelInvoice");
    const inv = this.invoices.get(id)!;
    inv.status = "cancelled";
    return inv;
  }
  async uploadFile(_meta?: object, _data?: Uint8Array, idem?: string) {
    this.calls.push("uploadFile");
    this.header(idem);
    return uuid();
  }
}

export class MemoryLinks implements LinkStore {
  rows: Link[] = [];
  async get(entity: SaudaEntity, mybooksId: string) {
    return this.rows.find((r) => r.entity === entity && r.mybooksId === mybooksId) ?? null;
  }
  async bySauda(entity: SaudaEntity, saudaId: string) {
    return this.rows.find((r) => r.entity === entity && r.saudaId === saudaId) ?? null;
  }
  async save(link: Omit<Link, "syncedAt">) {
    const clash = this.rows.find((r) => r.entity === link.entity && r.saudaId === link.saudaId && r.mybooksId !== link.mybooksId);
    if (clash) throw new Error("unique sauda_links_entity_sauda");
    this.rows = this.rows.filter((r) => !(r.entity === link.entity && r.mybooksId === link.mybooksId));
    this.rows.push({ ...link, syncedAt: new Date() });
  }
}

export class MemoryInbound implements InboundLog {
  seen = new Map<string, string>();
  async claim(eventId: string) {
    if (this.seen.has(eventId)) return false;
    this.seen.set(eventId, "processing");
    return true;
  }
  async finish(eventId: string, outcome: string) {
    this.seen.set(eventId, outcome);
  }
  async release(eventId: string) {
    this.seen.delete(eventId);
  }
}

export class MemoryQueue implements OutboundQueue {
  items: (OutboundItem & { availableAt: Date; lastError: string | null })[] = [];
  async enqueue(item: Omit<OutboundItem, "attempts">) {
    this.items = this.items.filter((i) => !(i.entity === item.entity && i.mybooksId === item.mybooksId));
    this.items.push({ ...item, attempts: 0, availableAt: new Date(0), lastError: null });
  }
  async claim(limit: number, _lease: number, now: Date) {
    return this.items.filter((i) => i.availableAt <= now).slice(0, limit);
  }
  async done(item: OutboundItem) {
    this.items = this.items.filter((i) => !(i.entity === item.entity && i.mybooksId === item.mybooksId && i.eventId === item.eventId));
  }
  async fail(item: OutboundItem, error: string, nextAt: Date) {
    const row = this.items.find((i) => i.entity === item.entity && i.mybooksId === item.mybooksId)!;
    row.attempts += 1;
    row.availableAt = nextAt;
    row.lastError = error;
  }
  async stats() {
    return { pending: this.items.length, failing: this.items.filter((i) => i.attempts > 0).length, oldestAt: null, lastError: null };
  }
}

export class MemoryProvisions implements ProvisionStore {
  rows = new Map<string, ProvisionRecord>();
  async get(id: string) {
    return this.rows.get(id) ?? null;
  }
  async save(r: ProvisionRecord) {
    this.rows.set(r.saudaDealId, { ...r });
  }
}

/** Записи MyBooks в памяти (снимки, как их отдаёт DrizzleMyBooksRecords). */
export class MemoryRecords implements MyBooksRecords {
  contacts = new Map<string, ContactSnapshot>();
  deals = new Map<string, DealSnapshot>();
  notes = new Map<string, NoteSnapshot>();
  tasks = new Map<string, TaskSnapshot>();
  payments = new Map<string, PaymentSnapshot>();
  orders = new Map<string, OrderSnapshot>();
  mine: Totals = { payments: {}, deals: {}, orders: {} };
  async contact(id: string) {
    return this.contacts.get(id) ?? null;
  }
  async deal(id: string) {
    return this.deals.get(id) ?? null;
  }
  /** Этапы с kind≠open (выигрыш, проигрыш) — сделка на них не «открытая». */
  closedStages = new Set<string>();
  async openDeals(phone: string | null, clientId: string | null) {
    const tail = (phone ?? "").replace(/\D/g, "").slice(-10);
    return [...this.deals.values()]
      .filter((d) => !this.closedStages.has(d.stageId) && ((tail.length === 10 && (d.contactPhone ?? "").replace(/\D/g, "").slice(-10) === tail) || (!!clientId && d.clientId === clientId)))
      .map((d) => d.id);
  }
  async note(id: string) {
    return this.notes.get(id) ?? null;
  }
  async task(id: string) {
    return this.tasks.get(id) ?? null;
  }
  async payment(id: string) {
    return this.payments.get(id) ?? null;
  }
  async order(id: string) {
    return this.orders.get(id) ?? null;
  }
  /** Чеки платежей по id платежа. */
  receipts = new Map<string, { fileName: string; mime: string; data: Uint8Array }>();
  async receipt(p: { id: string }) {
    return this.receipts.get(p.id) ?? null;
  }
  /** Аккаунты не-клиентов (сотрудники): contact() их не видит, номер — отсюда. */
  accounts = new Map<string, { phone: string | null; name: string }>();
  async account(userId: string) {
    const c = this.contacts.get(userId);
    return this.accounts.get(userId) ?? (c ? { phone: c.phone, name: c.name } : null);
  }
  async paymentByRef(ref: string) {
    const p = [...this.payments.values()].find((x) => x.externalRef === ref);
    return p ? { id: p.id } : null;
  }
  async newestTask(dealId: string, title: string) {
    const t = [...this.tasks.values()].reverse().find((x) => x.dealId === dealId && x.title === title);
    return t ? { id: t.id } : null;
  }
  async totals() {
    return this.mine;
  }
}

export function deal(over: Partial<DealSnapshot> = {}): DealSnapshot {
  return {
    id: uuid(),
    number: 101,
    title: "Книга для мамы",
    stageId: STAGE_MB_NEW,
    amount: 45_000,
    clientId: null,
    contactName: "Айгерим Тестова",
    contactPhone: "77010000001",
    assigneeId: STAFF_MB,
    customFields: {},
    agreedPlan: null,
    agreedCopies: 1,
    agreedGifts: [],
    batchSize: null,
    lostReason: null,
    updatedAt: new Date("2026-12-01T10:00:00Z"),
    ...over,
  };
}

/** Запись в MyBooks в памяти: правки ложатся в MemoryRecords, вызовы — в журнал. */
export class MemoryWriter implements MyBooksWriter {
  calls: string[] = [];
  clients: { id: string; name: string; phone: string | null; locale: string }[] = [];
  rights = new Map<string, number>(); // dealId → выдано прав
  paidExternal = new Set<string>();
  /** Попытки ext:<счёт>, выставленные со страницы MyBooks (как payment_invoices): остальные — «не наш счёт». */
  knownExternal = new Set<string>();
  constructor(private readonly records: MemoryRecords) {}
  async clientsByPhone(phone: string) {
    const digits = phone.replace(/\D/g, "");
    return this.clients.filter((c) => c.phone === digits);
  }
  /** Номер → клиенты, у которых он не основной. */
  otherPhones = new Map<string, string[]>();
  async clientsByOtherPhones(phone: string) {
    return (this.otherPhones.get(phone.replace(/\D/g, "")) ?? []).map((id) => ({ id }));
  }
  async createClient(input: { name: string; phone: string; locale: string }) {
    this.calls.push("createClient");
    const id = uuid();
    this.clients.push({ id, name: input.name, phone: input.phone.replace(/\D/g, ""), locale: input.locale });
    return { id };
  }
  async renameClient(id: string, name: string) {
    this.calls.push("renameClient");
    const c = this.records.contacts.get(id);
    if (c) c.name = name;
  }
  async createDeal(input: Parameters<MyBooksWriter["createDeal"]>[0]) {
    this.calls.push("createDeal");
    const d = deal({ title: input.title, stageId: input.stageId ?? STAGE_MB_NEW, amount: input.amount, clientId: input.clientId, contactName: input.contactName, contactPhone: input.contactPhone, assigneeId: input.assigneeId, agreedPlan: input.agreedPlan });
    this.records.deals.set(d.id, d);
    return { id: d.id };
  }
  async editDeal(id: string, patch: { title?: string; amount?: number }) {
    this.calls.push("editDeal");
    Object.assign(this.records.deals.get(id)!, patch);
  }
  async moveDeal(id: string, stageId: string) {
    this.calls.push("moveDeal");
    this.records.deals.get(id)!.stageId = stageId;
  }
  async assignDeal(id: string, userId: string | null) {
    this.calls.push("assignDeal");
    this.records.deals.get(id)!.assigneeId = userId;
  }
  async linkDealClient(id: string, clientId: string) {
    this.records.deals.get(id)!.clientId = clientId;
  }
  async setAgreedPlan(id: string, plan: string) {
    this.records.deals.get(id)!.agreedPlan = plan;
  }
  async createTask(input: Parameters<MyBooksWriter["createTask"]>[0]) {
    this.calls.push("createTask");
    const id = uuid();
    this.records.tasks.set(id, { id, title: input.title, description: null, dealId: input.dealId, clientId: input.clientId, orderId: null, dueAt: input.dueAt, assigneeId: input.assigneeId, doneAt: null, result: null, archived: false, updatedAt: new Date() });
  }
  async completeTask(id: string, result: string | null) {
    this.calls.push("completeTask");
    const t = this.records.tasks.get(id)!;
    t.doneAt = new Date();
    t.result = result;
  }
  async recordDealPayment(input: Parameters<MyBooksWriter["recordDealPayment"]>[0]) {
    this.calls.push(`recordDealPayment ${input.amount} ${input.payForm}`);
    const id = uuid();
    this.records.payments.set(id, { id, table: "deal", dealId: input.dealId, orderId: null, clientId: input.clientId, amount: input.amount, kind: "payment", method: "manual", payForm: input.payForm, paidAt: input.paidAt, note: input.note, receiptId: null, voided: false, externalRef: null });
    return { id };
  }
  async recordDealRefund(input: Parameters<MyBooksWriter["recordDealRefund"]>[0]) {
    this.calls.push(`recordDealRefund ${input.amount}`);
    return { id: uuid() };
  }
  async removeDealPayment(id: string) {
    this.calls.push("removeDealPayment");
    this.records.payments.delete(id);
  }
  async orderPaid(externalId: string) {
    if (!this.knownExternal.has(externalId)) return "unknown" as const;
    this.calls.push(`orderPaid ${externalId}`);
    this.paidExternal.add(externalId);
    return "ok" as const;
  }
  async issueRights(input: { dealId: string; books: number }) {
    this.calls.push(`issueRights ${input.books}`);
    const had = this.rights.get(input.dealId) ?? 0;
    const issued = Math.max(0, input.books - had);
    this.rights.set(input.dealId, had + issued);
    return { issued };
  }
  async accessLink(userId: string) {
    this.calls.push("accessLink");
    return { url: `https://mybooks.test/reset/token-${this.calls.length}`, login: `login-${userId.slice(-4)}` };
  }
  clientUrl() {
    return "https://mybooks.test/books";
  }
  isPlan(id: string) {
    return ["standard", "premium"].includes(id);
  }
}
