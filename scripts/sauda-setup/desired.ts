/**
 * Каким должно быть устройство организации MyBooks в Sauda — чистые функции без сети и базы.
 * Воронки, этапы и свои поля берутся из строк пакета выгрузки (`scripts/sauda-export`): импорт (API-011) находит воронку и
 * этап по названию, поле — по сущности и ключу, и при совпавшем ключе варианты списка НЕ дополняет. Поэтому настройка
 * заводит ровно то, что лежит в пакете, с теми же вариантами — иначе значения сделок не пройдут проверку.
 */
import { clip, fieldKey, ORDER_STATUSES, uniqueName } from "../sauda-export/map";

// ─── вход ────────────────────────────────────────────────────────────────────

export type FieldType = "text" | "textarea" | "number" | "money" | "date" | "datetime" | "select" | "multiselect" | "bool" | "phone" | "email" | "url" | "member";
export type FieldOption = { value: string; labelRu: string; labelKk?: string };
export type FieldEntity = "deal" | "contact" | "company" | "product" | "order";

/** Строки пакета, нужные настройке (pipeline, stage, field). */
export type BundleDict = {
  pipelines: { id: string; name: string }[];
  stages: { id: string; pipelineId: string; name: string; type: "open" | "won" | "lost" }[];
  /** service: поле самой выгрузки (колонка MyBooks, id «сущность.ключ»), а не своё поле из crm_fields. */
  fields: { entity: FieldEntity; key: string; labelRu: string; labelKk?: string; type: FieldType; options?: FieldOption[]; service?: boolean }[];
};

/** Подробности этапа MyBooks (crm_stages): цвет, подсказка, задача при входе, веха. */
export type StageDetail = { id: string; color: string | null; hint: string | null; taskTitle: string | null; taskDays: number | null; milestone: string | null };

/** Тариф MyBooks из действующего каталога (заводской + цены из «Цен и тарифов»), цена — в тенге. */
export type Tariff = { id: string; nameRu: string; nameKk: string; price: number; hidden: boolean };

export type TemplateRow = { title: string; text: string; shared: boolean };

export type DeliveryOption = { id: string; nameRu: string; nameKk: string };

// ─── выход ───────────────────────────────────────────────────────────────────

export type DesiredStage = {
  ref: string;
  name: string;
  kind: "open" | "won" | "lost";
  color: string | null;
  hint: string | null;
  taskTitle: string | null;
  taskDueValue: number | null;
  milestone: string | null;
};
export type DesiredPipeline = { ref: string; name: string; stages: DesiredStage[] };
export type DesiredField = { entity: FieldEntity; key: string; labelRu: string; labelKk?: string; type: FieldType; options?: FieldOption[] };
export type DesiredOrderStatus = { code: string; name: string; kind: "new" | "in_progress" | "shipped" | "done" | "cancelled" };
export type DesiredProduct = { planId: string; sku: string; name: string; description: string | null; price: number; isActive: boolean };
export type DesiredTemplate = { name: string; group: string; versions: { language: "ru" | "kk"; text: string }[]; notes: string[] };

// ─── константы организации MyBooks ───────────────────────────────────────────

export const PROVISION_PATH = "/api/integrations/sauda/provision";
export const WEBHOOK_PATH = "/api/integrations/sauda/webhook";
export const TEMPLATE_GROUP = "MyBooks";
export const LOST_REASON = "Закрыта в MyBooks";
export const SKU_PREFIX = "mybooks-";
export const TRACK_FIELD = "track";
export const CABINET_FIELD = "cabinet_url";
/** Разовая ссылка входа в кабинет (72 ч) — её пишет мост при заведении кабинета (mapping.dealFields.accessLink). */
export const ACCESS_LINK_FIELD = "cabinet_access_link";
/** Тег сделки, по которому мост заводит кабинет (вебхук deal.updated, changedFields: tagIds). */
export const CABINET_TAG = "MyBooks: завести кабинет";

