import type { SaudaEntity } from "@/shared/infrastructure/db/schema/integrations";
import type { ContactSnapshot, DealSnapshot, NoteSnapshot, OrderSnapshot, PaymentSnapshot, TaskSnapshot } from "../domain/records";
import type { Totals } from "../domain/reconcile";
import type { SaudaMapping } from "../domain/mapping";
import type { MemberMap } from "../domain/mapping";

export type { SaudaEntity };

/** Пара «запись MyBooks ↔ запись Sauda» (sauda_links). */
export interface Link {
  entity: SaudaEntity;
  mybooksId: string;
  saudaId: string;
  origin: "mybooks" | "sauda";
  originVersion: number | null;
  syncedAt: Date;
}

export interface LinkStore {
  get(entity: SaudaEntity, mybooksId: string): Promise<Link | null>;
  bySauda(entity: SaudaEntity, saudaId: string): Promise<Link | null>;
  /** Записать пару (повтор — обновить версию и время). Пара, занятая другой записью, — ошибка уникальности. */
  save(link: Omit<Link, "syncedAt">): Promise<void>;
}

export interface OutboundItem {
  entity: SaudaEntity;
  mybooksId: string;
  op: "upsert" | "delete";
  eventId: string;
  /** Когда запись изменилась в MyBooks (время события outbox): правило «побеждает более поздняя правка». */
  changedAt: Date;
  attempts: number;
}

/** Очередь отправки в Sauda (sauda_outbound): строка на запись, правки склеиваются. */
export interface OutboundQueue {
  enqueue(item: Omit<OutboundItem, "attempts">): Promise<void>;
  /** Взять созревшие строки под аренду leaseMs (несколько процессов не возьмут одну строку). */
  claim(limit: number, leaseMs: number, now: Date): Promise<OutboundItem[]>;
  /** Отправлено: строка удаляется, если за время отправки не пришло новое событие (иначе — снова в очередь сразу). */
  done(item: OutboundItem): Promise<void>;
  fail(item: OutboundItem, error: string, nextAt: Date): Promise<void>;
  stats(now: Date): Promise<{ pending: number; failing: number; oldestAt: Date | null; lastError: string | null }>;
}

/** Принятые вебхуки (sauda_inbound): повтор по id события отбрасывается. */
export interface InboundLog {
  /** true — событие новое и записано; false — уже было. */
  claim(eventId: string, type: string): Promise<boolean>;
  finish(eventId: string, outcome: string): Promise<void>;
  /** Обработка упала — снять отметку, чтобы повтор доставки Sauda обработал событие заново. */
  release(eventId: string): Promise<void>;
}

/** Записи MyBooks в виде для отправки (чтение таблиц через общую схему). */
export interface MyBooksRecords {
  contact(id: string): Promise<ContactSnapshot | null>;
  deal(id: string): Promise<DealSnapshot | null>;
  /** Открытые сделки (этап kind=open) с этим номером (последние 10 цифр) или клиентом — новые первыми, до 10. */
  openDeals(phone: string | null, clientId: string | null): Promise<string[]>;
  note(id: string): Promise<NoteSnapshot | null>;
  task(id: string): Promise<TaskSnapshot | null>;
  payment(id: string): Promise<PaymentSnapshot | null>;
  /** Номер и имя любого аккаунта MyBooks (и сотрудника) — покупатель без контакта-клиента; нет — null. */
  account(userId: string): Promise<{ phone: string | null; name: string } | null>;
  order(id: string): Promise<OrderSnapshot | null>;
  /** Чек платежа (картинка или PDF) для Sauda; нет — null. */
  receipt(payment: PaymentSnapshot): Promise<{ fileName: string; mime: string; data: Uint8Array } | null>;
  /** Платёж заказа или сделки (счёт из чата), записанный по этой операции (ext:<счёт Sauda>). */
  paymentByRef(externalRef: string): Promise<{ id: string } | null>;
  /** Самая новая задача сделки с этим заголовком (только что заведённая мостом). */
  newestTask(dealId: string, title: string): Promise<{ id: string } | null>;
  /** Сумма тех же цифр, что у Sauda, за окно: платежи по дням и формам, сделки по этапам, заказы по статусам. */
  totals(from: Date, to: Date, mapping: SaudaMapping): Promise<Totals>;
}

