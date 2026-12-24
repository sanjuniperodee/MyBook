/**
 * Коммерческие настройки проекта: бренд, контакты, цены, доставка.
 * Всё, что обычно меняет владелец бизнеса, собрано здесь.
 */

import { AGREEMENT_GIFTS, readGifts, type AgreementGift } from "@/shared/domain/agreementGifts";
import { formatPhone, normalizePhone } from "@/shared/domain/phone";
import { DEFAULT_FREE_MINUTES, MAX_FREE_MINUTES, MAX_PACK_MINUTES } from "@/lib/book/answer-files";
import { locales, type Locale } from "@/i18n/config";
import type { BookKind } from "@/lib/content/kinds";
import { MAX_PHOTOS, MAX_PHOTOS_CEILING } from "@/shared/domain/photos";

export const site = {
  name: "MyBooks",
  currency: "KZT",
  currencySign: "₸",
  contacts: {
    email: "hello@mybook.kz",
    /** Телефон и WhatsApp магазина — из «Реквизитов продавца» в админке (applySeller), пока не заданы — заводские ниже. */
    get phone() {
      return formatPhone(seller().phone);
    },
    get whatsapp() {
      return `https://wa.me/${seller().whatsapp}`;
    },
    telegram: "https://t.me/mybook_support",
    instagram: "https://instagram.com/mybook",
  },
  /** Реквизиты для оферты, футера и упаковочного листа — из «Реквизитов продавца» в админке. Адрес на двух языках — в словарях. */
  company: {
    get legalName() {
      return seller().legalName;
    },
    get bin() {
      return seller().bin;
    },
  },
  /** Отзывы на лендинге. Секция скрыта, пока список пуст — добавляйте только реальные отзывы клиентов. */
  testimonials: [] as { name: string; text: string; occasion?: string }[],
};

/*
 * Тексты тарифов, доставки, допов и реквизиты перевода живут в словарях (src/i18n/messages/<язык>/common.ts):
 * здесь только цифры, чтобы цена не могла разойтись между языками.
 */

/**
 * Тарифы v2 (docs/features/tariffs-v2.md): standard, basic, premium — уровни сервиса, тариф живёт у книги с её создания.
 * hardcover и digital — прежние тарифы-форматы (legacy): старые заказы, книги и договорённости читаются по ним как раньше.
 */
export type PlanId = string;
/** Тарифы, заведённые в коде (заводские). Остальные владелец создаёт в «Ценах и тарифах» (customPlans). */
export type BuiltinPlanId = "standard" | "basic" | "premium" | "hardcover" | "digital";
export const BUILTIN_PLAN_IDS: readonly BuiltinPlanId[] = ["digital", "hardcover", "standard", "basic", "premium"];
export type DeliveryId = "pickup" | "courier" | "post" | "postomat" | "abroad";
export type AddonId = "express" | "giftwrap";

export interface Plan {
  id: PlanId;
  price: number;
  /** Цена каждого дополнительного экземпляра (для печатных тарифов). */
  extraCopyPrice?: number;
  printed: boolean;
  /** Выделить на витрине («Популярный выбор»). */
  featured?: boolean;
  /** Не продаётся: нет на витрине, в оформлении, сертификатах, SEO и ответах помощника. Старые заказы с таким тарифом читаются как раньше. */
  hidden?: boolean;
  /** Прежний тариф-формат (до тарифов v2): без ограничений, только для старых книг, заказов и договорённостей. */
  legacy?: boolean;
  /** Зачёркнутая цена на витрине; нет — не показывается. */
  compareAtPrice?: number;
  /** Предоплата, с которой начинают (счёт менеджера); 0 — без предоплаты. */
  prepayment: number;
  /** Платёж в месяц в рассрочку 0-0-12 (называет Kaspi, у него своя наценка — не вычисляется из цены); нет — не показывается. */
  installmentMonthly?: number;
  /** Экземпляров одной книги в цене тарифа (Премиум — 2: второй в подарок); сверх них — по extraCopyPrice. */
  includedCopies: number;
  /** Что даёт тариф книге: лимиты и функции (shared/domain/entitlements.ts). */
  limits: PlanLimits;
  features: PlanFeatures;
  /** Порядок на витрине и в списках (меньше — раньше). */
  position: number;
  /** Название, значок, вступление и описание тарифа по языкам; нет — из словарей (у заводских) или id. */
  texts?: Partial<Record<Locale, PlanTexts>>;
  /** Тариф создан в «Ценах и тарифах», а не в коде. */
  custom?: boolean;
}

