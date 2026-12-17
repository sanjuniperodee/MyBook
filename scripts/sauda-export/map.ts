/**
 * Сопоставление записей MyBooks со строками пакета импорта Sauda (API-011, docs/09-api/import-bundle.md в Sauda).
 * Только чистые функции: без базы, сети и файлов — их проверяют тесты tests/sauda-export-map.test.ts.
 *
 * Правила формата, на которые опирается код:
 * - деньги — целые тиыны (MyBooks хранит целые тенге → × 100), валюта KZT;
 * - даты — ISO 8601 с поясом; телефоны — E.164;
 * - у каждой строки externalRef { source: "mybooks", id } — id записи MyBooks строкой (так же пары ищет мост).
 */
import { normalizePhone, phoneKey } from "@/shared/domain/phone";

export const SOURCE = "mybooks";

export type Ref = { source: string; id: string };
export type BundleRecord = { kind: Kind; externalRef: Ref } & Record<string, unknown>;

/** Виды строк в порядке зависимостей: так их и пишет выгрузка (связь — только на уже записанное). */
export const KINDS = ["member", "field", "pipeline", "stage", "contact", "company", "deal", "note", "task", "conversation", "message", "call", "order", "payment", "refund"] as const;
export type Kind = (typeof KINDS)[number];

export const ref = (id: string): Ref => ({ source: SOURCE, id });
export const iso = (d: Date | string | number): string => new Date(d).toISOString();

/** Целые тенге → тиыны. */
export const tiyn = (tenge: number | string | null | undefined): number => Math.round(Number(tenge ?? 0) * 100);

const E164 = /^\+[1-9][0-9]{6,14}$/;

/** Телефон MyBooks (любая запись) → E.164 или null (логин, мусор, слишком короткий). */
export function toE164(raw: string | null | undefined): string | null {
  const digits = normalizePhone(raw);
  if (!digits) return null;
  const e = `+${digits}`;
  return E164.test(e) ? e : null;
}

/** Ключ сравнения телефонов, как в MyBooks: последние 10 цифр (8 701… и +7 701… — один номер). */
export const phoneMatchKey = (raw: string | null | undefined): string | null => {
  const k = phoneKey(raw);
  return k.length === 10 ? k : null;
};

/** Почта, которую примет формат (тот же шаблон, что в JSON Schema); заглушки «<телефон>@phone.invalid» не переносим. */
const EMAIL = /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;
export function cleanEmail(raw: string | null | undefined): string | null {
  const e = String(raw ?? "").trim();
  if (!e || /@phone\.invalid$/i.test(e)) return null;
  return EMAIL.test(e) ? e.toLowerCase() : null;
}

