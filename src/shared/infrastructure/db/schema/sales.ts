/** Продажи: воронки и этапы, сделки, платежи и чеки, история этапов, планы, сохранённые фильтры (модуль sales). */
import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { CustomFieldValues } from "@/shared/domain/customFields";
import type { DealSource } from "@/shared/domain/dealSources";
import type { StageMilestone } from "@/shared/domain/stageMilestones";
import type { AiProposalKind, AiProposalPayload, AiProposalStatus } from "@/shared/domain/aiProposals";
import { timestamps } from "./columns";
import { users } from "./identity";
import { orders } from "./ordering";
import { books } from "./authoring";
import { crmAutomations } from "./automation";

/** Воронка продаж: «Продажи», «Корпоративные», «Партнёры»… У каждой свои этапы. */
export const crmPipelines = pgTable("crm_pipelines", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  position: integer("position").notNull().default(0),
  ...timestamps,
});

/** Этапы воронки продаж. kind: open — в работе, won — успех, lost — отказ. */
export const crmStages = pgTable("crm_stages", {
  id: uuid("id").primaryKey().defaultRandom(),
  pipelineId: uuid("pipeline_id")
    .notNull()
    .references(() => crmPipelines.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  color: text("color").notNull().default("#9a8f86"),
  position: integer("position").notNull().default(0),
  kind: text("kind", { enum: ["open", "won", "lost"] }).notNull().default("open"),
  /** Событие на сайте, которое само переводит сделку на этот этап (только вперёд по воронке). */
  milestone: text("milestone").$type<StageMilestone>(),
  /** Колонка на доске свёрнута по умолчанию (сотрудник разворачивает её у себя; выбор помнит браузер). */
  collapsed: boolean("collapsed").notNull().default(false),
  /**
   * Задача при входе в этап: сделка пришла сюда без открытой задачи — ответственному ставится эта задача на срок
   * taskDays дней (0 — сегодня). null — этап задачу не ставит.
   */
  taskTitle: text("task_title"),
  taskDays: integer("task_days"),
  /** Подсказка менеджеру: что сделать на этапе (2–5 строк), видна в карточке сделки под этапами. */
  hint: text("hint").notNull().default(""),
  ...timestamps,
});

/** Сделка (лид): обращение, которое ведём до заказа. */
export const crmDeals = pgTable(
  "crm_deals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    number: serial("number").notNull(),
    title: text("title").notNull(),
    stageId: uuid("stage_id")
      .notNull()
      .references(() => crmStages.id),
    amount: integer("amount").notNull().default(0),
    /**
     * Ожидаемая сумма, пока бюджета нет: цена, которую назвали клиенту в переписке (ИИ, crm.aiPrice). Не договорённая
     * цена — лимит скидки, счёт и заказ её не берут; на доске и в прогнозе — «≈». null — не нашлась.
     */
    expectedAmount: integer("expected_amount"),
    /** Когда ИИ последний раз искал цену в переписке: следующий поиск — после нового нашего сообщения. */
    expectedCheckedAt: timestamp("expected_checked_at", { withTimezone: true }),
    clientId: uuid("client_id").references(() => users.id, { onDelete: "set null" }),
    contactName: text("contact_name").notNull().default(""),
    contactPhone: text("contact_phone"),
    contactEmail: text("contact_email"),
    source: text("source").$type<DealSource>().notNull().default("manual"),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    /** Кто продал: ответственный на момент передачи купившего клиента отделу сервиса. Выручка и отчёты — за ним (revenue_events). */
    sellerId: uuid("seller_id").references(() => users.id, { onDelete: "set null" }),
    /** Когда назначен нынешний ответственный: очередь круга (кому меньше за сегодня) и «нет ответа N минут». */
    assignedAt: timestamp("assigned_at", { withTimezone: true }),
    /** Кому круг уже отдавал эту заявку: при «нет ответа» она идёт следующему, а не по второму разу тем же. */
    routeTried: uuid("route_tried").array().notNull().default(sql`'{}'::uuid[]`),
    orderId: uuid("order_id").references(() => orders.id, { onDelete: "set null" }),
    lostReason: text("lost_reason"),
    /** «Неразобранное»: заявка с нового номера ждёт, пока менеджер её примет или отклонит. */
    unsorted: boolean("unsorted").notNull().default(false),
    extraPhones: text("extra_phones").array().notNull().default(sql`'{}'::text[]`),
    /** Откуда пришёл клиент: UTM-метки, реферер, короткая ссылка (из профиля на сайте или кода в первом сообщении). */
    utm: jsonb("utm").$type<Record<string, string>>(),
    /** Значения своих полей (crm_fields, entity = deal): { key: значение }. */
    customFields: jsonb("custom_fields").$type<CustomFieldValues>().notNull().default({}),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    /** Примечание сотрудников к сделке: свободный текст в карточке (не лента и не сообщение клиенту), до DEAL_NOTE_MAX знаков. */
    note: text("note").notNull().default(""),
    /** Тариф, о котором договорились с клиентом (договорная цена относится к нему): при заказе по договорённости тариф фиксирован. */
    agreedPlan: text("agreed_plan"),
    /** Что по договорённости бесплатно: giftwrap — подарочная упаковка, delivery — доставка (AgreementGift). */
    agreedGifts: text("agreed_gifts").array().notNull().default(sql`'{}'::text[]`),
    /** Экземпляров одной книги, которые покрывает сумма договорённости (тираж); сверх них — допэкземпляры по прайсу. 1 — обычная книга. */
    agreedCopies: integer("agreed_copies").notNull().default(1),
    /** Клиент оплатил сразу несколько книг: по сделке на каждую книгу, общий пакет — batch_id (batch_index с нуля, batch_size — сколько всего). */
    batchId: uuid("batch_id"),
    batchIndex: integer("batch_index"),
    batchSize: integer("batch_size"),
    /** Последнее AI-резюме сделки: ситуация, следующий шаг, «температура». */
    aiSummary: jsonb("ai_summary").$type<{ summary: string; nextStep: string; dueDays: number; temperature: "hot" | "warm" | "cold"; risks: string; at: string }>(),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    /** Правило автоматизации, которое создало сделку (повторная продажа): «создано / выиграно / сумма» в «Автоматизациях». */
    automationId: uuid("automation_id").references(() => crmAutomations.id, { onDelete: "set null" }),
    /**
     * Сколько покупок было у клиента до этой сделки (deals-24, contacts-15): выигранные сделки и оплаченные заказы без
     * сделки. Ставится при создании; больше нуля — «повторный клиент» на плитке, в карточке, у продажника и в аналитике.
     */
    repeatCount: integer("repeat_count").notNull().default(0),
    stageChangedAt: timestamp("stage_changed_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    /** Когда ИИ последний раз читал переписку сделки ради этапа (crm.aiStages): следующий разбор — после нового сообщения. */
    aiStageAt: timestamp("ai_stage_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    // Этап и смена этапа: сделки этапа, правило «Сделка без активности» — открытые этапы, где этап давно не менялся.
    index("crm_deals_stage_idx").on(t.stageId, t.stageChangedAt),
    index("crm_deals_assignee_idx").on(t.assigneeId),
    index("crm_deals_client_idx").on(t.clientId),
    // Сделка заказа: события заказа → правила CRM и задачи, карточка заказа.
    index("crm_deals_order_idx").on(t.orderId).where(sql`${t.orderId} is not null`),
    index("crm_deals_assigned_idx").on(t.assignedAt),
    // Выигранные сделки за период (вьюха revenue_events): правило «праздник» — кто покупал к празднику год назад.
    index("crm_deals_closed_idx").on(t.closedAt).where(sql`${t.closedAt} is not null`),
    // Статистика правил: сделки, созданные правилом.
    index("crm_deals_automation_idx").on(t.automationId).where(sql`${t.automationId} is not null`),
    // Правило «Приближается дата события»: сделки с «Датой события» (ГГГГ-ММ-ДД) в ближайшие N дней — диапазоном по тексту.
    index("crm_deals_event_date_idx")
      .on(sql`(${t.customFields}->>'event_date')`)
      .where(sql`(${t.customFields}->>'event_date') is not null`),
  ],
);

/**
 * Платежи по сделке, оформленной вручную (предоплата, доплата): деньги, которые менеджер принял помимо заказа на сайте.
 * Это единственный источник правды о таких деньгах: из него (вместе с оплаченными заказами) строится вьюха
 * revenue_events, а её читают обзор, аналитика, планы, карточка клиента и каналы.
 */
export const crmPayments = pgTable(
  "crm_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => crmDeals.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").references(() => users.id, { onDelete: "cascade" }),
    /** Сумма платежа, ₸ (больше нуля). */
    amount: integer("amount").notNull(),
    /** prepayment — первый платёж по сделке, payment — следующие, refund — возврат денег клиенту (в выручке со знаком минус). */
    kind: text("kind", { enum: ["prepayment", "payment", "refund"] }).notNull().default("payment"),
    /** Когда деньги получены (по нему платёж попадает в выручку по дням). */
    paidAt: timestamp("paid_at", { withTimezone: true }).notNull().defaultNow(),
    note: text("note").notNull().default(""),
    /** manual — принял сотрудник с чеком; kaspi, cloudpayments — онлайн по счёту из чата (чек — операция платёжной системы). */
    method: text("method", { enum: ["manual", "kaspi", "cloudpayments"] }).notNull().default("manual"),
    /** Операция платёжной системы: повтор той же операции — не новый платёж. */
    externalRef: text("external_ref"),
    /** Форма оплаты этого платежа (Kaspi Gold, Kaspi Рассрочка, Kaspi Red…): по ней — комиссия банка. Пусто — форма сделки. */
    payForm: text("pay_form"),
    /** Счёт из чата, которым оплачено (номер для показа — P<n>). */
    invoiceId: uuid("invoice_id"),
    /** Ключ отправки формы (uuid из браузера): повтор той же отправки после сбоя — тот же платёж, а не второй. */
    requestKey: text("request_key"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    /** Ручной платёж сверил руководитель (чек совпал с поступлением на счёт) — «Финансы». */
    reviewedById: uuid("reviewed_by_id").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("crm_payments_deal_idx").on(t.dealId),
    index("crm_payments_paid_idx").on(t.paidAt),
    uniqueIndex("crm_payments_external_idx").on(t.method, t.externalRef).where(sql`${t.externalRef} is not null`),
    uniqueIndex("crm_payments_request_key_idx").on(t.requestKey).where(sql`${t.requestKey} is not null`),
  ],
);

/**
 * Счёт из чата (модуль ordering): запрос оплаты по сделке со ссылкой /pay/<token>. Один открытый счёт на сделку.
 * Оплата записывается платежом сделки (crm_payments.invoice_id), клиент заводится оплатой.
 */
export const dealInvoices = pgTable(
  "deal_invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    number: serial("number").notNull(),
    token: text("token").notNull(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => crmDeals.id, { onDelete: "restrict" }),
    /** Диалог, из которого выставлен: туда уходят счёт и доступ в кабинет. */
    conversationId: uuid("conversation_id"),
    /** Номер WhatsApp-чата (цифры) — подтверждённый телефон плательщика: по нему находится или заводится аккаунт. */
    phone: text("phone"),
    clientName: text("client_name").notNull().default(""),
    locale: text("locale", { enum: ["ru", "kk", "ky", "uz", "en", "tr"] }).notNull().default("ru"),
    /** Откуда пришёл клиент (канал продаж) — в профиль заведённого клиента. */
    channel: text("channel").notNull().default(""),
    plan: text("plan").notNull(),
    /** Цена книги по договорённости на момент счёта. */
    agreedTotal: integer("agreed_total").notNull(),
    /** Сколько книг оплачивается счётом (по умолчанию одна): сумма договорённости — цена книги × количество. */
    booksCount: integer("books_count").notNull().default(1),
    /** Тираж договорённости на момент счёта: экземпляров одной книги за agreedTotal (1 — обычная книга). */
    copies: integer("copies").notNull().default(1),
    /** Что по договорённости бесплатно (как в сделке на момент счёта) — строкой в счёте и в сообщении клиенту. */
    gifts: text("gifts").array().notNull().default(sql`'{}'::text[]`),
    amount: integer("amount").notNull(),
    /** prepayment | remainder | full | custom — назначение в тексте счёта. */
    purpose: text("purpose", { enum: ["prepayment", "remainder", "full", "custom"] }).notNull(),
    status: text("status", { enum: ["pending_payment", "paid", "cancelled", "expired"] }).notNull().default("pending_payment"),
    paidMethod: text("paid_method"),
    paidRef: text("paid_ref"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    /** Клиент открыл ссылку на оплату (первый показ /pay не сотруднику и не сборщику превью) — deals-12. */
    viewedAt: timestamp("viewed_at", { withTimezone: true }),
    closedReason: text("closed_reason"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    issuedById: uuid("issued_by_id").references(() => users.id, { onDelete: "set null" }),
    /** Доступ в кабинет после оплаты: none | due | sent | failed | needs_manager | skipped. */
    accessStatus: text("access_status").notNull().default("none"),
    accessUserId: uuid("access_user_id").references(() => users.id, { onDelete: "set null" }),
    /** Сообщение с доступом в чате (статус доставки) и когда пытались выдать (захват прохода планировщика). */
    accessMessageId: uuid("access_message_id"),
    accessAttemptedAt: timestamp("access_attempted_at", { withTimezone: true }),
    /** Ключ формы выпуска: повторное нажатие не выпускает второй счёт. */
    issueKey: text("issue_key"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("deal_invoices_number_idx").on(t.number),
    uniqueIndex("deal_invoices_token_idx").on(t.token),
    index("deal_invoices_deal_idx").on(t.dealId),
    uniqueIndex("deal_invoices_open_idx").on(t.dealId).where(sql`${t.status} = 'pending_payment'`),
    uniqueIndex("deal_invoices_issue_key_idx").on(t.issueKey).where(sql`${t.issueKey} is not null`),
  ],
);

/**
 * Право на книгу (тарифы v2, docs/features/tariffs-v2.md §2): оплаченная возможность начать одну книгу на тарифе. Выдаёт
 * оплата счёта сделки (по праву на каждую книгу счёта), менеджер вручную, активация сертификата; legacy — перенос
 * договорённостей до тарифов v2. Мастер «Новая книга» тратит свободное право (book_id), без права книгу не начать.
 */
export const bookEntitlements = pgTable(
  "book_entitlements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    plan: text("plan").notNull(),
    source: text("source", { enum: ["invoice", "payment", "manager", "gift", "legacy"] }).notNull(),
    dealId: uuid("deal_id").references(() => crmDeals.id, { onDelete: "set null" }),
    invoiceId: uuid("invoice_id").references(() => dealInvoices.id, { onDelete: "set null" }),
    /** Какая по счёту книга счёта (с нуля): одна оплата не выдаёт права дважды. */
    invoiceIndex: integer("invoice_index"),
    /** Книга, начатая по праву; null — право свободно. */
    bookId: uuid("book_id").references(() => books.id, { onDelete: "set null" }),
    usedAt: timestamp("used_at", { withTimezone: true }),
    /** Сотрудник, выдавший право вручную; null — выдано автоматически. */
    issuedBy: uuid("issued_by").references(() => users.id, { onDelete: "set null" }),
    note: text("note").notNull().default(""),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("book_entitlements_user_idx").on(t.userId),
    index("book_entitlements_deal_idx").on(t.dealId),
    uniqueIndex("book_entitlements_book_idx").on(t.bookId).where(sql`${t.bookId} is not null`),
    uniqueIndex("book_entitlements_invoice_idx").on(t.invoiceId, t.invoiceIndex).where(sql`${t.invoiceId} is not null`),
  ],
);

/** Чеки об оплате (скриншот перевода, фото чека, PDF): файл лежит в хранилище, здесь — метаданные. */
export const crmReceipts = pgTable(
  "crm_receipts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => crmDeals.id, { onDelete: "cascade" }),
    /** Платёж, который подтверждает чек. */
    paymentId: uuid("payment_id").references(() => crmPayments.id, { onDelete: "set null" }),
    clientId: uuid("client_id").references(() => users.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull(),
    fileName: text("file_name").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    /** Сумма по чеку, ₸ (0 — не указана). Деньги считаются по платежам, а не по чекам. */
    amount: integer("amount").notNull().default(0),
    /** SHA-256 содержимого файла (hex): один и тот же чек не прикладывают ко второму платежу. */
    sha256: text("sha256"),
    uploadedById: uuid("uploaded_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_receipts_deal_idx").on(t.dealId), index("crm_receipts_sha_idx").on(t.sha256).where(sql`${t.sha256} is not null`)],
);

/** История смены этапов: основа честной воронки (конверсия этап → этап, время на этапе). */
export const crmStageHistory = pgTable(
  "crm_stage_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => crmDeals.id, { onDelete: "cascade" }),
    fromStageId: uuid("from_stage_id").references(() => crmStages.id, { onDelete: "set null" }),
    toStageId: uuid("to_stage_id")
      .notNull()
      .references(() => crmStages.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    /** Этап сменил ИИ по переписке (crm.aiStages): почему и по какому сообщению. */
    byAi: boolean("by_ai").notNull().default(false),
    aiReason: text("ai_reason"),
    messageId: uuid("message_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_stage_hist_deal_idx").on(t.dealId, t.createdAt), index("crm_stage_hist_to_idx").on(t.toStageId, t.createdAt)],
);

/**
 * История смены ответственных: «нить» сделки — кто продал и кто довёл клиента до готовой книги — не теряется, когда
 * сделку забирает отдел сервиса, возвращают продавцу при отмене заказа или она идёт по кругу.
 */
export const crmAssigneeHistory = pgTable(
  "crm_assignee_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => crmDeals.id, { onDelete: "cascade" }),
    fromAssigneeId: uuid("from_assignee_id").references(() => users.id, { onDelete: "set null" }),
    toAssigneeId: uuid("to_assignee_id").references(() => users.id, { onDelete: "set null" }),
    /** Причина: manual — назначили вручную, paid — передали отделу сервиса после оплаты, cancel — отмена заказа, route — круг, accept — заявка принята, automation — правило. */
    reason: text("reason").notNull(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    /** Этап сделки на момент смены — видно, где нить оборвалась или передалась. */
    stageId: uuid("stage_id").references(() => crmStages.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_assignee_hist_deal_idx").on(t.dealId, t.createdAt)],
);

/** Сохранённые фильтры списков (свои и общие для команды). */
export const crmSavedViews = pgTable(
  "crm_saved_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    entity: text("entity").notNull().default("deals"),
    name: text("name").notNull(),
    query: text("query").notNull(),
    shared: boolean("shared").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_views_user_idx").on(t.userId)],
);

/** План продаж сотрудника на месяц (YYYY-MM). */
export const crmPlans = pgTable(
  "crm_plans",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    amount: integer("amount").notNull().default(0),
    deals: integer("deals").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.month] })],
);

/**
 * Предложения ИИ по сделке, которые применяет человек одной кнопкой: сменить этап, отметить заказ выданным и т. п.
 * Уверенные и безопасные изменения ИИ делает сам (история с пометкой «ИИ»), сомнительные — сюда. Решённые остаются
 * для журнала (кто применил или отклонил).
 */
export const crmAiProposals = pgTable(
  "crm_ai_proposals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => crmDeals.id, { onDelete: "cascade" }),
    kind: text("kind").$type<AiProposalKind>().notNull(),
    payload: jsonb("payload").$type<AiProposalPayload>().notNull(),
    /** Почему — одной строкой для менеджера. */
    reason: text("reason").notNull(),
    /** Дословная цитата из переписки и сообщение, откуда она. */
    quote: text("quote"),
    messageId: uuid("message_id"),
    confidence: real("confidence").notNull().default(0),
    status: text("status").$type<AiProposalStatus>().notNull().default("pending"),
    decidedById: uuid("decided_by_id").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_ai_proposals_deal_idx").on(t.dealId, t.createdAt), index("crm_ai_proposals_pending_idx").on(t.createdAt).where(sql`${t.status} = 'pending'`)],
);