/** Тексты тарифа на одном языке (витрина, оформление, CRM). Пусто — берётся из словаря заводского тарифа. */
export interface PlanTexts {
  name?: string;
  /** Метка на карточке («Популярный», «Топ»). */
  badge?: string;
  /** Жирное начало описания на карточке («Расскажите — мы напишем.»). */
  lead?: string;
  /** Описание на карточке витрины: кому подходит. */
  intro?: string;
}

/** Лимиты книги на тарифе. pages — страницы с содержанием (главы, ответы, фото), null — без лимита. */
export interface PlanLimits {
  pages: number | null;
  photos: number;
}

/** Функции тарифа — что в него входит. Владелец меняет каждую в «Ценах и тарифах» (заводские значения — ниже). */
export interface PlanFeatures {
  /** Какие книги можно начать: по шаблонным вопросам (gift, autobiography) и своя книга (blank). */
  kinds: readonly BookKind[];
  /** ИИ-помощник по тексту в редакторе (удлинить, сократить, помочь написать). */
  aiWriter: boolean;
  /** Личный менеджер ведёт клиента и помогает с книгой; нет — общий: присылает готовый PDF и ведёт заказ. */
  personalManager: boolean;
  /** Свои видео и аудио по QR-коду в книге. */
  qr: boolean;
  /** Редактор пишет книгу за клиента по его рассказу (голосовые). */
  ghostwriting: boolean;
  /** Подарочная коробка входит в цену (доп «Подарочная упаковка» тогда не продаётся). */
  giftBox: boolean;
  /** Электронная версия (PDF) входит в тариф. */
  digitalCopy: boolean;
  /** К заказу можно добавить экспресс-печать (доп). */
  express: boolean;
}

/** Ключи переключаемых функций тарифа (без видов книг) — для админки и проверок. */
export const PLAN_FEATURE_FLAGS = ["aiWriter", "personalManager", "qr", "ghostwriting", "giftBox", "digitalCopy", "express"] as const satisfies readonly (keyof PlanFeatures)[];
export type PlanFeatureFlag = (typeof PLAN_FEATURE_FLAGS)[number];
export const PLAN_BOOK_KINDS: readonly BookKind[] = ["gift", "autobiography", "blank"];

export interface DeliveryOption {
  id: DeliveryId;
  price: number;
  /** Максимальный срок доставки, дней — для расчёта «успеть к дате». */
  maxDays: number;
  /**
   * Стоимость рассчитывается индивидуально (курьер, по Казахстану, другая страна): зависит от города и перевозчика
   * (СДЭК, Казпочта, InDriver), в сумму заказа не входит, цены в админке нет — её называет менеджер.
   */
  quoted?: boolean;
}

/** Дополнения к печатному заказу. hiddenFor — тарифы, где доп не продаётся (вычисляется из состава тарифа: коробка входит, экспресса нет). */
export interface Addon {
  id: AddonId;
  price: number;
  hiddenFor: PlanId[];
  /** Снят с продажи в админке: клиенты его не видят и выбрать не могут. */
  hidden?: boolean;
}

/*
 * Цены и тарифы, как они заданы в коде, — «заводские». Владелец меняет их в админке («Цены и тарифы»): значения хранятся
 * в настройках (crm_settings, ключ catalog.overrides) и накладываются поверх. Читайте цены только через функции ниже
 * (getPlans, getAddons…), а не из этих констант: так изменения из админки подхватываются без перезапуска.
 */
const TEMPLATE_KINDS: readonly BookKind[] = ["gift", "autobiography"];
const ALL_KINDS: readonly BookKind[] = ["gift", "autobiography", "blank"];
/** Без ограничений — как было до тарифов v2: у legacy-тарифов и у книг без тарифа. */
export const UNLIMITED_LIMITS: PlanLimits = { pages: null, photos: MAX_PHOTOS };
export const LEGACY_FEATURES: PlanFeatures = { kinds: ALL_KINDS, aiWriter: true, personalManager: true, qr: true, ghostwriting: false, giftBox: false, digitalCopy: true, express: true };

/*
 * Новые тарифы заведены скрытыми: продажи по ним открывает владелец в «Ценах и тарифах» (галочка «Продаётся»), тогда же
 * скрывает hardcover и digital. Электронная версия входит во все новые тарифы, подарочная коробка — тоже (доп giftwrap им не нужен).
 */