/** Строка 1..max знаков (формат режет длинные названия): пустое → null. */
export function clip(raw: string | null | undefined, max = 300): string | null {
  const s = String(raw ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  if (!s) return null;
  return [...s].length > max ? [...s].slice(0, max - 1).join("") + "…" : s;
}

/** Пределы названий в Sauda (CreatePipelineBody name ≤ 80, StageInput name ≤ 60): импорт ищет воронку и этап по названию. */
export const PIPELINE_NAME_MAX = 80;
export const STAGE_NAME_MAX = 60;

/**
 * Название, уникальное без учёта регистра в `taken` (так их сравнивает Sauda), не длиннее `max`: повтор получает « (2)», « (3)»…
 * Одна функция для выгрузки и настройки организации — иначе пакет не попадёт на заведённые воронки и этапы.
 */
export function uniqueName(taken: Set<string>, raw: string | null | undefined, max: number): string {
  const base = clip(raw, max) ?? "Без названия";
  let name = base;
  for (let i = 2; taken.has(name.toLowerCase()); i++) {
    const tail = ` (${i})`;
    name = `${clip(raw, max - tail.length) ?? "Без названия"}${tail}`;
  }
  taken.add(name.toLowerCase());
  return name;
}

// ─── статусы заказов ─────────────────────────────────────────────────────────

/** Статус заказа MyBooks → код статуса заказа Sauda (как `DEFAULT_MAPPING.orderStatuses` моста). Название, вид — для настройки. */
export const ORDER_STATUSES: Record<string, { code: string; name: string; kind: "new" | "in_progress" | "shipped" | "done" | "cancelled" }> = {
  pending_payment: { code: "awaiting_payment", name: "Ждёт оплаты", kind: "new" },
  paid: { code: "paid", name: "Оплачен", kind: "in_progress" },
  in_production: { code: "in_production", name: "В производстве", kind: "in_progress" },
  shipped: { code: "shipped", name: "Отправлен", kind: "shipped" },
  delivered: { code: "delivered", name: "Доставлен", kind: "done" },
  cancelled: { code: "cancelled", name: "Отменён", kind: "cancelled" },
};
export const orderStatusCode = (status: string) => ORDER_STATUSES[status]?.code ?? status;

// ─── деньги ──────────────────────────────────────────────────────────────────

export type SaudaPayForm = "cash" | "card" | "bank_transfer" | "other";

/**
 * Форма оплаты MyBooks (Kaspi Gold, Kaspi Рассрочка, Kaspi Red, Перевод, Наличные; пусто — форма сделки) и способ
 * (manual, kaspi, cloudpayments) → форма Sauda. Kaspi Gold — оплата картой/QR; кредитные продукты Kaspi — other.
 */
export function payFormOf(form: string | null | undefined, method: string | null | undefined): SaudaPayForm {
  const f = String(form ?? "").trim().toLowerCase();
  if (f === "наличные") return "cash";
  if (f === "перевод") return "bank_transfer";
  if (f === "kaspi gold") return "card";
  if (f === "kaspi рассрочка" || f === "kaspi red") return "other";
  if (!f && method === "cloudpayments") return "card";
  if (!f && method === "kaspi") return "card";
  return "other";
}

export type PaymentLike = { id: string; amount: number; paidAt: Date };
export type RefundLike = { id: string; amount: number; at: Date };
export type RefundPart = { id: string; refundId: string; paymentId: string; amount: number };

/**
 * Возврат в MyBooks — по сделке или заказу, без ссылки на платёж; в Sauda возврат указывает платёж и не может превысить
 * его остаток. Раскладываем: сначала последний платёж не позже возврата, затем более ранние, затем остальные; если
 * одного платежа мало — возврат делится на части (id части: «<id возврата>», «<id возврата>#2»…). Чего не покрыть —
 * в unallocated (в отчёт).
 */
export function allocateRefunds(payments: PaymentLike[], refunds: RefundLike[]): { parts: RefundPart[]; unallocated: { refundId: string; amount: number }[] } {
  const left = new Map(payments.map((p) => [p.id, p.amount]));
  const parts: RefundPart[] = [];
  const unallocated: { refundId: string; amount: number }[] = [];
  const byTime = [...refunds].sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id));
  for (const r of byTime) {
    const before = payments.filter((p) => p.paidAt.getTime() <= r.at.getTime()).sort((a, b) => b.paidAt.getTime() - a.paidAt.getTime() || a.id.localeCompare(b.id));
    const after = payments.filter((p) => p.paidAt.getTime() > r.at.getTime()).sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime() || a.id.localeCompare(b.id));
    let need = r.amount;
    let n = 0;
    for (const p of [...before, ...after]) {
      if (need <= 0) break;
      const free = left.get(p.id) ?? 0;
      if (free <= 0) continue;
      const take = Math.min(free, need);
      left.set(p.id, free - take);
      need -= take;
      n += 1;
      parts.push({ id: n === 1 ? r.id : `${r.id}#${n}`, refundId: r.id, paymentId: p.id, amount: take });
    }
    if (need > 0) unallocated.push({ refundId: r.id, amount: need });
  }
  return { parts, unallocated };
}

