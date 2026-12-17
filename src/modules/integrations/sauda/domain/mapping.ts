/**
 * Соответствия MyBooks ↔ настройки организации MyBooks в Sauda. Всё частное (этапы, свои поля, статусы заказов, формы
 * оплаты, товары-тарифы) — здесь и в настройке `sauda.mapping`, а не в коде Sauda (правило владельца: в Sauda — только
 * общие функции). Деньги в Sauda — в тиынах (1 ₸ = 100 тиынов), в MyBooks — целые тенге.
 */

export const toTiyn = (tenge: number) => Math.round(tenge * 100);
export const fromTiyn = (tiyn: number) => Math.round(tiyn / 100);

export const MYBOOKS_ORDER_STATUSES = ["pending_payment", "paid", "in_production", "shipped", "delivered", "cancelled"] as const;
export type MyBooksOrderStatus = (typeof MYBOOKS_ORDER_STATUSES)[number];

export const SAUDA_PAY_FORMS = ["kaspi_pay", "kaspi_gold", "kaspi_red", "kaspi_installment", "kaspi_transfer", "bank_transfer", "card", "cash", "other"] as const;
export type SaudaPayForm = (typeof SAUDA_PAY_FORMS)[number];

/** Ключи своих полей сделки в организации Sauda для полей договорённости MyBooks (план, «Сценарий 1»). */
export interface DealFieldKeys {
  /** Тариф (список из тарифов MyBooks) ← crm_deals.agreed_plan. */
  plan: string;
  /** Цена за книгу, money ← crm_deals.amount. */
  pricePerBook: string;
  /** Тираж ← crm_deals.agreed_copies. */
  copies: string;
  /** Книг в пакете ← crm_deals.batch_size. */
  books: string;
  /** Подарки (мультисписок) ← crm_deals.agreed_gifts. */
  gifts: string;
  /** Кабинет клиента, url — пишет provision в сделку Sauda (переменные {ответ.*} шаги set_field не видят). */
  cabinetUrl: string;
  /** Разовая ссылка входа в кабинет (72 ч), url — пишет provision; её отправляет клиенту менеджер по задаче сценария. */
  accessLink: string;
}

/** Ключи своих полей заказа (Sauda 11в.4): доставка и получатель. Пока 11в.4 не слит — не отправляются. */
export interface OrderFieldKeys {
  recipient: string;
  phone: string;
  method: string;
  city: string;
  address: string;
  desiredDate: string;
  /** Трек своим полем рядом с родным треком заказа: шаблоны сообщений Sauda видят только {заказ.custom.*}. */
  track: string;
}

export interface SaudaMapping {
  /** Воронка MyBooks в Sauda: в неё создаются сделки. */
  pipelineId: string | null;
  /** Этап MyBooks (id crm_stages) → этап Sauda (id). Нет пары — этап не переносится (сделка остаётся где была). */
  stages: Record<string, string>;
  /** Статус заказа MyBooks → код статуса заказа Sauda (статусы заводятся в организации). */
  orderStatuses: Record<MyBooksOrderStatus, string>;
  dealFields: DealFieldKeys;
  /** Свои поля сделки MyBooks (crm_deals.custom_fields) → ключи своих полей Sauda: переносятся только перечисленные. */
  dealCustom: Record<string, string>;
  orderFields: OrderFieldKeys;
  /** Свои поля заказов в Sauda уже есть (11в.4 слит): тогда доставка уходит в customFields заказа. */
  orderCustomFields: boolean;
  /** Форма оплаты MyBooks (поле «Форма оплаты») → форма оплаты Sauda. */
  payForms: Record<string, SaudaPayForm>;
  /** Тариф MyBooks (id плана) → товар Sauda (id): позиция заказа. Нет пары — позиция без товара, с названием. */
  products: Record<string, string>;
  /** Причина отказа Sauda для сделок, закрытых в MyBooks отказом. */
  lostReasonId: string | null;
  /** Тег сделки Sauda «завести кабинет»: его ставит сценарий Sauda, мост выдаёт доступ (provision) и снимает тег. Нет — выключено. */
  provisionTagId: string | null;
  /** Код причины отмены заказа в Sauda. */
  cancelReason: string;
}