const defaultPlans: readonly Plan[] = [
  {
    id: "digital",
    price: 9900,
    printed: false,
    legacy: true,
    prepayment: 0,
    includedCopies: 1,
    limits: UNLIMITED_LIMITS,
    features: { ...LEGACY_FEATURES, express: false },
    position: 80,
  },
  {
    id: "hardcover",
    price: 30000,
    extraCopyPrice: 17900,
    printed: true,
    featured: true,
    legacy: true,
    prepayment: 10000,
    includedCopies: 1,
    limits: UNLIMITED_LIMITS,
    features: LEGACY_FEATURES,
    position: 90,
  },
  {
    id: "standard",
    price: 30900,
    extraCopyPrice: 19000,
    printed: true,
    hidden: true,
    prepayment: 10000,
    installmentMonthly: 3000,
    includedCopies: 1,
    limits: { pages: 40, photos: 20 },
    features: { kinds: TEMPLATE_KINDS, aiWriter: false, personalManager: false, qr: false, ghostwriting: false, giftBox: true, digitalCopy: true, express: true },
    position: 10,
  },
  {
    id: "basic",
    price: 34900,
    extraCopyPrice: 19000,
    printed: true,
    featured: true,
    hidden: true,
    prepayment: 10000,
    installmentMonthly: 3420,
    includedCopies: 1,
    limits: { pages: 120, photos: 60 },
    features: { kinds: TEMPLATE_KINDS, aiWriter: true, personalManager: true, qr: false, ghostwriting: false, giftBox: true, digitalCopy: true, express: true },
    position: 20,
  },
  {
    id: "premium",
    price: 49900,
    compareAtPrice: 59900,
    extraCopyPrice: 19000,
    printed: true,
    hidden: true,
    prepayment: 20000,
    installmentMonthly: 4920,
    includedCopies: 2,
    limits: { pages: null, photos: MAX_PHOTOS },
    features: { kinds: ALL_KINDS, aiWriter: true, personalManager: true, qr: true, ghostwriting: true, giftBox: true, digitalCopy: true, express: false },
    position: 30,
  },
];

// Доставка — не константа (InDriver может выйти дороже): пока расценки не проверены, её стоимость считает менеджер.
const defaultDelivery: readonly DeliveryOption[] = [
  { id: "courier", price: 0, maxDays: 2, quoted: true },
  { id: "post", price: 0, maxDays: 7, quoted: true },
  { id: "postomat", price: 0, maxDays: 7, quoted: true },
  { id: "pickup", price: 0, maxDays: 0 },
  { id: "abroad", price: 0, maxDays: 21, quoted: true },
];

// hiddenFor заполняет build() по составу тарифов: «упаковка» — где коробка не входит, «экспресс» — где он разрешён.
const defaultAddons: readonly Addon[] = [
  { id: "express", price: 5000, hiddenFor: [] },
  { id: "giftwrap", price: 5000, hiddenFor: [] },
];

/** Продаётся ли доп на тарифе (по его составу): только к печатной книге; упаковка — если коробка не входит. */
function addonAllowed(plan: Plan, addon: AddonId): boolean {
  if (!plan.printed) return false;
  return addon === "giftwrap" ? !plan.features.giftBox : plan.features.express;
}

/**
 * Пакеты запросов к ИИ-дизайнеру сверх 5 бесплатных на клиента. Купленные запросы не сгорают. Сетка: чем больше пакет, тем
 * дешевле запрос (99 → 83 → 60 ₸); цену, число запросов и продажу пакета владелец меняет в «Ценах и тарифах».
 */
export type AiPackId = "small" | "medium" | "large";
export interface AiPack {
  id: AiPackId;
  requests: number;
  price: number;
  /** Выделить в предложении («выгоднее всего»). */
  featured?: boolean;
  hidden?: boolean;
}
const defaultAiPacks: readonly AiPack[] = [
  { id: "small", requests: 10, price: 990 },
  { id: "medium", requests: 30, price: 2490, featured: true },
  { id: "large", requests: 100, price: 5990 },
];
export const MAX_AI_PACK_REQUESTS = 1000;

/**
 * Свои видео и аудио к ответам (lib/book/answer-files.ts): бесплатные минуты на книгу и пакеты минут сверх них. Пока пакеты
 * не продаются (hidden), сверх бесплатных загрузить нельзя, а клиент не видит ни цен, ни предложений купить. Пакет
 * включает владелец галочкой «Продаётся» в «Ценах и тарифах»; купленные минуты добавляются книге и не сгорают.
 */
export type MediaPackId = "small" | "medium" | "large";
export interface MediaPack {
  id: MediaPackId;
  minutes: number;
  price: number;
  featured?: boolean;
  hidden?: boolean;
}
const defaultMediaPacks: readonly MediaPack[] = [
  { id: "small", minutes: 30, price: 1990, hidden: true },
  { id: "medium", minutes: 60, price: 2990, featured: true, hidden: true },
  { id: "large", minutes: 180, price: 6990, hidden: true },
];

/** Доставка в другую страну: нужны страна и индекс, стоимость всегда считает менеджер. */
export const isAbroadDelivery = (id: string | null | undefined): boolean => id === "abroad";

