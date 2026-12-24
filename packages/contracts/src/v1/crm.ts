/**
 * API v1 — CRM для сотрудников (приложение CRM): то, что раньше открывалось страницей сайта внутри приложения.
 * Права — как у страниц CRM (сервер зовёт те же действия: deals.edit, clients.edit, «только свои»). Отказ действия
 * (чужая запись, лимит скидки, заказ уже оформлен) — 400 с текстом для сотрудника в `error` и кодом `refused`.
 *
 * Значения своих полей — строками (как в форме сайта): дата YYYY-MM-DD, число — цифрами, флажок — "true"/"false",
 * пустая строка — поле не заполнено.
 */
import { z } from "zod";
import { iso, route, schemas, uuid, type RouteDef } from "./core";

export const Choice = z.object({ id: z.string(), label: z.string() }).register(schemas, { id: "Choice" });

/** Итог действия: текст для сотрудника («Сохранено», «Канал: Instagram»), null — без текста. */
export const Done = z.object({ ok: z.literal(true), message: z.string().nullable() }).register(schemas, { id: "Done" });

export const CustomField = z
  .object({
    key: z.string(),
    label: z.string(),
    /** text | number | date | select | checkbox */
    type: z.enum(["text", "number", "date", "select", "checkbox"]),
    /** Варианты у select. */
    options: z.array(z.string()),
    value: z.string(),
  })
  .register(schemas, { id: "CustomField" });

const fieldValues = z.record(z.string().max(60), z.string().max(500));
const tags = z.array(z.string().trim().toLowerCase().min(1).max(30)).max(20);
const phones = z.array(z.string().trim().min(1).max(40)).max(5);

// ─── Сделка ───────────────────────────────────────────────────────────────────────────────────────────────────────

export const PlanChoice = z.object({ id: z.string(), label: z.string(), price: z.number().int() }).register(schemas, { id: "PlanChoice" });

/** Форма правки сделки: поля, свои поля и договорённость (тариф и что бесплатно). */
export const DealForm = z
  .object({
    id: uuid,
    number: z.number().int(),
    title: z.string(),
    contactName: z.string(),
    /** Контакты: null — сотруднику их не видно (нет права «видеть контакты»), тогда их и не правят. */
    phone: z.string().nullable(),
    email: z.string().nullable(),
    extraPhones: z.array(z.string()),
    canEditContacts: z.boolean(),
    amount: z.number().int(),
    /** Лимит скидки сотрудника, % от прайса тарифа (сумма ниже — отказ); null — без лимита. */
    maxDiscountPercent: z.number().nullable(),
    source: z.string(),
    sources: z.array(Choice),
    tags: z.array(z.string()),
    /** Примечание к сделке — свободный текст сотрудников (правится в карточке сделки на сайте). */
    note: z.string(),
    fields: z.array(CustomField),
    /** Можно править: право deals.edit и сделка своя (или роль «все записи»). */
    canEdit: z.boolean(),
    /** Тариф договорённости; null — клиент выберет сам. */
    plan: z.string().nullable(),
    plans: z.array(PlanChoice),
    /** Бесплатно по договорённости (giftwrap, delivery) и что доступно выбранному тарифу. */
    gifts: z.array(z.string()),
    giftOptions: z.array(Choice),
    /** По сделке уже оформлен заказ: тариф и подарки не меняются. */
    agreementLocked: z.boolean(),
  })
  .register(schemas, { id: "DealForm" });

export const DealPatch = z
  .object({
    title: z.string().trim().min(2).max(200),
    contactName: z.string().trim().max(120),
    /** Контакты — только с правом их видеть; без него сервер оставит прежние. */
    phone: z.string().trim().max(40),
    email: z.string().trim().max(200),
    extraPhones: phones,
    amount: z.number().int().min(0).max(100_000_000),
    source: z.string().max(40),
    tags,
    /** Свои поля: ключ → значение строкой; не переданные — без изменений. */
    fields: fieldValues,
  })
  .partial()
  .strict()
  .register(schemas, { id: "DealPatch" });

/** Тарифы v2: права на книгу в карточке сделки (docs/features/tariffs-v2.md §7). */
const EntitlementLimits = z.object({ pages: z.number().int().nullable(), photos: z.number().int() });
export const DealBooks = z
  .object({
    clientId: z.string().nullable(),
    entitlements: z.array(
      z.object({
        id: z.string(),
        plan: z.string(),
        planName: z.string(),
        source: z.enum(["invoice", "payment", "manager", "gift", "legacy"]),
        note: z.string(),
        createdAt: z.string(),
        usedAt: z.string().nullable(),
        revokedAt: z.string().nullable(),
        limits: EntitlementLimits,
        /** Книга, начатая по праву: страницы с содержанием и фото — против лимитов. */
        book: z.object({ id: z.string(), title: z.string(), status: z.string(), theme: z.string(), pages: z.number().int(), photos: z.number().int() }).nullable(),
      }),
    ),
    /** Черновики клиента без тарифа — к ним можно привязать свободное право. */
    drafts: z.array(z.object({ id: z.string(), title: z.string() })),
    plans: z.array(z.object({ id: z.string(), name: z.string(), legacy: z.boolean(), hidden: z.boolean() })),
    /** Темы, на которые сотрудник переводит книгу, начатую не по той теме (своя книга — если она в тарифе). */
    themes: z.array(z.object({ id: z.string(), name: z.string(), kind: z.string(), recipient: z.enum(["required", "optional", "none"]) })),
  })
  .register(schemas, { id: "DealBooks" });
