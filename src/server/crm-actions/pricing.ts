import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  factoryCatalog,
  getCatalogOverrides,
  getPlan,
  getPlans,
  isAbroadDelivery,
  MAX_AI_PACK_REQUESTS,
  MAX_CUSTOM_PLANS,
  MAX_INCLUDED_COPIES,
  MAX_PAGES_LIMIT,
  MAX_PRICE,
  CUSTOM_PLAN_ID,
  PLAN_TEXT_MAX,
  PLAN_BOOK_KINDS,
  PLAN_FEATURE_FLAGS,
  type CatalogOverrides,
  type Plan,
  type PlanFeatures,
  type PlanOverride,
  type PlanTexts,
} from "@/config/site";
import type { Locale } from "@/i18n/config";
import { container } from "@/server/container";
import { MAX_PHOTOS_CEILING } from "@/shared/domain/photos";
import { MAX_FREE_MINUTES, MAX_PACK_MINUTES } from "@/lib/book/answer-files";
import { assertStaff, audit } from "@/server/access";
import { ensureCatalog, saveCatalog } from "@/server/catalog";
import { addonLabels, deliveryLabels, planLabel } from "@/modules/ordering/ui/labels";
import { BAD_FORM, textForm } from "@/server/input";
import { botPriceDrift, botPriceWarning } from "@/server/bot-prices";

export interface PricingState {
  error?: string;
  ok?: string;
  /** Сохранено, но у бота остались суммы не из новых цен (база знаний, ответы на частые вопросы). */
  warning?: string;
}

/** Цена из поля формы: целое число тенге от 0 до MAX_PRICE. */
function money(form: FormData, name: string, label: string, min = 0): number {
  const raw = String(form.get(name) ?? "").replace(/\s/g, "");
  const n = Number(raw);
  if (!raw || !Number.isInteger(n) || n < min || n > MAX_PRICE) throw new Error(`${label}: укажите целое число от ${min} до ${MAX_PRICE.toLocaleString("ru-RU")} ₸`);
  return n;
}

/** Число запросов в пакете ИИ-дизайнера: от 1 до MAX_AI_PACK_REQUESTS. */
function requests(form: FormData, name: string, label: string): number {
  const n = Number(String(form.get(name) ?? "").replace(/\s/g, ""));
  if (!Number.isInteger(n) || n < 1 || n > MAX_AI_PACK_REQUESTS) throw new Error(`${label}: укажите целое число запросов от 1 до ${MAX_AI_PACK_REQUESTS}`);
  return n;
}

/** Необязательное поле формы: нет поля — undefined (значение не меняется), есть — целое число в пределах. */
function optionalInt(form: FormData, name: string, label: string, min: number, max: number, unit: string): number | undefined {
  if (form.get(name) === null) return undefined;
  const raw = String(form.get(name)).replace(/\s/g, "");
  const n = Number(raw);
  if (!raw || !Number.isInteger(n) || n < min || n > max) throw new Error(`${label}: укажите целое число от ${min} до ${max.toLocaleString("ru-RU")}${unit}`);
  return n;
}

/** Поля тарифов v2 в форме «Цены и тарифы»: отсутствующие не попадают в настройки. */
function planExtras(form: FormData, id: string, label: string): PlanOverride {
  const fields: [keyof PlanOverride, string, number, number, string][] = [
    ["prepayment", `${label}: предоплата`, 0, MAX_PRICE, " ₸"],
    ["installmentMonthly", `${label}: платёж 0-0-12 в месяц`, 0, MAX_PRICE, " ₸"],
    ["compareAtPrice", `${label}: зачёркнутая цена`, 0, MAX_PRICE, " ₸"],
    ["pages", `${label}: лимит страниц (0 — без лимита)`, 0, MAX_PAGES_LIMIT, ""],
    ["photos", `${label}: лимит фото`, 1, MAX_PHOTOS_CEILING, ""],
  ];
  const out: PlanOverride = {};
  for (const [key, name, min, max, unit] of fields) {
    const v = optionalInt(form, `plan_${id}_${key}`, name, min, max, unit);
    if (v !== undefined) (out as Record<string, number>)[key] = v;
  }
  return out;
}

const aiPackLabel = (n: number) => `Пакет ИИ ${n}`;
const mediaPackLabel = (n: number) => `Пакет минут ${n}`;

