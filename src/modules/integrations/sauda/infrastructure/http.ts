import { randomUUID } from "node:crypto";
import type { Page, Query, SaudaApi, SaudaAttempt, SaudaContact, SaudaDeal, SaudaInvoice, SaudaOrder, SaudaOrderStatus, SaudaPayment, SaudaRecords, SaudaTask } from "../application/api";
import { SaudaApiError } from "../application/api";

/** Как достучаться до Sauda: адрес (https://app.…), ключ API (Bearer) — из настроек моста при каждом вызове. */
export interface SaudaHttpConfig {
  baseUrl: string;
  apiKey: string;
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body?: BodyInit; signal?: AbortSignal }) => Promise<Response>;

const TIMEOUT_MS = 15_000;
/** 429 (лимит запросов: 120 в минуту с адреса, 20 в секунду на ключ) — столько повторов и не дольше столько ждать каждый. */
const RATE_RETRIES = 3;
const RATE_WAIT_MAX_MS = 5_000;

/** Сколько ждать перед повтором после 429: Retry-After или ratelimit-reset (секунды), не дольше RATE_WAIT_MAX_MS. */
export function rateWaitMs(res: { headers: { get(name: string): string | null } }, attempt: number): number {
  const sec = Number(res.headers.get("retry-after") ?? res.headers.get("ratelimit-reset"));
  const ms = Number.isFinite(sec) && sec > 0 ? sec * 1000 : 500 * 2 ** attempt;
  return Math.min(ms, RATE_WAIT_MAX_MS);
}

/**
 * Клиент публичного API Sauda поверх fetch. Ключ и тело запроса в журнал не попадают; ошибка — SaudaApiError со
 * статусом и кодом из `{ error: { code } }` (сеть и таймаут — статус 0).
 */