export const DealBooksIssueBody = z.object({ plan: z.string().max(40), count: z.number().int().min(1).max(20).default(1), note: z.string().max(500).default("") }).strict().register(schemas, { id: "DealBooksIssueBody" });
/** price — новая цена сделки (апсейл); нет — сдвигается на разницу прайсов. */
export const EntitlementPlanBody = z.object({ plan: z.string().max(40), price: z.number().int().min(0).max(100_000_000).nullish() }).strict().register(schemas, { id: "EntitlementPlanBody" });
export const EntitlementBookBody = z.object({ bookId: z.string().uuid() }).strict().register(schemas, { id: "EntitlementBookBody" });
const EntitlementParams = z.object({ entitlementId: z.string().uuid() });

export const DealPlanBody = z.object({ plan: z.string().max(40).nullable() }).strict().register(schemas, { id: "DealPlanBody" });
export const DealGiftsBody = z.object({ gifts: z.array(z.string().max(40)).max(10) }).strict().register(schemas, { id: "DealGiftsBody" });

// ─── Клиент ───────────────────────────────────────────────────────────────────────────────────────────────────────

export const ClientForm = z
  .object({
    id: uuid,
    name: z.string(),
    /** Основной номер (виден по праву контактов) и дополнительные, по которым его узнаём в звонках и WhatsApp. */
    phone: z.string().nullable(),
    extraPhones: z.array(z.string()),
    canEditPhones: z.boolean(),
    tags: z.array(z.string()),
    fields: z.array(CustomField),
    /** «Не писать первым»: бот не напоминает, правила не пишут. */
    noMarketing: z.boolean(),
    locale: z.string(),
    locales: z.array(Choice),
    /** Канал привлечения (откуда пришёл); null — не указан. */
    channel: z.string().nullable(),
    channels: z.array(Choice),
    managerId: uuid.nullable(),
    /** Кому можно отдать клиента (роль «только свои» — только себе). */
    managers: z.array(Choice),
    canEdit: z.boolean(),
  })
  .register(schemas, { id: "ClientForm" });

export const ClientPatch = z
  .object({
    extraPhones: phones,
    tags,
    fields: fieldValues,
    noMarketing: z.boolean(),
    locale: z.string().max(5),
    channel: z.string().max(40),
    managerId: uuid.nullable(),
  })
  .partial()
  .strict()
  .register(schemas, { id: "ClientPatch" });

// ─── Чат ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export const ChatBotBody = z.object({ run: z.boolean() }).strict().register(schemas, { id: "ChatBotBody" });

// ─── Заказ: деньги и доставка ────────────────────────────────────────────────────────────────────────────────────

export const OrderPayment = z
  .object({
    id: uuid,
    /** payment — оплата, refund — возврат. */
    kind: z.string(),
    amount: z.number().int(),
    /** Как заплатили: «Kaspi», «карта (CloudPayments)», «перевод или вручную». */
    method: z.string(),
    at: z.string(),
    note: z.string().nullable(),
    receipt: z.boolean(),
    /** Форма оплаты (Gold, рассрочка…). */
    payForm: z.string().nullable(),
    /** Кто записал и кто сверил с выпиской («Имя 24.11.2026»); null — не сверено. */
    by: z.string().nullable(),
    reviewed: z.string().nullable(),
    /** Отменён руководителем: причина; null — действует. */
    voidReason: z.string().nullable(),
    voided: z.boolean(),
  })
  .register(schemas, { id: "OrderPayment" });

/** Деньги и доставка заказа — как листы «Оплата», «Тариф и цена» и «Доставка» карточки заказа на сайте. */
export const OrderMoney = z
  .object({
    id: uuid,
    number: z.number().int(),
    status: z.string(),
    statusLabel: z.string(),
    statuses: z.array(Choice),
    printed: z.boolean(),
    trackingNumber: z.string().nullable(),
    /** К оплате, получено, можно вернуть (по отменённому — всё полученное, по живому — переплата). */
    amount: z.number().int(),
    received: z.number().int(),
    refundable: z.number().int(),
    /** Оплачен (paidAt), в печати с постоплатой, отменён. */
    settled: z.boolean(),
    postpay: z.boolean(),
    cancelled: z.boolean(),
    payments: z.array(OrderPayment),
    payForms: z.array(z.string()),
    plan: z.string(),
    plans: z.array(PlanChoice),
    /** Договорённая цена первого экземпляра (скидка без промокода); null — по прайсу. */
    agreed: z.number().int().nullable(),
    maxDiscountPercent: z.number().nullable(),
    /** Права: менять заказ, отменять платежи, сверять оплаты, менять тариф и цену, просить руководителя о цене оплаченного. */
    canEdit: z.boolean(),
    canVoid: z.boolean(),
    canReview: z.boolean(),
    canTerms: z.boolean(),
    canRequestReprice: z.boolean(),
  })
  .register(schemas, { id: "OrderMoney" });