/** События вебхука для моста (README моста, «Настройка организации», п. 6); `deal.*` раскрывается по списку Sauda. */
export const WEBHOOK_EVENTS = ["contact.updated", "deal.*", "task.created", "task.updated", "task.completed", "task.reassigned", "payment.received", "payment.voided", "refund.succeeded"];

export function webhookEventTypes(available: string[]): { types: string[]; missing: string[] } {
  const types: string[] = [];
  const missing: string[] = [];
  for (const e of WEBHOOK_EVENTS) {
    const hit = e.endsWith(".*") ? available.filter((a) => a.startsWith(e.slice(0, -1))) : available.filter((a) => a === e);
    if (hit.length === 0) missing.push(e);
    for (const h of hit) if (!types.includes(h)) types.push(h);
  }
  return { types, missing };
}

// ─── воронки и этапы ─────────────────────────────────────────────────────────

/** Воронки и этапы из пакета (названия уже уникальны и в пределах Sauda) + подробности этапов из MyBooks. */
export function desiredPipelines(bundle: BundleDict, details: StageDetail[]): DesiredPipeline[] {
  const byId = new Map(details.map((d) => [d.id, d]));
  return bundle.pipelines.map((p) => ({
    ref: p.id,
    name: p.name,
    stages: bundle.stages
      .filter((s) => s.pipelineId === p.id)
      .map((s) => {
        const d = byId.get(s.id);
        return {
          ref: s.id,
          name: s.name,
          kind: s.type,
          color: d?.color && /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : null,
          hint: clip(d?.hint, 1000),
          taskTitle: clip(d?.taskTitle, 200),
          taskDueValue: d?.taskTitle && d.taskDays && d.taskDays > 0 ? Math.min(1000, d.taskDays) : null,
          milestone: d?.milestone ?? null,
        };
      }),
  }));
}

// ─── свои поля ───────────────────────────────────────────────────────────────

const field = (entity: FieldEntity, key: string, labelRu: string, labelKk: string, type: FieldType, options?: FieldOption[]): DesiredField => ({ entity, key, labelRu, labelKk, type, ...(options ? { options } : {}) });

/**
 * Поля пакета (как есть, варианты те же) + поля, которых в пакете нет: цена за книгу и кабинет клиента (сделка, их пишет
 * мост), получатель и доставка (заказ, ключи — `mapping.orderFields` моста) и трек — своим полем, чтобы шаблон мог его
 * подставить (`{заказ.custom.track}`): родной трек заказа переменной шаблонов в Sauda нет.
 * У тарифа договорённости подписи вариантов — названия тарифов вместо кодов.
 */
export function desiredFields(bundle: BundleDict, tariffs: Tariff[], delivery: DeliveryOption[]): DesiredField[] {
  const names = new Map(tariffs.map((t) => [t.id, t]));
  const out: DesiredField[] = bundle.fields.map((f) => {
    if (f.entity === "deal" && f.key === "agreed_plan" && f.options) {
      return { ...f, options: f.options.map((o) => (names.has(o.value) ? { value: o.value, labelRu: names.get(o.value)!.nameRu, labelKk: names.get(o.value)!.nameKk } : o)) };
    }
    return { ...f };
  });
  const extra = [
    field("deal", "price_per_book", "Цена за книгу", "Бір кітаптың бағасы", "money"),
    field("deal", CABINET_FIELD, "Кабинет клиента", "Клиент кабинеті", "url"),
    field("deal", ACCESS_LINK_FIELD, "Ссылка входа в кабинет", "Кабинетке кіру сілтемесі", "url"),
    field("order", "recipient_name", "Получатель", "Алушы", "text"),
    field("order", "recipient_phone", "Телефон получателя", "Алушының телефоны", "phone"),
    field("order", "delivery_method", "Способ доставки", "Жеткізу тәсілі", "select", delivery.map((d) => ({ value: d.id, labelRu: d.nameRu, labelKk: d.nameKk }))),
    field("order", "city", "Город", "Қала", "text"),
    field("order", "address", "Адрес", "Мекенжай", "textarea"),
    field("order", "desired_date", "Желаемая дата", "Қалаған күн", "date"),
    field("order", TRACK_FIELD, "Трек-номер", "Трек-нөмір", "text"),
  ];
  for (const f of extra) if (!out.some((o) => o.entity === f.entity && o.key === f.key)) out.push(f);
  // Тариф договорённости: и в пустом пакете (нет сделок с тарифом) список — все тарифы.
  const plan = out.find((f) => f.entity === "deal" && f.key === "agreed_plan");
  if (plan) {
    const have = new Set((plan.options ?? []).map((o) => o.value));
    plan.options = [...(plan.options ?? []), ...tariffs.filter((t) => !have.has(t.id)).map((t) => ({ value: t.id, labelRu: t.nameRu, labelKk: t.nameKk }))];
  }
  return out;
}