/** Что владелец поменял в админке: только цены и видимость тарифов, остальное (сроки, состав) — в коде и словарях. */
export interface CatalogOverrides {
  plans?: Partial<Record<PlanId, PlanOverride>>;
  /** Тарифы, созданные в «Ценах и тарифах», — целиком (не больше MAX_CUSTOM_PLANS). */
  customPlans?: Plan[];
  addons?: Partial<Record<AddonId, { price?: number; hidden?: boolean }>>;
  /**
   * Цена доставки. У способов «по расчёту» (курьер, по Казахстану) цена действует только с fixed: true — её владелец
   * вписал сам в «Ценах и тарифах»; старые сохранённые цены без отметки не возвращают фиксированную доставку.
   */
  delivery?: Partial<Record<DeliveryId, { price?: number; fixed?: boolean }>>;
  aiPacks?: Partial<Record<AiPackId, { price?: number; requests?: number; hidden?: boolean }>>;
  mediaPacks?: Partial<Record<MediaPackId, { price?: number; minutes?: number; hidden?: boolean }>>;
  /** Бесплатные минуты своих видео и аудио на книгу. */
  mediaFree?: { minutes?: number };
}

/**
 * Что владелец меняет у заводского тарифа: цены, предоплату, рассрочку, лимиты, состав, тексты, порядок и продажу.
 * compareAtPrice 0 — без зачёркнутой цены. У прежних тарифов (legacy) — только цены, продажа, тексты и порядок.
 */
export interface PlanOverride {
  price?: number;
  extraCopyPrice?: number;
  hidden?: boolean;
  featured?: boolean;
  compareAtPrice?: number;
  prepayment?: number;
  installmentMonthly?: number;
  includedCopies?: number;
  /** Лимит страниц с содержанием; 0 — без лимита. */
  pages?: number;
  photos?: number;
  features?: Partial<PlanFeatures>;
  texts?: Partial<Record<Locale, PlanTexts>>;
  position?: number;
}

/** Больше тарифов, созданных в админке, не бывает. */
export const MAX_CUSTOM_PLANS = 20;
/** Больше экземпляров в цене тарифа не бывает. */
export const MAX_INCLUDED_COPIES = 10;
/** Длины текстов тарифа. */
export const PLAN_TEXT_MAX = { name: 40, badge: 24, lead: 80, intro: 300 } as const;
/** Код созданного тарифа: латиница, цифры, дефис (хранится в книгах, заказах и сделках). */
export const CUSTOM_PLAN_ID = /^[a-z][a-z0-9-]{1,31}$/;

export const MAX_PRICE = 10_000_000;
/** Больше страниц с содержанием лимит не бывает (0 — без лимита). */
export const MAX_PAGES_LIMIT = 2000;

const intIn = (v: unknown, min: number, max: number): boolean => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const price = (v: unknown): number | undefined => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_PRICE ? v : undefined);

/** Приводит сырое значение (JSON из настроек, данные формы) к допустимым переопределениям: всё лишнее и неверное отбрасывается. */
export function sanitizeOverrides(raw: unknown): CatalogOverrides {
  const out: CatalogOverrides = {};
  const o = raw && typeof raw === "object" ? (raw as Record<string, Record<string, Record<string, unknown>> | undefined>) : {};
  for (const d of defaultPlans) {
    const e = sanitizePlanOverride(o.plans?.[d.id], d);
    if (e && Object.keys(e).length) (out.plans ??= {})[d.id] = e;
  }
  const custom = Array.isArray((raw as { customPlans?: unknown } | null)?.customPlans) ? ((raw as { customPlans: unknown[] }).customPlans) : [];
  const seen = new Set<string>(BUILTIN_PLAN_IDS);
  for (const c of custom.slice(0, MAX_CUSTOM_PLANS)) {
    const plan = sanitizeCustomPlan(c, seen);
    if (plan) {
      seen.add(plan.id);
      (out.customPlans ??= []).push(plan);
    }
  }
  for (const d of defaultAddons) {
    const r = o.addons?.[d.id];
    const e: { price?: number; hidden?: boolean } = {};
    if (price(r?.price) !== undefined) e.price = price(r?.price);
    if (typeof r?.hidden === "boolean") e.hidden = r.hidden;
    if (Object.keys(e).length) (out.addons ??= {})[d.id] = e;
  }
  for (const d of defaultDelivery) {
    // В другую страну — всегда по расчёту менеджера.
    if (isAbroadDelivery(d.id)) continue;
    const v = price(o.delivery?.[d.id]?.price);
    const fixed = o.delivery?.[d.id]?.fixed === true;
    if (v === undefined || (d.quoted && !fixed)) continue;
    (out.delivery ??= {})[d.id] = d.quoted ? { price: v, fixed: true } : { price: v };
  }
  for (const d of defaultAiPacks) {
    const r = o.aiPacks?.[d.id];
    if (!r || typeof r !== "object") continue;
    const e: { price?: number; requests?: number; hidden?: boolean } = {};
    if (price(r.price) !== undefined) e.price = price(r.price);
    if (typeof r.requests === "number" && Number.isInteger(r.requests) && r.requests >= 1 && r.requests <= MAX_AI_PACK_REQUESTS) e.requests = r.requests;
    if (typeof r.hidden === "boolean") e.hidden = r.hidden;
    if (Object.keys(e).length) (out.aiPacks ??= {})[d.id] = e;
  }
  for (const d of defaultMediaPacks) {
    const r = o.mediaPacks?.[d.id];
    if (!r || typeof r !== "object") continue;
    const e: { price?: number; minutes?: number; hidden?: boolean } = {};
    if (price(r.price) !== undefined) e.price = price(r.price);
    if (typeof r.minutes === "number" && Number.isInteger(r.minutes) && r.minutes >= 1 && r.minutes <= MAX_PACK_MINUTES) e.minutes = r.minutes;
    if (typeof r.hidden === "boolean") e.hidden = r.hidden;
    if (Object.keys(e).length) (out.mediaPacks ??= {})[d.id] = e;
  }
  const free = (o.mediaFree as Record<string, unknown> | undefined)?.minutes;
  if (typeof free === "number" && Number.isInteger(free) && free >= 0 && free <= MAX_FREE_MINUTES) out.mediaFree = { minutes: free };
  // Хотя бы один тариф должен продаваться: иначе оформить заказ нельзя.
  if (defaultPlans.every((d) => (out.plans?.[d.id]?.hidden ?? d.hidden) === true) && !(out.customPlans ?? []).some((p) => !p.hidden)) delete out.plans;
  return out;
}