/** Поля к чеку (multipart: файл — поле file): сумма ₸, день оплаты YYYY-MM-DD, примечание, форма оплаты, ключ повтора. */
const OrderPayQuery = z.object({
  amount: z.string().regex(/^\d{1,9}$/),
  paidAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  note: z.string().max(500).optional(),
  payForm: z.string().max(60).optional(),
  /** Ключ отправки формы (uuid): повтор после сбоя сети — тот же платёж. */
  requestKey: uuid,
});
const OrderRefundQuery = OrderPayQuery.omit({ paidAt: true, payForm: true });

export const ReasonBody = z.object({ reason: z.string().trim().min(3).max(500) }).strict().register(schemas, { id: "ReasonBody" });
export const OrderTermsBody = z
  .object({ plan: z.string().max(40), agreedTotal: z.number().int().min(1).max(100_000_000).nullable(), reason: z.string().trim().max(500).optional() })
  .strict()
  .register(schemas, { id: "OrderTermsBody" });
export const RepriceRequestBody = z.object({ price: z.number().int().min(1).max(100_000_000), reason: z.string().trim().min(3).max(500) }).strict().register(schemas, { id: "RepriceRequestBody" });
export const OrderDeliveryBody = z
  .object({ status: z.string().max(30), trackingNumber: z.string().trim().max(100).optional(), note: z.string().trim().max(1000).optional() })
  .strict()
  .register(schemas, { id: "OrderDeliveryBody" });

// ─── Новый клиент (со сделкой и предоплатой) ─────────────────────────────────────────────────────────────────────

/** Справочники формы «Новый клиент» — как страница /admin/clients/new. */
export const NewClientOptions = z
  .object({
    channels: z.array(Choice),
    locales: z.array(Choice),
    plans: z.array(PlanChoice),
    payForms: z.array(z.string()),
    stages: z.array(Choice),
    defaultStageId: z.string().nullable(),
    /** Кому можно отдать клиента; роль «только свои» — только себе. */
    managers: z.array(Choice),
    me: uuid,
    canAssign: z.boolean(),
    /** Можно сразу завести сделку (право deals.edit). */
    canDeal: z.boolean(),
    maxDiscountPercent: z.number().nullable(),
  })
  .register(schemas, { id: "NewClientOptions" });

export const NewClientDeal = z
  .object({
    recipient: z.string().trim().max(80).optional(),
    /** Срок YYYY-MM-DD. */
    deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    plan: z.string().max(40),
    count: z.number().int().min(1).max(20),
    /** Цена за одну книгу и предоплата за весь пакет, ₸. */
    agreed: z.number().int().min(0).max(100_000_000),
    prepaid: z.number().int().min(0).max(100_000_000),
    payForm: z.string().max(60).optional(),
    stageId: uuid.optional(),
    assigneeId: uuid.optional(),
    comment: z.string().trim().max(1000).optional(),
    gifts: z.array(z.enum(["giftwrap", "delivery"])).max(2).optional(),
  })
  .strict()
  .register(schemas, { id: "NewClientDeal" });

export const NewClientBody = z
  .object({
    name: z.string().trim().min(1).max(100),
    phone: z.string().trim().min(5).max(40),
    email: z.string().trim().max(200).optional(),
    city: z.string().trim().max(80).optional(),
    channel: z.string().max(40),
    locale: z.string().max(5).optional(),
    /** Пусто — сервер придумает пароль сам. */
    password: z.string().max(200).optional(),
    deal: NewClientDeal.optional(),
  })
  .strict()
  .register(schemas, { id: "NewClientBody" });

export const DealPartOut = z
  .object({ dealId: uuid, dealNumber: z.number().int(), agreed: z.number().int(), prepaid: z.number().int(), paymentId: z.string().nullable() })
  .register(schemas, { id: "DealPartOut" });

/** Итог: клиент, сделки пакета (чек предоплаты — к каждой, crmDealReceipt), доступ в кабинет (пароль показывается один раз). */
export const NewClientResult = z
  .object({
    clientId: uuid,
    clientName: z.string(),
    dealId: z.string().nullable(),
    dealNumber: z.number().int().nullable(),
    parts: z.array(DealPartOut),
    count: z.number().int(),
    loginText: z.string(),
    password: z.string(),
    loginUrl: z.string(),
    /** Готовое сообщение клиенту с доступом — отправить в WhatsApp. */
    message: z.string(),
    agreed: z.number().int(),
    prepaid: z.number().int(),
    remainder: z.number().int(),
    tasks: z.number().int(),
  })
  .register(schemas, { id: "NewClientResult" });