// ─── статусы, товары ─────────────────────────────────────────────────────────

export const desiredOrderStatuses = (): DesiredOrderStatus[] => Object.values(ORDER_STATUSES).map((s) => ({ ...s }));

/** Тарифы — товарами; артикул `mybooks-<id тарифа>` — по нему повторный запуск находит товар. Скрытые (legacy) — неактивны. */
export function desiredProducts(tariffs: Tariff[]): DesiredProduct[] {
  return tariffs.map((t) => ({
    planId: t.id,
    sku: SKU_PREFIX + t.id,
    name: clip(t.nameRu, 300) ?? t.id,
    description: t.nameKk && t.nameKk !== t.nameRu ? `Қазақша: ${t.nameKk}` : null,
    price: Math.round(t.price * 100),
    isActive: !t.hidden,
  }));
}

// ─── шаблоны сообщений ───────────────────────────────────────────────────────

/** Переменные Sauda, которые есть и в MyBooks; остальные из шаблонов MyBooks Sauda отвергнет (template.variable_unknown). */
const KNOWN_VARS = new Set(["имя", "имя_полностью", "менеджер", "организация", "сделка.номер", "сделка.название", "сделка.сумма"]);
const KK_LETTERS = /[әғқңөұүһіӘҒҚҢӨҰҮҺІ]/;

export const languageOf = (text: string): "ru" | "kk" => ((text.match(new RegExp(KK_LETTERS, "g")) ?? []).length >= 2 ? "kk" : "ru");

/** Переменные MyBooks без пары в Sauda становятся видимой пометкой «[повод]» — менеджер заменит её при отправке. */
export function convertVariables(text: string): { text: string; replaced: string[] } {
  const replaced: string[] = [];
  const out = text.replace(/\{([^{}]{1,60})\}/g, (all, name: string) => {
    const n = name.trim();
    if (KNOWN_VARS.has(n)) return `{${n}}`;
    if (!replaced.includes(n)) replaced.push(n);
    return `[${n}]`;
  });
  return { text: out, replaced };
}

/**
 * Шаблоны MyBooks (общие и личные) — шаблонами организации, по одному языку на шаблон (язык — по буквам казахского
 * алфавита). Точные повторы (то же название и текст) пропускаются, одинаковые названия с разным текстом получают « (2)».
 * Плюс два своих: доступ в кабинет (сценарий 1 ставит задачу отправить его) и трек заказа (сценарий 3).
 */