/** День по местному времени организации («+05:00» — Казахстан): им Sauda и MyBooks считают выручку по дням. */
export function dayKey(d: Date, utcOffset: string): string {
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(utcOffset);
  if (!m) throw new Error(`Смещение пояса вида +05:00, получено «${utcOffset}»`);
  const mins = (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
  return new Date(d.getTime() + mins * 60_000).toISOString().slice(0, 10);
}

// ─── истории ─────────────────────────────────────────────────────────────────

const HISTORY_MAX = 500;

export type StageMove = { fromStageId: string | null; toStageId: string; at: Date };

/**
 * История этапов сделки для формата: переходы по возрастанию времени, последний — текущий этап. Первая точка — этап, с
 * которого сделка начала (from первого перехода) на момент создания. Нет переходов — undefined (формат возьмёт один
 * переход на текущий этап). Больше 500 — оставляем последние 500.
 */
/**
 * История этапов сделки. Sauda принимает историю только внутри воронки сделки, поэтому переходы до переноса в нынешнюю
 * воронку (например, «Продажи» → «Оплаченные») отбрасываются: остаётся хвост в воронке текущего этапа (`pipelineOf`).
 * Время шагов строго растёт (равное сдвигается на 1 мс) — иначе Sauda отклоняет строку.
 */
export function dealHistory(createdAt: Date, moves: StageMove[], currentStageId: string, stageChangedAt: Date, pipelineOf?: (stageId: string) => string | undefined): { stage: Ref; at: string }[] | undefined {
  if (moves.length === 0) return undefined;
  const sorted = [...moves].sort((a, b) => a.at.getTime() - b.at.getTime());
  const out: { stageId: string; at: Date }[] = [];
  if (sorted[0].fromStageId) out.push({ stageId: sorted[0].fromStageId, at: createdAt });
  for (const m of sorted) {
    const last = out[out.length - 1];
    const at = last && m.at.getTime() < last.at.getTime() ? last.at : m.at;
    if (last && last.stageId === m.toStageId) continue;
    out.push({ stageId: m.toStageId, at });
  }
  const last = out[out.length - 1];
  if (last.stageId !== currentStageId) out.push({ stageId: currentStageId, at: stageChangedAt.getTime() < last.at.getTime() ? last.at : stageChangedAt });
  let from = out.length;
  const pipeline = pipelineOf?.(currentStageId);
  while (from > 0 && (!pipelineOf || pipelineOf(out[from - 1].stageId) === pipeline)) from--;
  return strictlyIncreasing(out.slice(from).slice(-HISTORY_MAX)).map((h) => ({ stage: ref(h.stageId), at: iso(h.at) }));
}

/** Время шагов истории строго по возрастанию: равное или меньшее предыдущего сдвигается на 1 мс позже. */
function strictlyIncreasing<T extends { at: Date }>(steps: T[]): T[] {
  let prev = -Infinity;
  return steps.map((h) => {
    const at = Math.max(h.at.getTime(), prev + 1);
    prev = at;
    return at === h.at.getTime() ? h : { ...h, at: new Date(at) };
  });
}

/** История статусов заказа из order_events (строки без статуса — комментарии, пропускаем); в конце — текущий статус. */
export function orderHistory(createdAt: Date, events: { status: string | null; at: Date }[], current: string, updatedAt: Date): { status: string; at: string }[] | undefined {
  const sorted = events.filter((e): e is { status: string; at: Date } => !!e.status).sort((a, b) => a.at.getTime() - b.at.getTime());
  if (sorted.length === 0) return undefined;
  const out: { status: string; at: Date }[] = [];
  for (const e of sorted) {
    const last = out[out.length - 1];
    if (last && last.status === e.status) continue;
    const floor = last ? last.at : createdAt;
    out.push({ status: e.status, at: e.at.getTime() < floor.getTime() ? floor : e.at });
  }
  const last = out[out.length - 1];
  if (last.status !== current) out.push({ status: current, at: updatedAt.getTime() < last.at.getTime() ? last.at : updatedAt });
  return strictlyIncreasing(out.slice(-HISTORY_MAX)).map((h) => ({ status: h.status, at: iso(h.at) }));
}

// ─── сообщения ───────────────────────────────────────────────────────────────

const TYPE_LABEL: Record<string, string> = {
  image: "[фото]",
  audio: "[голосовое]",
  video: "[видео]",
  document: "[документ]",
  vcard: "[контакт]",
  missing_call: "[пропущенный звонок]",
  geo: "[геопозиция]",
  product: "[товар]",
  order: "[заказ]",
  sticker: "[стикер]",
};

export type MessageLike = { type: string; text: string; transcript: string | null; deletedAt: Date | null };
const TEXT_MAX = 65536;

/**
 * Текст сообщения для формата (нужен текст или вложение). Удалённое из CRM — без прежнего текста. Голосовое с
 * расшифровкой — «[голосовое] расшифровка». Вложение не переносится и текста нет — метка вида с пометкой.
 */
export function messageText(m: MessageLike, hasAttachment: boolean): string | undefined {
  if (m.deletedAt) return "[сообщение удалено]";
  let text = m.text.trim();
  if (m.type === "audio" && m.transcript?.trim() && !text.includes(m.transcript.trim())) text = `${text || TYPE_LABEL.audio} ${m.transcript.trim()}`.trim();
  if (!text && !hasAttachment) text = `${TYPE_LABEL[m.type] ?? `[${m.type}]`}${m.type in TYPE_LABEL && ["image", "audio", "video", "document"].includes(m.type) ? " (файл не перенесён)" : ""}`;
  if (!text) return undefined;
  return text.length > TEXT_MAX ? text.slice(0, TEXT_MAX - 1) + "…" : text;
}

/** Откуда файл вложения: ключ хранилища MyBooks (store:…), путь шлюза WhatsApp или ничего. */
export type MediaSource = { kind: "store"; key: string } | { kind: "gowa"; path: string } | { kind: "url"; url: string } | { kind: "none" };

const STORE_KEY = /^(?:chat-media\/[0-9a-f-]{36}\/[0-9a-f-]{36}|bot-media\/[0-9a-f-]{36}|wa-catalog\/\d{1,40}-\d{1,15})\.[a-z0-9]{1,5}$/;

export function mediaSource(mediaUrl: string | null | undefined): MediaSource {
  const u = String(mediaUrl ?? "");
  if (!u) return { kind: "none" };
  if (u.startsWith("store:")) {
    const key = u.slice(6);
    return STORE_KEY.test(key) ? { kind: "store", key } : { kind: "none" };
  }
  if (u.startsWith("/api/admin/whatsapp/media?")) {
    const path = new URLSearchParams(u.slice(u.indexOf("?") + 1)).get("path");
    return path && /^statics\/media\/[A-Za-z0-9._-]{1,200}$/.test(path) ? { kind: "gowa", path } : { kind: "none" };
  }
  if (/^https:\/\//i.test(u)) return { kind: "url", url: u };
  return { kind: "none" };
}

// ─── свои поля ───────────────────────────────────────────────────────────────

export type SaudaFieldType = "text" | "textarea" | "number" | "money" | "date" | "datetime" | "select" | "multiselect" | "bool" | "phone" | "email" | "url" | "member";

/** Тип своего поля MyBooks (text, number, date, select, checkbox) → тип Sauda. */
export function fieldTypeOf(t: string): SaudaFieldType {
  return t === "number" ? "number" : t === "date" ? "date" : t === "select" ? "select" : t === "checkbox" ? "bool" : "text";
}

/** Ключ поля для формата: латиница, цифры, «_», с буквы, до 41 знака; не подходит — null. */
export function fieldKey(key: string): string | null {
  const k = key.trim().toLowerCase().replace(/-/g, "_");
  return /^[a-z][a-z0-9_]{0,40}$/.test(k) ? k : null;
}

export type FieldValue = string | number | boolean | string[] | Ref;

/** Значение своего поля под тип Sauda; пустое и неподходящее — undefined. */
export function fieldValue(type: SaudaFieldType, raw: unknown): FieldValue | undefined {
  if (raw === null || raw === undefined || raw === "") return undefined;
  switch (type) {
    case "number":
    case "money": {
      const n = typeof raw === "number" ? raw : Number(String(raw).replace(",", "."));
      return Number.isFinite(n) ? n : undefined;
    }
    case "bool":
      return typeof raw === "boolean" ? raw : raw === "true" || raw === 1 || raw === "1" ? true : raw === "false" || raw === 0 || raw === "0" ? false : undefined;
    case "date": {
      const s = String(raw).trim();
      return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ? s : undefined;
    }
    case "multiselect": {
      const list = (Array.isArray(raw) ? raw : [raw]).map((v) => String(v).trim()).filter(Boolean);
      return list.length ? [...new Set(list)] : undefined;
    }
    default: {
      const s = String(raw).trim();
      return s ? s : undefined;
    }
  }
}

/** UTM и первое касание { utm_source: …, referrer: … } → строки «ключ: значение» (для поля-текста). */
export function kvLines(obj: Record<string, unknown> | null | undefined): string | undefined {
  if (!obj || typeof obj !== "object") return undefined;
  const lines = Object.entries(obj)
    .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}: ${String(v).trim()}`);
  return lines.length ? lines.join("\n").slice(0, 5000) : undefined;
}

// ─── контакты ────────────────────────────────────────────────────────────────

export type ContactDraft = {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  ownerId: string | null;
  createdAt: Date;
  /** Откуда собран: client — аккаунт клиента, иначе сделка/диалог/звонок/заказ без аккаунта. */
  origin: "client" | "deal" | "conversation" | "call" | "order";
  custom: Record<string, FieldValue>;
};

/**
 * Книга контактов выгрузки. Контакт Sauda — это клиент MyBooks (users, id аккаунта) или, если аккаунта нет, номер
 * из сделки/диалога/звонка/заказа (id той записи, где номер встретился первым). Один номер — один контакт: следующие
 * сделки и диалоги с тем же номером (последние 10 цифр) ссылаются на него.
 */
export class ContactBook {
  readonly contacts = new Map<string, ContactDraft>();
  private byPhone = new Map<string, string>();

  addClient(c: Omit<ContactDraft, "origin">): void {
    this.contacts.set(c.id, { ...c, origin: "client" });
    const k = phoneMatchKey(c.phone);
    if (k && !this.byPhone.has(k)) this.byPhone.set(k, c.id);
  }

  has(id: string | null | undefined): id is string {
    return !!id && this.contacts.has(id);
  }

  findByPhone(raw: string | null | undefined): string | null {
    const k = phoneMatchKey(raw);
    return (k && this.byPhone.get(k)) ?? null;
  }

  /** Контакт для записи без аккаунта: по номеру — существующий, иначе новый с id этой записи. Без номера — новый. */
  resolve(origin: Exclude<ContactDraft["origin"], "client">, id: string, raw: { name: string | null; phone: string | null; email?: string | null; ownerId: string | null; createdAt: Date }): string {
    const found = this.findByPhone(raw.phone);
    if (found) {
      const c = this.contacts.get(found)!;
      if (!c.name && raw.name) c.name = raw.name;
      if (!c.ownerId && raw.ownerId) c.ownerId = raw.ownerId;
      return found;
    }
    if (this.contacts.has(id)) return id;
    const phone = toE164(raw.phone);
    this.contacts.set(id, { id, name: raw.name, phone, email: cleanEmail(raw.email), ownerId: raw.ownerId, createdAt: raw.createdAt, origin, custom: {} });
    const k = phoneMatchKey(raw.phone);
    if (k) this.byPhone.set(k, id);
    return id;
  }
}

/** Имя контакта: имя, иначе телефон, иначе «Без имени». */
export function contactName(name: string | null | undefined, phone: string | null | undefined): string {
  return clip(name) ?? (phone ? phone : "Без имени");
}

/**
 * Диалоги по номеру: Sauda держит один диалог на номер (без подключённого канала — архив «Импорт» по цифрам номера),
 * поэтому диалоги MyBooks с одним номером сливаются. Ключ — id первого (по времени создания), в группе он первым.
 */
export function mergeConversations<T extends { id: string; phone: string; createdAt: Date }>(convs: T[]): Map<string, T[]> {
  const byPhone = new Map<string, T[]>();
  const sorted = [...convs].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  for (const c of sorted) {
    const k = c.phone.replace(/\D/g, "");
    if (!byPhone.has(k)) byPhone.set(k, []);
    byPhone.get(k)!.push(c);
  }
  return new Map([...byPhone.values()].map((g) => [g[0].id, g]));
}