export class SaudaHttpClient implements SaudaApi {
  constructor(
    private readonly config: () => Promise<SaudaHttpConfig>,
    private readonly fetchImpl: Fetch = (url, init) => fetch(url, init),
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  private async request<T>(method: string, path: string, opts: { body?: unknown; idem?: string; ifMatch?: number; query?: Query; notFoundNull?: boolean } = {}): Promise<T> {
    const { baseUrl, apiKey } = await this.config();
    if (!baseUrl || !apiKey) throw new SaudaApiError(0, "bridge.not_configured", "мост Sauda не настроен: адрес или ключ API пуст");
    const url = new URL(`/api/v1${path}`, baseUrl);
    for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    const headers: Record<string, string> = { authorization: `Bearer ${apiKey}`, accept: "application/json" };
    if (opts.body !== undefined) headers["content-type"] = "application/json";
    if (opts.idem) headers["idempotency-key"] = opts.idem.slice(0, 200);
    if (opts.ifMatch !== undefined) headers["if-match"] = String(opts.ifMatch);
    let res: Response;
    // 429 Sauda отдаёт до разбора запроса (лимит на входе) — повтор безопасен, и у записей ещё есть Idempotency-Key.
    for (let attempt = 0; ; attempt++) {
      try {
        res = await this.fetchImpl(url.toString(), { method, headers, ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}), signal: AbortSignal.timeout(TIMEOUT_MS) });
      } catch (err) {
        throw new SaudaApiError(0, "bridge.network", `Sauda недоступна: ${err instanceof Error ? err.message : String(err)}`);
      }
      if (res.status !== 429 || attempt >= RATE_RETRIES) break;
      await res.body?.cancel().catch(() => undefined);
      await this.sleep(rateWaitMs(res, attempt));
    }
    if (res.status === 404 && opts.notFoundNull) return null as T;
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      /* не JSON — ниже ошибка со статусом */
    }
    if (!res.ok) {
      const err = (json as { error?: { code?: string; message?: string } } | null)?.error;
      throw new SaudaApiError(res.status, err?.code ?? `http.${res.status}`, `${method} ${path}: ${res.status} ${err?.code ?? ""} ${err?.message ?? ""}`.trim());
    }
    return json as T;
  }

  async findByExternal(records: SaudaRecords, source: string, externalId: string) {
    const ref = await this.request<{ entityId: string } | null>("GET", `/${records}/by-external/${encodeURIComponent(source)}/${encodeURIComponent(externalId)}`, { notFoundNull: true });
    return ref?.entityId ?? null;
  }
  async linkExternal(records: SaudaRecords, id: string, source: string, externalId: string, idem: string) {
    await this.request("PUT", `/${records}/${id}/external-refs/${encodeURIComponent(source)}`, { body: { externalId }, idem });
  }

  getContact(id: string) {
    return this.request<SaudaContact | null>("GET", `/contacts/${id}`, { notFoundNull: true });
  }
  async searchContacts(q: string) {
    return (await this.request<Page<SaudaContact>>("GET", "/contacts", { query: { q, limit: 20 } })).items;
  }
  createContact(body: object, idem: string) {
    return this.request<SaudaContact>("POST", "/contacts", { body, idem });
  }
  updateContact(id: string, version: number, body: object, idem: string) {
    return this.request<SaudaContact>("PATCH", `/contacts/${id}`, { body, idem, ifMatch: version });
  }
  addContactNote(id: string, body: string, idem: string) {
    return this.request<{ id: string }>("POST", `/contacts/${id}/notes`, { body: { body }, idem });
  }

  getDeal(id: string) {
    return this.request<SaudaDeal | null>("GET", `/deals/${id}`, { notFoundNull: true });
  }
  listDeals(query: Query) {
    return this.request<Page<SaudaDeal>>("GET", "/deals", { query });
  }
  createDeal(body: object, idem: string) {
    return this.request<SaudaDeal>("POST", "/deals", { body, idem });
  }
  updateDeal(id: string, version: number, body: object, idem: string) {
    return this.request<SaudaDeal>("PATCH", `/deals/${id}`, { body, idem, ifMatch: version });
  }
  moveDeal(id: string, body: { stageId: string; lostReasonId?: string; lostComment?: string; version?: number }, idem: string) {
    return this.request<SaudaDeal>("POST", `/deals/${id}/move`, { body, idem });
  }
  assignDeal(id: string, ownerMemberId: string | null, idem: string) {
    return this.request<SaudaDeal>("POST", `/deals/${id}/assign`, { body: { ownerMemberId }, idem });
  }
  addDealNote(id: string, body: string, idem: string) {
    return this.request<{ id: string }>("POST", `/deals/${id}/notes`, { body: { body }, idem });
  }
  async removeDealTag(id: string, tagId: string) {
    await this.request("DELETE", `/deals/${id}/tags/${tagId}`);
  }

  listTasks(query: Query) {
    return this.request<Page<SaudaTask>>("GET", "/tasks", { query });
  }
  createTask(body: object, idem: string) {
    return this.request<SaudaTask>("POST", "/tasks", { body, idem });
  }
  updateTask(id: string, version: number, body: object, idem: string) {
    return this.request<SaudaTask>("PATCH", `/tasks/${id}`, { body, idem, ifMatch: version });
  }
  completeTask(id: string, result: string | null, idem: string) {
    return this.request<SaudaTask>("POST", `/tasks/${id}/complete`, { body: result ? { result } : {}, idem });
  }

  getOrder(id: string) {
    return this.request<SaudaOrder | null>("GET", `/orders/${id}`, { notFoundNull: true });
  }
  listOrders(query: Query) {
    return this.request<Page<SaudaOrder>>("GET", "/orders", { query });
  }
  createOrder(body: object, idem: string) {
    return this.request<SaudaOrder>("POST", "/orders", { body, idem });
  }
  updateOrder(id: string, version: number, body: object, idem: string) {
    return this.request<SaudaOrder>("PATCH", `/orders/${id}`, { body, idem, ifMatch: version });
  }
  setOrderStatus(id: string, statusId: string, idem: string) {
    return this.request<SaudaOrder>("POST", `/orders/${id}/status`, { body: { statusId }, idem });
  }
  setOrderTracking(id: string, trackingNumber: string | null, idem: string) {
    return this.request<SaudaOrder>("POST", `/orders/${id}/tracking`, { body: { trackingNumber }, idem });
  }
  cancelOrder(id: string, reasonCode: string, idem: string) {
    return this.request<SaudaOrder>("POST", `/orders/${id}/cancel`, { body: { reasonCode }, idem });
  }
  async listOrderStatuses() {
    return (await this.request<Page<SaudaOrderStatus>>("GET", "/order-statuses", { query: { limit: 200 } })).items;
  }

  listPayments(query: Query) {
    return this.request<Page<SaudaPayment>>("GET", "/payments", { query });
  }
  createManualPayment(body: object, idem: string) {
    return this.request<SaudaPayment>("POST", "/payments", { body, idem });
  }
  voidPayment(id: string, reason: string, idem: string) {
    return this.request<SaudaPayment>("POST", `/payments/${id}/void`, { body: { reason }, idem });
  }
  createRefundRecord(body: { paymentId: string; amount: number; reasonCode: string; reason: string }, idem: string) {
    return this.request<{ id: string }>("POST", "/refund-records", { body, idem });
  }

  createInvoice(body: object, idem: string) {
    return this.request<SaudaInvoice>("POST", "/invoices", { body, idem });
  }
  getInvoice(id: string) {
    return this.request<SaudaInvoice | null>("GET", `/invoices/${id}`, { notFoundNull: true });
  }
  createAttempt(invoiceId: string, body: { method: string; phone?: string }, idem: string) {
    return this.request<SaudaAttempt>("POST", `/invoices/${invoiceId}/attempts`, { body, idem });
  }
  cancelInvoice(id: string, idem: string) {
    return this.request<SaudaInvoice>("POST", `/invoices/${id}/cancel`, { idem });
  }

  async uploadFile(meta: { name: string; mime: string; ownerType: "deal" | "order"; ownerId: string }, data: Uint8Array, idem: string) {
    type Ticket = { fileId: string; mode: string; url?: string; headers?: Record<string, string> };
    const init = (key: string) =>
      this.request<Ticket>("POST", "/files", {
        body: { name: meta.name.slice(0, 200), mime: meta.mime, size: data.byteLength, class: "doc", ownerType: meta.ownerType, ownerId: meta.ownerId },
        idem: key,
      });
    let ticket: Ticket;
    try {
      ticket = await init(`${idem}:init`);
    } catch (e) {
      // Повтор после сбоя на следующем шаге (платёж не создался): тот же ключ возвращает прежний файл, а он уже загружен
      // или его окно закрыто — 409 file.not_ready. Чек загружается заново под новым ключом (прежний файл Sauda уберёт сама).
      if (!(SaudaApiError.is(e) && e.code === "file.not_ready")) throw e;
      ticket = await init(`${idem}:init:${randomUUID()}`);
    }
    if (ticket.mode !== "single" || !ticket.url) throw new SaudaApiError(0, "bridge.upload_mode", "Sauda выдала загрузку частями — чек больше ожидаемого");
    let put: Response;
    try {
      put = await this.fetchImpl(ticket.url, { method: "PUT", headers: { "content-type": meta.mime, ...(ticket.headers ?? {}) }, body: new Blob([new Uint8Array(data)]), signal: AbortSignal.timeout(60_000) });
    } catch (err) {
      throw new SaudaApiError(0, "bridge.network", `загрузка чека не удалась: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!put.ok) throw new SaudaApiError(put.status, "bridge.upload_failed", `загрузка чека: ${put.status}`);
    // Ключ — с id файла: после новой загрузки (выше) у прежнего ключа уже сохранён ответ для другого файла — 422 key_reused.
    await this.request("POST", `/files/${ticket.fileId}/complete`, { body: {}, idem: `${idem}:complete:${ticket.fileId}` });
    return ticket.fileId;
  }
}