const str = (v: unknown, max: number): string | undefined => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : undefined);

function sanitizeTexts(raw: unknown): Partial<Record<Locale, PlanTexts>> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Partial<Record<Locale, PlanTexts>> = {};
  for (const l of locales) {
    const r = (raw as Record<string, Record<string, unknown> | undefined>)[l];
    if (!r || typeof r !== "object") continue;
    const t: PlanTexts = {};
    for (const k of ["name", "badge", "lead", "intro"] as const) {
      const v = str(r[k], PLAN_TEXT_MAX[k]);
      if (v) t[k] = v;
    }
    if (Object.keys(t).length) out[l] = t;
  }
  return Object.keys(out).length ? out : undefined;
}

function sanitizeFeatures(raw: unknown): Partial<PlanFeatures> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const out: Partial<PlanFeatures> = {};
  for (const k of PLAN_FEATURE_FLAGS) if (typeof r[k] === "boolean") out[k] = r[k] as boolean;
  if (Array.isArray(r.kinds)) {
    const kinds = PLAN_BOOK_KINDS.filter((k) => (r.kinds as unknown[]).includes(k));
    if (kinds.length) out.kinds = kinds;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Переопределение тарифа из настроек: лишнее и неверное отбрасывается; у прежних — только цены, продажа, тексты, порядок. */
function sanitizePlanOverride(raw: unknown, d: Pick<Plan, "printed" | "legacy">): PlanOverride | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const e: PlanOverride = {};
  if (price(r.price) !== undefined) e.price = price(r.price);
  if (d.printed && price(r.extraCopyPrice) !== undefined) e.extraCopyPrice = price(r.extraCopyPrice);
  if (typeof r.hidden === "boolean") e.hidden = r.hidden;
  if (typeof r.featured === "boolean") e.featured = r.featured;
  if (intIn(r.position, 0, 9999)) e.position = r.position as number;
  const texts = sanitizeTexts(r.texts);
  if (texts) e.texts = texts;
  if (!d.legacy) {
    if (price(r.compareAtPrice) !== undefined) e.compareAtPrice = price(r.compareAtPrice);
    if (price(r.prepayment) !== undefined) e.prepayment = price(r.prepayment);
    if (price(r.installmentMonthly) !== undefined) e.installmentMonthly = price(r.installmentMonthly);
    if (intIn(r.pages, 0, MAX_PAGES_LIMIT)) e.pages = r.pages as number;
    if (intIn(r.photos, 1, MAX_PHOTOS_CEILING)) e.photos = r.photos as number;
    if (d.printed && intIn(r.includedCopies, 1, MAX_INCLUDED_COPIES)) e.includedCopies = r.includedCopies as number;
    const features = sanitizeFeatures(r.features);
    if (features) e.features = features;
  }
  return e;
}

