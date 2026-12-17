/**
 * Публичный API Sauda — порт (реализация — infrastructure/http.ts, в тестах — заглушка без сети). Только операции,
 * открытые ключу API (этап 11в, D-109). Деньги — тиыны. Правка записи с версией — с If-Match, иначе Sauda отвечает 428.
 */

export type SaudaRecords = "contacts" | "deals" | "orders" | "tasks" | "payments";

export interface SaudaContact {
  id: string;
  version: number;
  name: string;
  /** Ответ Sauda: номер — в value (E.164; при masked — маска). Запись (POST/PATCH) шлёт его же полем phone. */
  phones: { value: string; isPrimary?: boolean; masked?: boolean }[];
  emails: string[];
  ownerMemberId: string | null;
  language: string | null;
  updatedAt: string;
}

export interface SaudaDeal {
  id: string;
  version: number;
  title: string;
  pipelineId: string;
  stageId: string;
  amount: number;
  ownerMemberId: string | null;
  custom: Record<string, unknown>;
  closedAt: string | null;
  wonAt: string | null;
  lostReasonId: string | null;
  contacts?: { contactId?: string; id?: string; isPrimary?: boolean }[];
  /** Теги сделки (тег не меняет версию сделки). */
  tagIds?: string[];
  /** Кто завёл: channel — заявка из чата (её же видит и заводит приём WhatsApp MyBooks), member, api_key, import… */
  createdByKind?: string;
  updatedAt: string;
}

export interface SaudaTask {
  id: string;
  version: number;
  title: string;
  status: "open" | "done" | "cancelled";
  dealId: string | null;
  contactId: string | null;
  orderId: string | null;
  assigneeMemberId: string;
  dueAt: string | null;
  result: string | null;
  updatedAt: string;
}

export interface SaudaOrderItem {
  productId: string | null;
  name: string;
  price: number;
  quantity: number;
  discount: number;
}

export interface SaudaOrder {
  id: string;
  version: number;
  number: number;
  contactId: string | null;
  dealId: string | null;
  statusId: string;
  statusKind: string;
  total: number;
  paidTotal: number | null;
  paymentState: string | null;
  trackingNumber: string | null;
  ownerMemberId: string | null;
  items: SaudaOrderItem[];
  /** Свои поля заказа (видимые ключу); пишутся полем customFields запроса, Sauda сливает их с прежними. */
  custom?: Record<string, unknown>;
  updatedAt: string;
}

export interface SaudaPayment {
  id: string;
  version: number;
  invoiceId: string | null;
  target: { type: "deal" | "order"; id: string } | null;
  contactId: string | null;
  amount: number;
  payForm: string;
  origin: string;
  provider: string | null;
  status: "received" | "verified" | "voided";
  refundedAmount: number;
  paidAt: string;
}

export interface SaudaInvoice {
  id: string;
  version: number;
  number: string;
  target: { type: "deal" | "order"; id: string };
  purpose: string;
  amount: number;
  status: "open" | "paid" | "cancelled" | "expired";
  payUrl: string;
  expiresAt: string | null;
  paidAt: string | null;
}

export interface SaudaAttempt {
  id: string;
  invoiceId: string;
  method: string;
  status: "created" | "pending" | "paid" | "failed" | "cancelled" | "expired" | "unknown";
  amount: number;
  url: string | null;
  qrPayload: string | null;
  expiresAt: string | null;
}

export interface SaudaOrderStatus {
  id: string;
  code: string;
  name: string;
  kind: string;
  archivedAt: string | null;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
  /** Всего записей по фильтру (есть у списков сделок, заказов и платежей). */
  total?: number;
}

export type Query = Record<string, string | number | boolean | undefined>;

export interface SaudaApi {
  /** Запись по внешнему id; нет — null (404 external_ref.not_found). */
  findByExternal(records: SaudaRecords, source: string, externalId: string): Promise<string | null>;
  /** Привязать внешний id; повтор той же пары — без изменений, занятый id — SaudaApiError 409 external_ref.conflict. */
  linkExternal(records: SaudaRecords, id: string, source: string, externalId: string, idem: string): Promise<void>;