/** Минуты (бесплатные на книгу или в пакете): целое число от min до max. */
function minutes(form: FormData, name: string, label: string, min: number, max: number): number {
  const n = Number(String(form.get(name) ?? "").replace(/\s/g, ""));
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${label}: укажите целое число минут от ${min} до ${max}`);
  return n;
}

/**
 * Цены и видимость тарифов. Действуют сразу на витрине, в оформлении, сертификатах, в ответах помощника и бота, в счёте
 * бота и в лимите скидки менеджеров; уже оформленные заказы хранят свою сумму и не меняются, а договорённая менеджером цена
 * книги в сделке остаётся как указана. Если в базе знаний AI или ответах бота остались суммы не из новых цен — предупреждение.
 */
export async function savePricingAction(_: PricingState, form: FormData): Promise<PricingState> {
  const staff = await assertStaff("settings.manage");
  if (!textForm(form).success) return { error: BAD_FORM };
  const next: CatalogOverrides = { plans: {}, addons: {}, delivery: {}, aiPacks: {}, mediaPacks: {} };
  try {
    for (const p of factoryCatalog.plans) {
      // Тарифа нет в форме (форма CRM старше каталога) — его настройки не трогаем, а не ломаем сохранение.
      if (form.get(`plan_${p.id}_price`) === null) {
        const kept = getCatalogOverrides().plans?.[p.id];
        if (kept) next.plans![p.id] = kept;
        else if (p.hidden) next.plans![p.id] = { hidden: true };
        continue;
      }
      const label = planLabel(p.id);
      // Поверх сохранённого: состав, тексты, порядок и прочее из редактора тарифа форма цен не трогает.
      next.plans![p.id] = {
        ...getCatalogOverrides().plans?.[p.id],
        price: money(form, `plan_${p.id}_price`, `${label}: цена`, 100),
        ...(p.printed ? { extraCopyPrice: money(form, `plan_${p.id}_extra`, `${label}: цена допэкземпляра`, 100) } : {}),
        hidden: form.get(`plan_${p.id}_visible`) !== "on",
        // Тарифы v2: предоплата, рассрочка, зачёркнутая цена (0 — нет) и лимиты (страниц 0 — без лимита) — если поле есть в форме.
        ...(p.legacy ? {} : planExtras(form, p.id, label)),
      };
    }
    // Созданные в «Ценах и тарифах» тарифы: из формы (приложение CRM) — только цена, допэкземпляр и продажа.
    next.customPlans = (getCatalogOverrides().customPlans ?? []).map((p) => {
      if (form.get(`plan_${p.id}_price`) === null) return p;
      const label = planLabel(p.id);
      return {
        ...p,
        price: money(form, `plan_${p.id}_price`, `${label}: цена`, 100),
        ...(p.printed ? { extraCopyPrice: money(form, `plan_${p.id}_extra`, `${label}: цена допэкземпляра`, 100) } : {}),
        hidden: form.get(`plan_${p.id}_visible`) !== "on",
      };
    });
    for (const a of factoryCatalog.addons) next.addons![a.id] = { price: money(form, `addon_${a.id}_price`, addonLabels[a.id]), hidden: form.get(`addon_${a.id}_visible`) !== "on" };
    // Доставку в другую страну считает менеджер — цены у неё нет. Курьер и по Казахстану: пустое поле — «рассчитывается
    // индивидуально», вписанная цена — фиксированная.
    for (const d of factoryCatalog.delivery) {
      if (isAbroadDelivery(d.id)) continue;
      if (d.quoted && !String(form.get(`delivery_${d.id}_price`) ?? "").trim()) continue;
      const price = money(form, `delivery_${d.id}_price`, deliveryLabels[d.id]);
      next.delivery![d.id] = d.quoted ? { price, fixed: true } : { price };
    }
    factoryCatalog.aiPacks.forEach((p, i) => {
      // Форма без пакетов (старая вкладка) — их цены не трогаем.
      if (form.get(`ai_${p.id}_price`) === null) {
        const kept = getCatalogOverrides().aiPacks?.[p.id];
        if (kept) next.aiPacks![p.id] = kept;
        return;
      }
      next.aiPacks![p.id] = { requests: requests(form, `ai_${p.id}_requests`, aiPackLabel(i + 1)), price: money(form, `ai_${p.id}_price`, `${aiPackLabel(i + 1)}: цена`, 100), hidden: form.get(`ai_${p.id}_visible`) !== "on" };
    });
    // Свои видео и аудио: форма без этого раздела (старая вкладка) — прежние значения не трогаем.
    if (form.get("media_free_minutes") === null) {
      const kept = getCatalogOverrides();
      if (kept.mediaPacks) next.mediaPacks = kept.mediaPacks;
      if (kept.mediaFree) next.mediaFree = kept.mediaFree;
    } else {
      next.mediaFree = { minutes: minutes(form, "media_free_minutes", "Бесплатные минуты на книгу", 0, MAX_FREE_MINUTES) };
      factoryCatalog.mediaPacks.forEach((p, i) => {
        next.mediaPacks![p.id] = {
          minutes: minutes(form, `media_${p.id}_minutes`, mediaPackLabel(i + 1), 1, MAX_PACK_MINUTES),
          price: money(form, `media_${p.id}_price`, `${mediaPackLabel(i + 1)}: цена`, 100),
          hidden: form.get(`media_${p.id}_visible`) !== "on",
        };
      });
    }
  } catch (err) {
    return { error: (err as Error).message };
  }
  if (factoryCatalog.plans.every((p) => next.plans![p.id]?.hidden) && !(next.customPlans ?? []).some((p) => !p.hidden)) return { error: "Хотя бы один тариф должен продаваться: иначе клиенты не смогут оформить заказ" };
  const before = getCatalogOverrides();
  await saveCatalog(next, staff.user.id);
  await ensureCatalog();
  await audit(staff, "pricing.save", "settings", "catalog", { before, after: getCatalogOverrides() });
  // Страницы с ценами (витрина, /kniga, сертификат) пересоберутся при следующем заходе.
  const warning = botPriceWarning(await botPriceDrift().catch(() => [])) ?? undefined;
  return { ok: "Сохранено. Новые цены уже действуют на сайте и в счетах бота; оформленные заказы не меняются.", ...(warning ? { warning } : {}) };
}

/**
 * Вернуть заводские цены допов, доставки и пакетов. Тарифы (цены, состав, созданные) не трогаются: у них свой редактор,
 * а сброс стёр бы созданные тарифы, по которым уже могли продать книги.
 */
export async function resetPricingAction(): Promise<PricingState> {
  const staff = await assertStaff("settings.manage");
  const before = getCatalogOverrides();
  const kept: CatalogOverrides = { ...(before.plans ? { plans: before.plans } : {}), ...(before.customPlans ? { customPlans: before.customPlans } : {}) };
  await saveCatalog(Object.keys(kept).length ? kept : null, staff.user.id);
  await audit(staff, "pricing.reset", "settings", "catalog", { before });
  await ensureCatalog();
  const warning = botPriceWarning(await botPriceDrift().catch(() => [])) ?? undefined;
  return { ok: "Возвращены заводские цены.", ...(warning ? { warning } : {}) };
}

// ─── Тарифы: редактор (создать, изменить состав и тексты, удалить созданный) ─────────────────────────────────────────

/**
 * Тариф из редактора «Цены и тарифы» → «Тарифы»: цены, предоплата, рассрочка, лимиты, что входит, тексты по языкам,
 * порядок, метка «Популярный» и продажа. id null — новый тариф (copyFrom — с чьих настроек начать). Состав действует сразу:
 * книги на этом тарифе получают новые лимиты и функции (заказанные книги и их цены не меняются).
 */
export interface PlanInput {
  id: string | null;
  copyFrom?: string | null;
  printed?: boolean;
  price: number;
  extraCopyPrice?: number;
  compareAtPrice?: number;
  prepayment?: number;
  installmentMonthly?: number;
  includedCopies?: number;
  /** Страниц с содержанием; 0 — без лимита. */
  pages?: number;
  photos?: number;
  hidden: boolean;
  featured?: boolean;
  position?: number;
  features?: Partial<PlanFeatures>;
  texts?: Partial<Record<Locale, PlanTexts>>;
}

const intField = z.number().int().min(0).max(MAX_PRICE);
const textSchema = z.object({ name: z.string().max(PLAN_TEXT_MAX.name).optional(), badge: z.string().max(PLAN_TEXT_MAX.badge).optional(), lead: z.string().max(PLAN_TEXT_MAX.lead).optional(), intro: z.string().max(PLAN_TEXT_MAX.intro).optional() }).strict();
const textsSchema = z.object({ ru: textSchema.optional(), kk: textSchema.optional(), uz: textSchema.optional(), en: textSchema.optional(), tr: textSchema.optional() }).strict().optional();
const planInputSchema = z
  .object({
    id: z.string().max(40).nullable(),
    copyFrom: z.string().max(40).nullable().optional(),
    printed: z.boolean().optional(),
    price: intField,
    extraCopyPrice: intField.optional(),
    compareAtPrice: intField.optional(),
    prepayment: intField.optional(),
    installmentMonthly: intField.optional(),
    includedCopies: z.number().int().optional(),
    pages: z.number().int().optional(),
    photos: z.number().int().optional(),
    hidden: z.boolean(),
    featured: z.boolean().optional(),
    position: z.number().int().optional(),
    features: z
      .object({ kinds: z.array(z.enum(["gift", "autobiography", "blank"])).optional(), ...Object.fromEntries(PLAN_FEATURE_FLAGS.map((k) => [k, z.boolean().optional()])) })
      .strict()
      .optional(),
    texts: textsSchema,
  })
  .strict();
const planIdSchema = z.string().regex(CUSTOM_PLAN_ID);

export type PlanResult = { ok: true; id: string; message: string } | { ok: false; message: string };

const planNumber = (v: unknown, label: string, min: number, max: number): number => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw new Error(`${label}: целое число от ${min} до ${max.toLocaleString("ru-RU")}`);
  return v;
};

/** Проверка и приведение полей редактора к переопределению тарифа; ошибка — текстом для сотрудника. */
function planOverrideOf(input: PlanInput, base: Plan): PlanOverride {
  const kinds = input.features?.kinds ?? base.features.kinds;
  if (!kinds.length) throw new Error("Отметьте хотя бы один вид книги, который можно начать на тарифе");
  const o: PlanOverride = {
    price: planNumber(input.price, "Цена", 0, MAX_PRICE),
    hidden: !!input.hidden,
    featured: !!input.featured,
    ...(input.position !== undefined ? { position: planNumber(input.position, "Порядок", 0, 9999) } : {}),
    ...(input.texts ? { texts: input.texts } : {}),
  };
  if (base.printed && input.extraCopyPrice !== undefined) o.extraCopyPrice = planNumber(input.extraCopyPrice, "Цена допэкземпляра", 0, MAX_PRICE);
  if (base.legacy) return o;
  if (input.compareAtPrice !== undefined) o.compareAtPrice = planNumber(input.compareAtPrice, "Зачёркнутая цена", 0, MAX_PRICE);
  if (input.prepayment !== undefined) o.prepayment = planNumber(input.prepayment, "Предоплата", 0, MAX_PRICE);
  if (input.installmentMonthly !== undefined) o.installmentMonthly = planNumber(input.installmentMonthly, "Платёж 0-0-12 в месяц", 0, MAX_PRICE);
  if (input.pages !== undefined) o.pages = planNumber(input.pages, "Страниц с содержанием (0 — без лимита)", 0, MAX_PAGES_LIMIT);
  if (input.photos !== undefined) o.photos = planNumber(input.photos, "Фото в книге", 1, MAX_PHOTOS_CEILING);
  if (base.printed && input.includedCopies !== undefined) o.includedCopies = planNumber(input.includedCopies, "Экземпляров в цене", 1, MAX_INCLUDED_COPIES);
  if (input.features) {
    const f: Partial<PlanFeatures> = { kinds: PLAN_BOOK_KINDS.filter((k) => kinds.includes(k)) };
    for (const k of PLAN_FEATURE_FLAGS) if (typeof input.features[k] === "boolean") f[k] = input.features[k];
    o.features = f;
  }
  return o;
}

/** Новый код созданного тарифа: t- и случайные буквы-цифры (не меняется: хранится в книгах, заказах, сделках). */
function newPlanId(taken: ReadonlySet<string>): string {
  for (;;) {
    const id = `t-${randomBytes(4).toString("hex")}`;
    if (!taken.has(id)) return id;
  }
}

export async function savePlanAction(raw: PlanInput): Promise<PlanResult> {
  const staff = await assertStaff("settings.manage");
  const parsed = planInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Проверьте поля тарифа: " + parsed.error.issues.map((i) => i.path.join(".")).join(", ") };
  const input = parsed.data as PlanInput;
  await ensureCatalog();
  const before = getCatalogOverrides();
  const next: CatalogOverrides = JSON.parse(JSON.stringify(before));
  try {
    const builtin = factoryCatalog.plans.find((p) => p.id === input.id);
    let id: string;
    if (builtin) {
      id = builtin.id;
      next.plans = { ...next.plans, [id]: { ...next.plans?.[id], ...planOverrideOf(input, builtin) } };
    } else {
      const customs = next.customPlans ?? [];
      const existing = input.id ? customs.find((p) => p.id === input.id) : undefined;
      if (input.id && !existing) return { ok: false, message: "Тариф не найден — обновите страницу" };
      if (!existing && customs.length >= MAX_CUSTOM_PLANS) return { ok: false, message: `Созданных тарифов может быть до ${MAX_CUSTOM_PLANS}: скройте или удалите ненужный` };
      if (!input.texts?.ru?.name?.trim()) return { ok: false, message: "Назовите тариф по-русски" };
      const from = existing ?? (input.copyFrom ? getPlan(input.copyFrom) : undefined);
      const printed = existing ? existing.printed : input.printed ?? from?.printed ?? true;
      id = existing?.id ?? newPlanId(new Set(getPlans().map((p) => p.id)));
      const base: Plan = { ...(from ?? getPlans().find((p) => !p.legacy) ?? getPlans()[0]), id, printed, legacy: false, custom: true, texts: undefined };
      const o = planOverrideOf(input, base);
      const { pages, photos, compareAtPrice, features, ...rest } = o;
      const plan: Plan = {
        ...base,
        ...rest,
        limits: { pages: pages === undefined ? base.limits.pages : pages || null, photos: photos ?? base.limits.photos },
        features: { ...base.features, ...features },
        ...(compareAtPrice ? { compareAtPrice } : { compareAtPrice: undefined }),
        ...(printed ? {} : { extraCopyPrice: undefined, includedCopies: 1 }),
      };
      next.customPlans = existing ? customs.map((p) => (p.id === id ? plan : p)) : [...customs, plan];
    }
    const visible = [...factoryCatalog.plans.filter((p) => !(next.plans?.[p.id]?.hidden ?? p.hidden)), ...(next.customPlans ?? []).filter((p) => !p.hidden)];
    if (!visible.length) return { ok: false, message: "Хотя бы один тариф должен продаваться: иначе клиенты не смогут оформить заказ" };
    await saveCatalog(next, staff.user.id);
    await ensureCatalog();
    await audit(staff, input.id ? "pricing.plan.save" : "pricing.plan.create", "settings", id, { before: input.id ? (before.plans?.[id] ?? before.customPlans?.find((p) => p.id === id) ?? null) : null, after: getPlan(id) ?? null });
    return { ok: true, id, message: input.id ? "Тариф сохранён — действует сразу" : "Тариф создан. Он скрыт, пока не отметите «Продаётся»" };
  } catch (err) {
    return { ok: false, message: (err as Error).message };
  }
}

/** Удалить созданный тариф — только если по нему ничего не продано и не начато; иначе — скрыть. Заводские не удаляются. */
export async function deletePlanAction(rawId: string): Promise<PlanResult> {
  const staff = await assertStaff("settings.manage");
  const parsedId = planIdSchema.safeParse(rawId);
  if (!parsedId.success) return { ok: false, message: "Удалить можно только созданный тариф; заводской — скройте" };
  const id = parsedId.data;
  await ensureCatalog();
  const before = getCatalogOverrides();
  const plan = before.customPlans?.find((p) => p.id === id);
  if (!plan) return { ok: false, message: "Удалить можно только созданный тариф; заводской — скройте" };
  const used = await container().authoring.entitlements.planUsage(id);
  if (used > 0) return { ok: false, message: "По тарифу уже есть книги, заказы, сделки или сертификаты — удалить нельзя, снимите отметку «Продаётся»" };
  const next: CatalogOverrides = { ...before, customPlans: (before.customPlans ?? []).filter((p) => p.id !== id) };
  const visible = [...factoryCatalog.plans.filter((p) => !(next.plans?.[p.id]?.hidden ?? p.hidden)), ...(next.customPlans ?? []).filter((p) => !p.hidden)];
  if (!visible.length) return { ok: false, message: "Хотя бы один тариф должен продаваться" };
  await saveCatalog(next, staff.user.id);
  await ensureCatalog();
  await audit(staff, "pricing.plan.delete", "settings", id, { before: plan });
  return { ok: true, id, message: "Тариф удалён" };
}