/** Основа созданного тарифа: печатный, без ограничений по видам и функциям выключены — дальше переопределяется. */
const CUSTOM_BASE: Omit<Plan, "id"> = {
  price: 0,
  extraCopyPrice: 0,
  printed: true,
  hidden: true,
  prepayment: 0,
  includedCopies: 1,
  limits: { pages: null, photos: MAX_PHOTOS },
  features: { kinds: TEMPLATE_KINDS, aiWriter: false, personalManager: false, qr: false, ghostwriting: false, giftBox: true, digitalCopy: true, express: true },
  position: 50,
  custom: true,
};

/** Созданный тариф из настроек: код, печатный ли и поля как у переопределения; без кода или названия — отбрасывается. */
function sanitizeCustomPlan(raw: unknown, taken: ReadonlySet<string>): Plan | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id : "";
  if (!CUSTOM_PLAN_ID.test(id) || taken.has(id)) return null;
  const printed = r.printed !== false;
  const flat = { ...r, pages: r.limits && typeof r.limits === "object" ? ((r.limits as Record<string, unknown>).pages ?? 0) : r.pages, photos: r.limits && typeof r.limits === "object" ? (r.limits as Record<string, unknown>).photos : r.photos };
  const o = sanitizePlanOverride(flat, { printed, legacy: false }) ?? {};
  const plan = applyPlanOverride({ ...CUSTOM_BASE, id, printed, ...(printed ? {} : { extraCopyPrice: undefined, includedCopies: 1 }) }, o);
  if (!planName(plan)) return null;
  return plan;
}

/** Название тарифа без словарей (для проверок): из текстов на любом языке. */
function planName(plan: Pick<Plan, "texts">): string {
  return plan.texts?.ru?.name || plan.texts?.kk?.name || plan.texts?.en?.name || plan.texts?.uz?.name || plan.texts?.tr?.name || "";
}

function applyPlanOverride(d: Plan, o: PlanOverride | undefined): Plan {
  if (!o) return { ...d };
  const { pages, photos, compareAtPrice, features, texts, ...rest } = o;
  const plan: Plan = {
    ...d,
    ...rest,
    limits: { pages: pages === undefined ? d.limits.pages : pages || null, photos: photos ?? d.limits.photos },
    features: { ...d.features, ...features },
    ...(texts || d.texts ? { texts: mergeTexts(d.texts, texts) } : {}),
  };
  if (compareAtPrice !== undefined) {
    if (compareAtPrice > 0) plan.compareAtPrice = compareAtPrice;
    else delete plan.compareAtPrice;
  }
  return plan;
}

function mergeTexts(a: Plan["texts"], b: Plan["texts"]): Plan["texts"] {
  const out: Partial<Record<Locale, PlanTexts>> = {};
  for (const l of locales) if (a?.[l] || b?.[l]) out[l] = { ...a?.[l], ...b?.[l] };
  return out;
}

interface Effective {
  json: string;
  overrides: CatalogOverrides;
  plans: Plan[];
  visible: Plan[];
  addons: Addon[];
  delivery: DeliveryOption[];
  aiPacks: AiPack[];
  mediaPacks: MediaPack[];
  mediaFreeMinutes: number;
}

function build(overrides: CatalogOverrides): Effective {
  const plans = [...defaultPlans.map((d) => applyPlanOverride(d, overrides.plans?.[d.id])), ...(overrides.customPlans ?? []).map((p) => ({ ...p }))].sort((a, b) => a.position - b.position);
  return {
    json: JSON.stringify(overrides),
    overrides,
    plans,
    visible: plans.filter((p) => !p.hidden),
    // Где доп не продаётся — по составу тарифов (коробка входит, экспресса нет, электронная книга).
    addons: defaultAddons.map((d) => ({ ...d, ...overrides.addons?.[d.id], hiddenFor: plans.filter((p) => !addonAllowed(p, d.id)).map((p) => p.id) })),
    // Владелец вписал цену доставки «по расчёту» — она становится фиксированной.
    delivery: defaultDelivery.map((d) => {
      const o = overrides.delivery?.[d.id];
      return o ? { id: d.id, maxDays: d.maxDays, price: o.price ?? d.price, ...(d.quoted && !o.fixed ? { quoted: true } : {}) } : { ...d };
    }),
    aiPacks: defaultAiPacks.map((d) => ({ ...d, ...overrides.aiPacks?.[d.id] })),
    mediaPacks: defaultMediaPacks.map((d) => ({ ...d, ...overrides.mediaPacks?.[d.id] })),
    mediaFreeMinutes: overrides.mediaFree?.minutes ?? DEFAULT_FREE_MINUTES,
  };
}

/**
 * Действующий каталог живёт в globalThis: Next.js грузит этот модуль в разные слои бандла (страницы, server actions,
 * серверный рендер клиентских компонентов), а цены должны быть общими. В браузере его задаёт сервер через пропсы страницы.
 */