/** Чек к оплате сделки (multipart, поле file): сумма ₸ и платёж этой сделки (из NewClientResult.parts). */
const DealReceiptQuery = z.object({ amount: z.string().regex(/^\d{1,9}$/), paymentId: uuid.optional() });

// ─── Файлы заказа для типографии ─────────────────────────────────────────────────────────────────────────────────

export const OrderFileLink = z.object({ kind: z.string(), label: z.string(), url: z.string() }).register(schemas, { id: "OrderFileLink" });

/**
 * Файлы заказа: ссылки — маршруты файлов сайта (Bearer): готовый файл отдаётся сразу, несобранный собирается сайтом
 * (сначала ?prepare=1 — 204, когда готов; ход — progressUrl). Пересборка — тот же маршрут блока с ?prepare=1&regenerate=1:
 * вёрстка идёт процессом сайта, параметры печати и запись в журнал — как у кнопки «Перегенерировать файлы».
 */
/**
 * Согласование итогового макета клиентом: notRequired — не нужно (электронный тариф, заказ старше 27.11.2026), editing —
 * книга открыта для правок, pending — ждёт согласования (again — повторного, после правок), changed — книгу изменили после
 * согласования, approved — согласована эта версия (approvedAt). Печатные файлы и ZIP — только при notRequired/approved.
 */
export const OrderLayoutApproval = z
  .object({
    state: z.enum(["notRequired", "editing", "pending", "changed", "approved"]),
    again: z.boolean(),
    approvedAt: z.string().nullable(),
  })
  .register(schemas, { id: "OrderLayoutApproval" });

/** То же для сотрудника: почему печатные файлы закрыты (null — открыты) и страница заказа клиента — отправить ему вручную. */
export const StaffOrderLayoutApproval = OrderLayoutApproval.extend({
  blocked: z.string().nullable(),
  clientUrl: z.string(),
}).register(schemas, { id: "StaffOrderLayoutApproval" });

export const OrderFiles = z
  .object({
    canFiles: z.boolean(),
    /** Согласование макета клиентом: печатные файлы и пакет закрыты, пока layout.blocked не null. */
    layout: StaffOrderLayoutApproval,
    /** Параметры печати последней сборки; null — файлов ещё не собирали. */
    spec: z.object({ format: z.string(), pages: z.number().int(), spineMm: z.number(), coverWidthMm: z.number(), coverHeightMm: z.number(), generatedAt: z.string() }).nullable(),
    files: z.array(OrderFileLink),
    /** Всё одним архивом. */
    packageUrl: z.string().nullable(),
    progressUrl: z.string(),
    /** Книга закрыта для правок клиента (после заказа); canLock — можно открыть/закрыть. */
    bookLocked: z.boolean(),
    canLock: z.boolean(),
    /** Можно пересобрать файлы (orders.files). */
    canRegenerate: z.boolean(),
  })
  .register(schemas, { id: "OrderFiles" });

// ─── Получатель и доставка заказа ────────────────────────────────────────────────────────────────────────────────

const DELIVERY_METHODS = ["pickup", "courier", "post", "postomat", "abroad"] as const;

/** Контакты и доставка заказа для правки — как форма «Изменить контакты и доставку» карточки заказа. */
export const OrderDetailsForm = z
  .object({
    /** Можно править (orders.edit и контакты не скрыты ролью). */
    canEdit: z.boolean(),
    contactName: z.string(),
    contactPhone: z.string(),
    contactEmail: z.string(),
    deliveryMethod: z.enum(DELIVERY_METHODS).nullable(),
    deliveryMethods: z.array(Choice),
    country: z.string().nullable(),
    city: z.string().nullable(),
    address: z.string().nullable(),
    postalCode: z.string().nullable(),
    /** Желаемая дата, YYYY-MM-DD. */
    desiredDate: z.string().nullable(),
    giftNote: z.string().nullable(),
  })
  .register(schemas, { id: "OrderDetailsForm" });

const optText = (max: number) => z.string().trim().max(max).nullable().optional();

export const OrderDetailsBody = z
  .object({
    contactName: z.string().trim().min(1, "Укажите имя").max(100),
    contactPhone: z.string().trim().min(5, "Укажите телефон").max(30),
    contactEmail: z.string().trim().toLowerCase().email("Проверьте e-mail"),
    deliveryMethod: z.enum(DELIVERY_METHODS).nullable().optional(),
    country: optText(60),
    city: optText(100),
    address: optText(300),
    postalCode: optText(20),
    desiredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    giftNote: optText(500),
  })
  .strict()
  .register(schemas, { id: "OrderDetailsBody" });