/** Настройки моста (sauda.* в «Интеграциях»). Читаются при каждом проходе: смена ключа действует без перезапуска. */
export interface BridgeSettings {
  enabled: boolean;
  orderPay: boolean;
  /** Окно сверки цифр, дней (sauda.reconcile.windowDays); не задано — 30. */
  reconcileDays?: number;
  baseUrl: string;
  apiKeyId: string;
  webhookSecret: string;
  provisionSecret: string;
  source: string;
  members: MemberMap;
  mapping: SaudaMapping;
}

export type SettingsReader = () => Promise<BridgeSettings>;

export interface BridgeLogger {
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, err?: unknown, meta?: Record<string, unknown>): void;
}

/**
 * Запись в MyBooks правок из Sauda — через сервисы модулей (реализацию даёт корень композиции). Мост вызывает её внутри
 * asSauda: записи помечены origin='sauda' и не возвращаются в очередь отправки.
 */
export interface MyBooksWriter {
  /** Клиенты (role=user) с этим основным телефоном. */
  clientsByPhone(phone: string): Promise<{ id: string; name: string; phone: string | null; locale: string }[]>;
  /** Клиенты, у которых этот номер — не основной: в «других телефонах» или в заказах (тот же человек под другим логином). */
  clientsByOtherPhones(phone: string): Promise<{ id: string }[]>;
  /** Завести клиента по телефону; existingId — логин с этим номером занят другим аккаунтом. */
  createClient(input: { name: string; phone: string; locale: "ru" | "kk"; assigneeId: string | null }): Promise<{ id: string } | { existingId: string | null }>;
  renameClient(id: string, name: string): Promise<void>;

  createDeal(input: { title: string; stageId: string | null; amount: number; clientId: string | null; contactName: string; contactPhone: string | null; assigneeId: string | null; agreedPlan: string | null }): Promise<{ id: string }>;
  editDeal(id: string, patch: { title?: string; amount?: number }): Promise<void>;
  moveDeal(id: string, stageId: string, lostReason: string | null): Promise<void>;
  assignDeal(id: string, userId: string | null): Promise<void>;
  linkDealClient(id: string, clientId: string): Promise<void>;
  /** Тариф договорённости из поля сделки Sauda (число книг уходит прямо в выдачу прав). */
  setAgreedPlan(id: string, plan: string): Promise<void>;

  /** Задача сделки (системная, без автора); id новой задачи мост находит сам (MyBooksRecords.newestTask). */
  createTask(input: { title: string; dealId: string; clientId: string | null; dueAt: Date | null; assigneeId: string | null }): Promise<void>;
  completeTask(id: string, result: string): Promise<void>;

  /** Платёж сделки, принятый в Sauda; повтор с тем же ключом — тот же платёж. */
  recordDealPayment(input: { dealId: string; clientId: string | null; amount: number; paidAt: Date; payForm: string | null; note: string; key: string }): Promise<{ id: string }>;
  /** Возврат по сделке, проведённый в Sauda. */
  recordDealRefund(input: { dealId: string; clientId: string | null; amount: number; paidAt: Date; note: string; key: string }): Promise<{ id: string }>;
  /** Платёж, отменённый в Sauda, — убрать из денег MyBooks. */
  removeDealPayment(id: string): Promise<void>;

  /** Попытка оплаты заказа счётом Sauda оплачена: подтвердить тем же путём, что ответ Kaspi. */
  orderPaid(externalId: string): Promise<"ok" | "unknown">;

  /** Права на книгу по оплаченной сделке (идемпотентно по сделке MyBooks). */
  issueRights(input: { dealId: string; userId: string; plan: string; books: number }): Promise<{ issued: number }>;
  /** Ссылка «задайте пароль» и логин клиента. */
  accessLink(userId: string, ttlMs: number): Promise<{ url: string; login: string }>;
  /** Кабинет клиента (куда он попадёт после входа). */
  clientUrl(locale: string): string;
  /** Тарифы MyBooks: id тарифа есть в прайсе. */
  isPlan(id: string): boolean;
}

/** Запись под пометкой origin='sauda' (одна транзакция): триггеры не ставят её в очередь отправки. */
export type AsSauda = <T>(fn: () => Promise<T>) => Promise<T>;