  getContact(id: string): Promise<SaudaContact | null>;
  searchContacts(q: string): Promise<SaudaContact[]>;
  createContact(body: object, idem: string): Promise<SaudaContact>;
  updateContact(id: string, version: number, body: object, idem: string): Promise<SaudaContact>;
  addContactNote(id: string, body: string, idem: string): Promise<{ id: string }>;

  getDeal(id: string): Promise<SaudaDeal | null>;
  listDeals(query: Query): Promise<Page<SaudaDeal>>;
  createDeal(body: object, idem: string): Promise<SaudaDeal>;
  updateDeal(id: string, version: number, body: object, idem: string): Promise<SaudaDeal>;
  moveDeal(id: string, body: { stageId: string; lostReasonId?: string; lostComment?: string; version?: number }, idem: string): Promise<SaudaDeal>;
  assignDeal(id: string, ownerMemberId: string | null, idem: string): Promise<SaudaDeal>;
  addDealNote(id: string, body: string, idem: string): Promise<{ id: string }>;
  removeDealTag(id: string, tagId: string): Promise<void>;

  listTasks(query: Query): Promise<Page<SaudaTask>>;
  createTask(body: object, idem: string): Promise<SaudaTask>;
  updateTask(id: string, version: number, body: object, idem: string): Promise<SaudaTask>;
  completeTask(id: string, result: string | null, idem: string): Promise<SaudaTask>;

  getOrder(id: string): Promise<SaudaOrder | null>;
  listOrders(query: Query): Promise<Page<SaudaOrder>>;
  createOrder(body: object, idem: string): Promise<SaudaOrder>;
  updateOrder(id: string, version: number, body: object, idem: string): Promise<SaudaOrder>;
  setOrderStatus(id: string, statusId: string, idem: string): Promise<SaudaOrder>;
  setOrderTracking(id: string, trackingNumber: string | null, idem: string): Promise<SaudaOrder>;
  cancelOrder(id: string, reasonCode: string, idem: string): Promise<SaudaOrder>;
  listOrderStatuses(): Promise<SaudaOrderStatus[]>;

  listPayments(query: Query): Promise<Page<SaudaPayment>>;
  createManualPayment(body: object, idem: string): Promise<SaudaPayment>;
  voidPayment(id: string, reason: string, idem: string): Promise<SaudaPayment>;
  createRefundRecord(body: { paymentId: string; amount: number; reasonCode: string; reason: string }, idem: string): Promise<{ id: string }>;

  createInvoice(body: object, idem: string): Promise<SaudaInvoice>;
  getInvoice(id: string): Promise<SaudaInvoice | null>;
  createAttempt(invoiceId: string, body: { method: string; phone?: string }, idem: string): Promise<SaudaAttempt>;
  cancelInvoice(id: string, idem: string): Promise<SaudaInvoice>;

  /** Файл (чек к ручному платежу): POST /files → загрузка по выданному адресу → /files/{id}/complete. Возвращает id файла. */
  uploadFile(meta: { name: string; mime: string; ownerType: "deal" | "order"; ownerId: string }, data: Uint8Array, idem: string): Promise<string>;
}

/** Ошибка API Sauda: статус и стабильный код (`{ error: { code } }`); status 0 — сеть или таймаут. */
export class SaudaApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SaudaApiError";
  }
  static is(e: unknown): e is SaudaApiError {
    return e instanceof SaudaApiError;
  }
}

export const isVersionConflict = (e: unknown) => SaudaApiError.is(e) && e.status === 409 && e.code === "common.version_conflict";
export const isNotFound = (e: unknown) => SaudaApiError.is(e) && e.status === 404;
/** Повторяемая ошибка: сеть, таймаут, 408, 425, 429, 5xx. Остальные — ошибка данных или настройки (тоже повторяем, но с алертом). */
export const isTransient = (e: unknown) => !SaudaApiError.is(e) || e.status === 0 || e.status === 408 || e.status === 425 || e.status === 429 || e.status >= 500;

/** Все страницы списка (курсор, limit до 200); предохранитель — maxPages. */
export async function allPages<T>(load: (cursor: string | undefined) => Promise<Page<T>>, maxPages = 200): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const page = await load(cursor);
    out.push(...page.items);
    if (!page.nextCursor) return out;
    cursor = page.nextCursor;
  }
  throw new SaudaApiError(0, "bridge.too_many_pages", `список Sauda длиннее ${maxPages} страниц`);
}