/** Связанное с заказом (как меню «Ещё» карточки заказа) и внутренняя заметка. */
export const OrderLinks = z
  .object({
    clientId: uuid.nullable(),
    dealId: uuid.nullable(),
    dealNumber: z.number().int().nullable(),
    chatId: uuid.nullable(),
    bookId: uuid,
    adminNote: z.string(),
    canNote: z.boolean(),
    /** Упаковочный лист (печатная книга) — страница печати сайта. */
    printUrl: z.string().nullable(),
  })
  .register(schemas, { id: "OrderLinks" });

export const OrderNoteBody = z.object({ note: z.string().max(2000) }).strict().register(schemas, { id: "OrderNoteBody" });

export const BookLockBody = z.object({ locked: z.boolean() }).strict().register(schemas, { id: "BookLockBody" });

// ─── Обращения ───────────────────────────────────────────────────────────────────────────────────────────────────

export const SupportRow = z
  .object({
    id: uuid,
    number: z.number().int(),
    status: z.string(),
    statusLabel: z.string(),
    kindLabel: z.string(),
    urgent: z.boolean(),
    /** Первая строка сути от AI или описание. */
    text: z.string(),
    reporter: z.string(),
    attachments: z.number().int(),
    createdAt: z.string(),
  })
  .register(schemas, { id: "SupportRow" });

export const SupportList = z
  .object({
    tickets: z.array(SupportRow),
    /** Счётчики по статусам (new, in_progress, waiting, done, rejected). */
    counts: z.record(z.string(), z.number().int()),
    statuses: z.array(Choice),
    /** Видит и ведёт все обращения (право «Настройки CRM»); иначе — только свои. */
    canManage: z.boolean(),
  })
  .register(schemas, { id: "SupportList" });

export const SupportFile = z
  .object({ id: z.string(), name: z.string(), kind: z.string(), size: z.number().int(), url: z.string(), transcript: z.string().nullable(), transcriptError: z.string().nullable() })
  .register(schemas, { id: "SupportFile" });

export const SupportTicketView = z
  .object({
    id: uuid,
    number: z.number().int(),
    status: z.string(),
    statusLabel: z.string(),
    statuses: z.array(Choice),
    kindLabel: z.string(),
    urgent: z.boolean(),
    summary: z.string(),
    description: z.string(),
    place: z.string(),
    expected: z.string(),
    reporter: z.string(),
    createdAt: z.string(),
    files: z.array(SupportFile),
    /** Переписка клиента, приложенная к обращению; chatId — открыть чат. */
    chatId: z.string().nullable(),
    chat: z.array(z.object({ id: z.string(), inbound: z.boolean(), text: z.string(), at: z.string() })),
    resolution: z.string(),
    devNote: z.string(),
    commits: z.array(z.object({ sha: z.string(), subject: z.string(), at: z.string() })),
    history: z.array(z.object({ at: z.string(), by: z.string(), text: z.string() })),
    notifiedAt: z.string().nullable(),
    notifyError: z.string().nullable(),
    canManage: z.boolean(),
  })
  .register(schemas, { id: "SupportTicketView" });

export const SupportUpdateBody = z
  .object({ status: z.string().max(20), resolution: z.string().max(4000), devNote: z.string().max(10_000), notify: z.boolean() })
  .strict()
  .register(schemas, { id: "SupportUpdateBody" });

// ─── Маршруты ─────────────────────────────────────────────────────────────────────────────────────────────────────

const DealParams = z.object({ dealId: uuid });

// ─── Сделка: клиент, дубли, прошлые сделки, воронка, удаление ───────────────────────────────────────────────────

export const DealLinkRow = z.object({ id: uuid, number: z.number().int(), title: z.string(), stage: z.string(), amount: z.number().int(), dateLabel: z.string() }).register(schemas, { id: "DealLinkRow" });

export const DealExtras = z
  .object({
    clientId: uuid.nullable(),
    /** Клиент сайта с тем же телефоном — можно привязать одной кнопкой. */
    suggested: z.object({ id: uuid, name: z.string() }).nullable(),
    /** Завести аккаунт клиента из сделки (телефон берётся из сделки). */
    canCreateClient: z.boolean(),
    canLink: z.boolean(),
    channels: z.array(Choice),
    /** Открытые сделки того же контакта — слить в эту. */
    duplicates: z.array(DealLinkRow),
    canMerge: z.boolean(),
    past: z.array(DealLinkRow),
    pipelines: z.array(Choice),
    pipelineId: z.string(),
    canMovePipeline: z.boolean(),
    canDelete: z.boolean(),
  })
  .register(schemas, { id: "DealExtras" });

export const DealClientBody = z
  .object({ name: z.string().trim().min(1).max(100), email: z.string().trim().max(200).default(""), locale: z.enum(["ru", "kk", "ky", "uz", "en", "tr"]).default("ru"), channel: z.string().max(40) })
  .strict()
  .register(schemas, { id: "DealClientBody" });