export const DEFAULT_MAPPING: SaudaMapping = {
  pipelineId: null,
  stages: {},
  orderStatuses: {
    pending_payment: "awaiting_payment",
    paid: "paid",
    in_production: "in_production",
    shipped: "shipped",
    delivered: "delivered",
    cancelled: "cancelled",
  },
  // Те же ключи, что создаёт выгрузка scripts/sauda-export (agreed_*, batch_size); price_per_book, cabinet_url и cabinet_access_link — только мост.
  dealFields: { plan: "agreed_plan", pricePerBook: "price_per_book", copies: "agreed_copies", books: "batch_size", gifts: "agreed_gifts", cabinetUrl: "cabinet_url", accessLink: "cabinet_access_link" },
  dealCustom: {},
  orderFields: { recipient: "recipient_name", phone: "recipient_phone", method: "delivery_method", city: "city", address: "address", desiredDate: "desired_date", track: "track" },
  orderCustomFields: false,
  payForms: {
    "Kaspi Gold": "kaspi_gold",
    "Kaspi Рассрочка": "kaspi_installment",
    "Kaspi Red": "kaspi_red",
    Перевод: "kaspi_transfer",
    Наличные: "cash",
  },
  products: {},
  lostReasonId: null,
  provisionTagId: null,
  cancelReason: "cancelled_by_platform",
};

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strings = (v: unknown): Record<string, string> => {
  if (!isRecord(v)) return {};
  const out: Record<string, string> = {};
  for (const [k, x] of Object.entries(v)) if (typeof x === "string" && x.trim() && k.trim()) out[k.trim()] = x.trim();
  return out;
};
const str = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v.trim() : fallback);
const parseJson = (raw: string | null | undefined): unknown => {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

/** Настройка `sauda.mapping` поверх значений по умолчанию; мусор отбрасывается, неизвестные формы оплаты — тоже. */
export function parseMapping(raw: string | null | undefined): SaudaMapping {
  const v = parseJson(raw);
  const m = isRecord(v) ? v : {};
  const statuses = strings(m.orderStatuses);
  const df = isRecord(m.dealFields) ? m.dealFields : {};
  const of = isRecord(m.orderFields) ? m.orderFields : {};
  const forms = strings(m.payForms);
  return {
    pipelineId: typeof m.pipelineId === "string" && m.pipelineId ? m.pipelineId : null,
    stages: strings(m.stages),
    orderStatuses: Object.fromEntries(MYBOOKS_ORDER_STATUSES.map((s) => [s, statuses[s] ?? DEFAULT_MAPPING.orderStatuses[s]])) as SaudaMapping["orderStatuses"],
    dealFields: Object.fromEntries(Object.entries(DEFAULT_MAPPING.dealFields).map(([k, d]) => [k, str(df[k], d)])) as unknown as DealFieldKeys,
    dealCustom: strings(m.dealCustom),
    orderFields: Object.fromEntries(Object.entries(DEFAULT_MAPPING.orderFields).map(([k, d]) => [k, str(of[k], d)])) as unknown as OrderFieldKeys,
    orderCustomFields: m.orderCustomFields === true,
    payForms: {
      ...DEFAULT_MAPPING.payForms,
      ...Object.fromEntries(Object.entries(forms).filter(([, f]) => (SAUDA_PAY_FORMS as readonly string[]).includes(f))),
    } as Record<string, SaudaPayForm>,
    products: strings(m.products),
    lostReasonId: typeof m.lostReasonId === "string" && m.lostReasonId ? m.lostReasonId : null,
    provisionTagId: typeof m.provisionTagId === "string" && m.provisionTagId ? m.provisionTagId : null,
    cancelReason: str(m.cancelReason, DEFAULT_MAPPING.cancelReason),
  };
}

/** Сотрудник MyBooks ↔ участник Sauda (`sauda.members`: { userId: memberId }). */
export class MemberMap {
  readonly #toSauda: Map<string, string>;
  readonly #toMyBooks: Map<string, string>;
  constructor(pairs: Record<string, string>) {
    this.#toSauda = new Map(Object.entries(pairs));
    this.#toMyBooks = new Map(Object.entries(pairs).map(([u, m]) => [m, u]));
  }
  static parse(raw: string | null | undefined) {
    return new MemberMap(strings(parseJson(raw)));
  }
  member(userId: string | null | undefined): string | null {
    return userId ? (this.#toSauda.get(userId) ?? null) : null;
  }
  user(memberId: string | null | undefined): string | null {
    return memberId ? (this.#toMyBooks.get(memberId) ?? null) : null;
  }
}

/** Форма оплаты платежа MyBooks → Sauda. Онлайн Kaspi без формы — kaspi_pay, наличные мимо Kaspi — cash, иначе other. */
export function saudaPayForm(mapping: SaudaMapping, form: string | null | undefined, method: string): SaudaPayForm {
  if (form && mapping.payForms[form]) return mapping.payForms[form];
  if (method === "kaspi") return "kaspi_pay";
  if (method === "cloudpayments") return "card";
  return "other";
}

/** Форма оплаты Sauda → поле «Форма оплаты» MyBooks (обратная пара); нет пары — null. */
export function myBooksPayForm(mapping: SaudaMapping, form: string | null | undefined): string | null {
  if (!form) return null;
  return Object.entries(mapping.payForms).find(([, f]) => f === form)?.[0] ?? null;
}

/** Этап MyBooks → этап Sauda и обратно. */
export const saudaStage = (mapping: SaudaMapping, stageId: string) => mapping.stages[stageId] ?? null;
export const myBooksStage = (mapping: SaudaMapping, saudaStageId: string) => Object.entries(mapping.stages).find(([, s]) => s === saudaStageId)?.[0] ?? null;

/** Код статуса заказа Sauda для статуса MyBooks. */
export const saudaOrderStatusCode = (mapping: SaudaMapping, status: MyBooksOrderStatus) => mapping.orderStatuses[status];