const store = globalThis as unknown as { __mybookCatalog?: Effective };
const current = () => (store.__mybookCatalog ??= build({}));

/** Применить цены из админки (null — заводские). Повторный вызов с тем же значением ничего не делает. */
export function applyCatalog(raw: CatalogOverrides | null | undefined) {
  const overrides = sanitizeOverrides(raw ?? {});
  if (current().json === JSON.stringify(overrides)) return;
  store.__mybookCatalog = build(overrides);
}

export const getCatalogOverrides = (): CatalogOverrides => current().overrides;
/** Заводские значения — для подсказок в админке. */
export const factoryCatalog = { plans: defaultPlans, addons: defaultAddons, delivery: defaultDelivery, aiPacks: defaultAiPacks, mediaPacks: defaultMediaPacks, mediaFreeMinutes: DEFAULT_FREE_MINUTES };

/**
 * Переключатели сайта из админки («Сайт»). Живут в globalThis по той же причине, что и каталог цен: общие для всех слоёв
 * бандла; в браузер их передаёт CatalogSync. По умолчанию регистрация открыта, открытка к заказу включена.
 */
export interface SiteFlags {
  registration: boolean;
  /** Клиент может вписать текст подарочной открытки при оформлении заказа. */
  giftNote: boolean;
}
const flagStore = globalThis as unknown as { __mybookFlags?: SiteFlags };
const flags = () => (flagStore.__mybookFlags ??= { registration: true, giftNote: true });

export function applySiteFlags(next: Partial<SiteFlags>) {
  const cur = flags();
  const merged: SiteFlags = { registration: next.registration ?? cur.registration, giftNote: next.giftNote ?? cur.giftNote };
  if (merged.registration !== cur.registration || merged.giftNote !== cur.giftNote) flagStore.__mybookFlags = merged;
}

/** Все переключатели сайта — для CatalogSync. */
export const getSiteFlags = (): SiteFlags => ({ ...flags() });

/** Можно ли регистрироваться на сайте. Закрыто — страница регистрации объясняет это, ссылки на неё скрыты, новые аккаунты не создаются. */
export const registrationOpen = (): boolean => flags().registration;

/**
 * Предлагать ли клиенту открытку при оформлении заказа. Выключено — поля «Текст открытки» нет, присланный текст не сохраняется;
 * открытки в уже оформленных заказах остаются и печатаются, сотрудник правит их в карточке заказа.
 */
export const giftNoteEnabled = (): boolean => flags().giftNote;

/**
 * Реквизиты продавца: юр. название, БИН, телефон и номер WhatsApp (цифры). Владелец вводит их в админке («Сайт»), значения
 * хранятся в настройках CRM; пока значение не задано, действует заводское — заглушка ниже (сервер пишет предупреждение в лог).
 * Живут в globalThis, как цены: общие для слоёв бандла; в браузер их передаёт CatalogSync.
 */
export interface SellerDetails {
  legalName: string;
  bin: string;
  phone: string;
  whatsapp: string;
}
export const SELLER_FIELDS = ["legalName", "bin", "phone", "whatsapp"] as const satisfies readonly (keyof SellerDetails)[];
export const factorySeller: Readonly<SellerDetails> = { legalName: "ИП «MyBooks»", bin: "000000000000", phone: "77000000000", whatsapp: "77000000000" };
export const SELLER_NAME_MAX = 120;

/** Номер-заглушка вида 7 700 000 00 00: семь нулей в конце. */
const placeholderPhone = (digits: string) => /0{7}$/.test(digits);
const phoneOk = (digits: string) => digits.length >= 10 && digits.length <= 15 && !placeholderPhone(digits);

/** Отбрасывает пустое и неверное (нулевой БИН, номер-заглушку): такое значение считается незаданным. */
export function sanitizeSeller(raw: Partial<Record<keyof SellerDetails, string | null | undefined>>): Partial<SellerDetails> {
  const out: Partial<SellerDetails> = {};
  const name = String(raw.legalName ?? "").replace(/\s+/g, " ").trim();
  if (name && name.length <= SELLER_NAME_MAX) out.legalName = name;
  const bin = String(raw.bin ?? "").replace(/\D/g, "");
  if (/^\d{12}$/.test(bin) && !/^0+$/.test(bin)) out.bin = bin;
  const phone = normalizePhone(raw.phone);
  if (phoneOk(phone)) out.phone = phone;
  const whatsapp = normalizePhone(raw.whatsapp);
  if (phoneOk(whatsapp)) out.whatsapp = whatsapp;
  return out;
}

/** Какие реквизиты не заданы (на сайте — заглушка). */
export const missingSeller = (overrides: Partial<SellerDetails>): (keyof SellerDetails)[] => SELLER_FIELDS.filter((k) => !overrides[k]);