export const DealClientCreated = z.object({ clientId: uuid, login: z.string(), password: z.string(), message: z.string() }).register(schemas, { id: "DealClientCreated" });
export const DealLinkBody = z.object({ clientId: uuid.nullable() }).strict().register(schemas, { id: "DealLinkBody" });
export const DealMergeBody = z.object({ sourceId: uuid }).strict().register(schemas, { id: "DealMergeBody" });
export const DealPipelineBody = z.object({ pipelineId: uuid }).strict().register(schemas, { id: "DealPipelineBody" });
const ClientParams = z.object({ clientId: uuid });

// ─── Чат: «Почему так?» бота ───────────────────────────────────────────────────────────────────────────────────────

/** Строка следа хода AI-продажника (как «Почему так?» в чате CRM): подпись, строки, предупреждение. */
export const BotTraceRow = z.object({ label: z.string(), lines: z.array(z.string()), warn: z.boolean() }).register(schemas, { id: "BotTraceRow" });

/** След хода AI-продажника у конкретного ответа бота. */
export const BotTrace = z.object({ rows: z.array(BotTraceRow) }).register(schemas, { id: "BotTrace" });

/** Один ход бота в журнале диалога (в т.ч. когда бот промолчал или передал без ответа). */
export const BotTraceItem = z
  .object({
    id: uuid,
    at: iso,
    messageId: uuid.nullable(),
    /** Бот не отправил клиенту сообщение в этом ходе (промолчал, сбой или передал). */
    silent: z.boolean(),
    /** Краткий заголовок хода (например «ответить · предложение» или «промолчать»). */
    summary: z.string(),
    rows: z.array(BotTraceRow),
  })
  .register(schemas, { id: "BotTraceItem" });

/** Последние ходы бота в диалоге («Почему так?» для ответов и молчания). */
export const BotTraces = z.object({ items: z.array(BotTraceItem) }).register(schemas, { id: "BotTraces" });

/** Новый пароль клиента (потерял, не получил): прежние входы завершаются; пароль показывается один раз. */
export const ClientAccess = z.object({ login: z.string(), password: z.string(), message: z.string() }).register(schemas, { id: "ClientAccess" });
const OrderParams = z.object({ orderId: uuid });
const PaymentParams = z.object({ paymentId: uuid });
const TicketParams = z.object({ number: z.coerce.number().int().min(1) });