export function desiredTemplates(rows: TemplateRow[]): DesiredTemplate[] {
  const out: DesiredTemplate[] = [];
  const taken = new Set<string>();
  const seen = new Set<string>();
  const own = ownTemplates();
  for (const t of own) taken.add(t.name.toLowerCase());
  const ordered = [...rows.filter((r) => r.shared), ...rows.filter((r) => !r.shared)];
  for (const r of ordered) {
    const text = clip(r.text, 4000);
    if (!text) continue;
    const key = `${(r.title ?? "").trim().toLowerCase()}\n${text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const conv = convertVariables(text);
    const notes = conv.replaced.map((v) => `переменной {${v}} в Sauda нет — в тексте пометка [${v}]`);
    if (!r.shared) notes.push("в MyBooks — личный шаблон сотрудника");
    out.push({ name: uniqueName(taken, r.title || text.slice(0, 40), 80), group: TEMPLATE_GROUP, versions: [{ language: languageOf(text), text: conv.text }], notes });
  }
  return [...own, ...out];
}

export const CABINET_TEMPLATE = "MyBooks: доступ в кабинет";
export const TRACK_TEMPLATE = "MyBooks: заказ отправлен";

export function ownTemplates(): DesiredTemplate[] {
  return [
    {
      name: CABINET_TEMPLATE,
      group: TEMPLATE_GROUP,
      versions: [
        { language: "ru", text: "{имя}, здравствуйте! Оплату получили, спасибо. Ваш личный кабинет MyBooks, где вы пишете книгу: [ссылка из поля «Кабинет клиента»]" },
        { language: "kk", text: "{имя}, сәлеметсіз бе! Төлеміңізді алдық, рақмет. Кітапты жазатын MyBooks жеке кабинетіңіз: [«Клиент кабинеті» өрісіндегі сілтеме]" },
      ],
      notes: ["ссылку шаблоном не подставить: переменных своих полей сделки у шаблонов Sauda нет — менеджер вставляет её из поля"],
    },
    {
      name: TRACK_TEMPLATE,
      group: TEMPLATE_GROUP,
      versions: [
        { language: "ru", text: "{имя}, ваша книга отправлена! Трек-номер для отслеживания: {заказ.custom.track}" },
        { language: "kk", text: "{имя}, кітабыңыз жіберілді! Бақылауға арналған трек-нөмір: {заказ.custom.track}" },
      ],
      notes: ["трек берётся из своего поля заказа «Трек-номер» (track) — его должен заполнять мост"],
    },
  ];
}

/** Свои поля сделки MyBooks (crm_fields), которые мост переносит как есть (mapping.dealCustom: ключ MyBooks → ключ Sauda); поля выгрузки и служебные поля моста — нет. */
export function dealCustomMapping(bundle: Pick<BundleDict, "fields">, bridgeKeys: readonly string[]): Record<string, string> {
  const skip = new Set(bridgeKeys);
  return Object.fromEntries(bundle.fields.filter((f) => f.entity === "deal" && !f.service && !skip.has(f.key)).map((f) => [f.key, f.key]));
}

/** Ключи сделки, которые мост пишет сам (его DEFAULT_MAPPING.dealFields). */
export const BRIDGE_DEAL_KEYS = ["agreed_plan", "price_per_book", "agreed_copies", "batch_size", "agreed_gifts", CABINET_FIELD, ACCESS_LINK_FIELD] as const;

/** Список своего поля MyBooks как он есть сейчас (crm_fields): сущность client/deal, ключ, варианты. */
export type LiveListField = { entity: string; key: string; options: string[] };

/**
 * Варианты списков — из пакета и из нынешних crm_fields: мост шлёт значения как есть, и вариант, добавленный в MyBooks
 * после выгрузки, Sauda отклонила бы. Повторный запуск настройки после правки поля в MyBooks дописывает варианты.
 */
export function withLiveOptions(fields: DesiredField[], live: LiveListField[]): DesiredField[] {
  return fields.map((f) => {
    if (f.type !== "select" && f.type !== "multiselect") return f;
    const src = live.find((l) => (l.entity === "client" ? "contact" : l.entity) === f.entity && fieldKey(l.key) === f.key);
    if (!src) return f;
    const have = new Set((f.options ?? []).map((o) => o.value));
    const extra = src.options.map((v) => v.trim()).filter((v) => v && v.length <= 100 && !have.has(v) && have.add(v));
    return extra.length ? { ...f, options: [...(f.options ?? []), ...extra.map((value) => ({ value, labelRu: value }))].slice(0, 100) } : f;
  });
}