const sellerStore = globalThis as unknown as { __mybookSeller?: { json: string; overrides: Partial<SellerDetails>; value: SellerDetails } };
function seller(): SellerDetails {
  return (sellerStore.__mybookSeller ??= { json: "{}", overrides: {}, value: { ...factorySeller } }).value;
}

/** Применить реквизиты из настроек (неверные и пустые — заводские). Повторный вызов с тем же значением ничего не делает. */
export function applySeller(raw: Partial<Record<keyof SellerDetails, string | null | undefined>> | null | undefined) {
  const overrides = sanitizeSeller(raw ?? {});
  const json = JSON.stringify(overrides);
  if (sellerStore.__mybookSeller?.json === json) return;
  sellerStore.__mybookSeller = { json, overrides, value: { ...factorySeller, ...overrides } };
}

/** Заданные в админке реквизиты (без заводских) — для CatalogSync и формы. */
export const getSellerOverrides = (): Partial<SellerDetails> => {
  seller();
  return sellerStore.__mybookSeller!.overrides;
};

/** Все тарифы, включая скрытые (старые заказы и сертификаты читаются по ним). */
export const getPlans = (): readonly Plan[] => current().plans;
/** Тарифы, которые сейчас можно купить. */
export const getVisiblePlans = (): readonly Plan[] => current().visible;
/**
 * Тарифы v2 запущены: владелец открыл продажу хотя бы одного нового тарифа в «Ценах и тарифах». С этого момента книгу
 * начинают только по праву (book_entitlements), а книгу без тарифа заказать нельзя. До запуска всё работает по-старому.
 */
export const tariffsLaunched = (): boolean => current().visible.some((p) => !p.legacy);
export const getAddons = (): readonly Addon[] => current().addons;
/** Все пакеты ИИ-запросов, включая снятые с продажи (оплаченные покупки читаются по ним). */
export const getAiPacks = (): readonly AiPack[] => current().aiPacks;
export const getAiPack = (id: string): AiPack | undefined => current().aiPacks.find((p) => p.id === id);
/** Все пакеты минут для своих видео и аудио, включая снятые с продажи (оплаченные покупки читаются по ним). */
export const getMediaPacks = (): readonly MediaPack[] => current().mediaPacks;
export const getMediaPack = (id: string): MediaPack | undefined => current().mediaPacks.find((p) => p.id === id);
/** Бесплатные минуты своих видео и аудио на книгу. */
export const getFreeMediaMinutes = (): number => current().mediaFreeMinutes;
export const getDeliveryOptions = (): readonly DeliveryOption[] => current().delivery;
/**
 * Стоимость доставки рассчитывается индивидуально: в заказе 0 ₸, клиенту — «рассчитывается индивидуально». Доставку по
 * Казахстану менеджер мог отдать бесплатно по договорённости (gifts) — тогда она бесплатная, а не «по расчёту».
 */
export const isQuotedDelivery = (id: string | null | undefined, gifts: readonly string[] = []): boolean =>
  !!id && current().delivery.some((d) => d.id === id && d.quoted) && !(!isAbroadDelivery(id) && gifts.includes("delivery"));

export function availableAddons(plan: PlanId) {
  if (!getPlan(plan)) return [];
  return getAddons().filter((a) => !a.hiddenFor.includes(plan));
}

/** Допы, которые клиент может выбрать при оформлении: доступные на тарифе и не снятые с продажи. */
export function soldAddons(plan: PlanId) {
  return availableAddons(plan).filter((a) => !a.hidden);
}

/**
 * Что по договорённости можно отдать бесплатно на этом тарифе (и оставить из списка gifts): подарочную упаковку — если
 * она есть среди допов тарифа, доставку — у печатных. У электронной книги — ничего.
 */
export function giftsForPlan(planId: string, gifts: readonly AgreementGift[] = AGREEMENT_GIFTS): AgreementGift[] {
  const plan = getPlan(planId);
  if (!plan) return [];
  return readGifts(gifts).filter((g) => (g === "delivery" ? plan.printed : availableAddons(plan.id).some((a) => a.id === g)));
}

/** Сроки производства печатной книги в рабочих днях. */
export const productionDays = { standard: "5–7", premium: "3–4" };
/** Верхняя граница сроков производства (рабочие дни) — по ней считаем «закажите до». */
export const productionWorkdays = { standard: 7, premium: 4 };

export function formatPrice(amount: number): string {
  return `${new Intl.NumberFormat("ru-RU").format(amount)} ${site.currencySign}`;
}

export function getPlan(id: string): Plan | undefined {
  return getPlans().find((p) => p.id === id);
}