export const crmRoutes = {
  crmDealExtras: route({ method: "GET", path: "/api/v1/crm/deals/{dealId}/extras", auth: "staff", tag: "crm", summary: "Сделка: клиент, дубли, прошлые сделки контакта, воронки", params: DealParams, response: DealExtras }),
  crmDealClientCreate: route({ method: "POST", path: "/api/v1/crm/deals/{dealId}/client", auth: "staff", tag: "crm", summary: "Завести клиента из сделки (пароль — один раз)", params: DealParams, body: DealClientBody, response: DealClientCreated }),
  crmDealClientLink: route({ method: "PUT", path: "/api/v1/crm/deals/{dealId}/client", auth: "staff", tag: "crm", summary: "Привязать сделку к клиенту сайта или отвязать (null)", params: DealParams, body: DealLinkBody, response: Done }),
  crmDealMerge: route({ method: "POST", path: "/api/v1/crm/deals/{dealId}/merge", auth: "staff", tag: "crm", summary: "Слить дубль в эту сделку", params: DealParams, body: DealMergeBody, response: Done }),
  crmDealPipeline: route({ method: "PUT", path: "/api/v1/crm/deals/{dealId}/pipeline", auth: "staff", tag: "crm", summary: "Перенести сделку в другую воронку (на первый этап «в работе»)", params: DealParams, body: DealPipelineBody, response: Done }),
  crmDealDelete: route({ method: "DELETE", path: "/api/v1/crm/deals/{dealId}", auth: "staff", tag: "crm", summary: "Удалить сделку (с деньгами или счётом — нельзя)", params: DealParams, response: Done }),
  crmDealForm: route({ method: "GET", path: "/api/v1/crm/deals/{dealId}/form", auth: "staff", tag: "crm", summary: "Сделка для правки: поля, свои поля, договорённость", params: DealParams, response: DealForm }),
  crmDealUpdate: route({ method: "PATCH", path: "/api/v1/crm/deals/{dealId}", auth: "staff", tag: "crm", summary: "Правка сделки (только переданные поля)", params: DealParams, body: DealPatch, response: Done }),
  crmDealPlan: route({ method: "PUT", path: "/api/v1/crm/deals/{dealId}/plan", auth: "staff", tag: "crm", summary: "Тариф договорённости (null — клиент выберет сам)", params: DealParams, body: DealPlanBody, response: Done }),
  crmDealBooks: route({ method: "GET", path: "/api/v1/crm/deals/{dealId}/books", auth: "staff", tag: "crm", summary: "Права на книгу по сделке: тариф, книга и её объём против лимитов, черновики без тарифа", params: DealParams, response: DealBooks }),
  crmDealBooksIssue: route({ method: "POST", path: "/api/v1/crm/deals/{dealId}/books", auth: "staff", tag: "crm", summary: "Выдать права на книгу вручную (тариф, сколько книг, примечание)", params: DealParams, body: DealBooksIssueBody, response: Done }),
  crmEntitlementRevoke: route({ method: "POST", path: "/api/v1/crm/entitlements/{entitlementId}/revoke", auth: "staff", tag: "crm", summary: "Отозвать неиспользованное право на книгу", params: EntitlementParams, response: Done }),
  crmEntitlementPlan: route({ method: "PUT", path: "/api/v1/crm/entitlements/{entitlementId}/plan", auth: "staff", tag: "crm", summary: "Сменить тариф права и его книги (понижение — если книга укладывается в лимиты); тариф договорённости и цена сделки — вслед (price — своя цена)", params: EntitlementParams, body: EntitlementPlanBody, response: Done }),
  crmEntitlementBook: route({ method: "PUT", path: "/api/v1/crm/entitlements/{entitlementId}/book", auth: "staff", tag: "crm", summary: "Привязать свободное право к черновику клиента без тарифа", params: EntitlementParams, body: EntitlementBookBody, response: Done }),
  crmDealGifts: route({ method: "PUT", path: "/api/v1/crm/deals/{dealId}/gifts", auth: "staff", tag: "crm", summary: "Что бесплатно по договорённости", params: DealParams, body: DealGiftsBody, response: Done }),
  crmClientForm: route({ method: "GET", path: "/api/v1/crm/clients/{clientId}/form", auth: "staff", tag: "crm", summary: "Клиент для правки: номера, теги, свои поля, язык, канал, ответственный", params: ClientParams, response: ClientForm }),
  crmClientAccess: route({ method: "POST", path: "/api/v1/crm/clients/{clientId}/access", auth: "staff", tag: "crm", summary: "Выдать клиенту новый пароль в кабинет (прежние входы завершаются)", params: ClientParams, response: ClientAccess }),
  crmClientRemind: route({ method: "POST", path: "/api/v1/crm/clients/{clientId}/remind", auth: "staff", tag: "crm", summary: "Напомнить клиенту о книге (письмо или WhatsApp)", params: ClientParams, response: Done }),
  crmClientUpdate: route({ method: "PATCH", path: "/api/v1/crm/clients/{clientId}", auth: "staff", tag: "crm", summary: "Правка клиента (только переданные поля)", params: ClientParams, body: ClientPatch, response: Done }),
  crmChatBotTrace: route({ method: "GET", path: "/api/v1/crm/chats/{chatId}/messages/{messageId}/trace", auth: "staff", tag: "crm", summary: "«Почему так?» у ответа бота: что решила модель, что сделал код, уроки, токены", params: z.object({ chatId: uuid, messageId: uuid }), response: BotTrace }),
  crmChatBotTraces: route({ method: "GET", path: "/api/v1/crm/chats/{chatId}/bot/traces", auth: "staff", tag: "crm", summary: "Последние ходы бота в диалоге («Почему так?» для ответов и молчания)", params: z.object({ chatId: uuid }), response: BotTraces }),
  crmChatBot: route({ method: "POST", path: "/api/v1/crm/chats/{chatId}/bot", auth: "staff", tag: "crm", summary: "Запустить или остановить бота в диалоге", params: z.object({ chatId: uuid }), body: ChatBotBody, response: Done }),
  crmOrderMoney: route({ method: "GET", path: "/api/v1/crm/orders/{orderId}/money", auth: "staff", tag: "crm", summary: "Деньги и доставка заказа: платежи, к оплате, тариф и цена, статус и трек", params: OrderParams, response: OrderMoney }),
  crmOrderPay: route({ method: "POST", path: "/api/v1/crm/orders/{orderId}/payments", auth: "staff", tag: "crm", summary: "Принять оплату с чеком (multipart, поле file; сумма и дата — в query)", params: OrderParams, query: OrderPayQuery, files: { field: "file" }, response: Done }),
  crmOrderRefund: route({ method: "POST", path: "/api/v1/crm/orders/{orderId}/refunds", auth: "staff", tag: "crm", summary: "Вернуть деньги (чек возврата — по желанию, поле file); причина — note", params: OrderParams, query: OrderRefundQuery, files: { field: "file" }, response: Done }),
  crmOrderPaymentVoid: route({ method: "POST", path: "/api/v1/crm/orders/payments/{paymentId}/void", auth: "staff", tag: "crm", summary: "Отменить ошибочный платёж (руководитель, с причиной)", params: PaymentParams, body: ReasonBody, response: Done }),
  crmOrderPaymentReview: route({ method: "POST", path: "/api/v1/crm/orders/payments/{paymentId}/review", auth: "staff", tag: "crm", summary: "Отметить оплату сверенной с выпиской (руководитель)", params: PaymentParams, response: Done }),
  crmOrderPostpay: route({ method: "POST", path: "/api/v1/crm/orders/{orderId}/postpay", auth: "staff", tag: "crm", summary: "Неоплаченный заказ — в печать с постоплатой (о чём договорились)", params: OrderParams, body: ReasonBody, response: Done }),
  crmOrderTerms: route({ method: "PUT", path: "/api/v1/crm/orders/{orderId}/terms", auth: "staff", tag: "crm", summary: "Тариф и договорённая цена (оплаченный — с правом и причиной)", params: OrderParams, body: OrderTermsBody, response: Done }),
  crmOrderRepriceRequest: route({ method: "POST", path: "/api/v1/crm/orders/{orderId}/reprice-request", auth: "staff", tag: "crm", summary: "Попросить руководителя изменить цену оплаченного заказа", params: OrderParams, body: RepriceRequestBody, response: Done }),
  crmOrderDelivery: route({ method: "PATCH", path: "/api/v1/crm/orders/{orderId}/delivery", auth: "staff", tag: "crm", summary: "Статус и трек-номер заказа (клиент получит сообщение, как с сайта)", params: OrderParams, body: OrderDeliveryBody, response: Done }),
  crmClientNewOptions: route({ method: "GET", path: "/api/v1/crm/clients/new", auth: "staff", tag: "crm", summary: "Справочники формы «Новый клиент»: каналы, тарифы, формы оплаты, этапы, ответственные", response: NewClientOptions }),
  crmClientCreate: route({ method: "POST", path: "/api/v1/crm/clients", auth: "staff", tag: "crm", summary: "Завести клиента с доступом в кабинет, сделкой и предоплатой (как форма «Новый клиент»)", body: NewClientBody, response: NewClientResult }),
  crmDealReceipt: route({ method: "POST", path: "/api/v1/crm/deals/{dealId}/receipts", auth: "staff", tag: "crm", summary: "Чек к оплате сделки (multipart, поле file; сумма и платёж — в query)", params: DealParams, query: DealReceiptQuery, files: { field: "file" }, response: Done }),
  crmOrderFiles: route({ method: "GET", path: "/api/v1/crm/orders/{orderId}/files", auth: "staff", tag: "crm", summary: "Файлы для типографии: параметры печати и ссылки на файлы", params: OrderParams, response: OrderFiles }),
  crmOrderDetails: route({ method: "GET", path: "/api/v1/crm/orders/{orderId}/details", auth: "staff", tag: "crm", summary: "Получатель, контакты и доставка заказа для правки", params: OrderParams, response: OrderDetailsForm }),
  crmOrderDetailsUpdate: route({ method: "PUT", path: "/api/v1/crm/orders/{orderId}/details", auth: "staff", tag: "crm", summary: "Изменить получателя, контакты и доставку (как форма карточки заказа)", params: OrderParams, body: OrderDetailsBody, response: Done }),
  crmOrderLinks: route({ method: "GET", path: "/api/v1/crm/orders/{orderId}/links", auth: "staff", tag: "crm", summary: "Клиент, сделка, чат заказа и внутренняя заметка", params: OrderParams, response: OrderLinks }),
  crmOrderNote: route({ method: "PUT", path: "/api/v1/crm/orders/{orderId}/note", auth: "staff", tag: "crm", summary: "Внутренняя заметка к заказу (клиент её не видит)", params: OrderParams, body: OrderNoteBody, response: Done }),
  crmOrderBookLock: route({ method: "POST", path: "/api/v1/crm/orders/{orderId}/book-lock", auth: "staff", tag: "crm", summary: "Открыть книгу заказа для правок клиентом или закрыть", params: OrderParams, body: BookLockBody, response: Done }),
  crmSupportList: route({ method: "GET", path: "/api/v1/crm/support", auth: "staff", tag: "crm", summary: "Обращения: открытые, по статусу, поиск (руководитель — все, остальные — свои)", query: z.object({ status: z.string().max(20).optional(), q: z.string().max(100).optional() }), response: SupportList }),
  crmSupportTicket: route({ method: "GET", path: "/api/v1/crm/support/{number}", auth: "staff", tag: "crm", summary: "Обращение: суть, описание, вложения с расшифровками, переписка, решение, история", params: TicketParams, response: SupportTicketView }),
  crmSupportUpdate: route({ method: "PATCH", path: "/api/v1/crm/support/{number}", auth: "staff", tag: "crm", summary: "Статус, что сделали, заметка; notify — написать автору в WhatsApp", params: TicketParams, body: SupportUpdateBody, response: Done }),
  crmSupportNotify: route({ method: "POST", path: "/api/v1/crm/support/{number}/notify", auth: "staff", tag: "crm", summary: "Написать автору обращения сейчас: номер, статус и что сделали", params: TicketParams, response: Done }),
} as const satisfies Record<string, RouteDef>;
