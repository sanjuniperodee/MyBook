import type { Locale } from "@/i18n/config";
import type { AgreementGift } from "@/shared/domain/agreementGifts";
import type { OrderPrintSpec } from "@/shared/domain/orders";
import type { CurrentLayout, KaspiHistoryOp, KaspiMethod, KaspiPaymentView } from "../domain";

/** Что заказу нужно знать о книге (контекст Authoring). */
export interface BookGateway {
  /** plan — тариф книги (тарифы v2): новый тариф закрепляет тариф заказа; прежний или нет — тариф выбирают как раньше. */
  checkoutInfo(bookId: string, userId: string, locale: Locale): Promise<{ status: "draft" | "ordered"; blockingIssue: string | null; estimatedPages: number; plan?: string | null } | null>;
  /** draft → ordered атомарно; false — книгу уже заказали параллельно. */
  lockForOrder(bookId: string): Promise<boolean>;
  unlock(bookId: string): Promise<void>;
  /** Открыть/закрыть книгу для правок клиентом (по просьбе исправить опечатку). */
  toggleEditing(bookId: string): Promise<"draft" | "ordered">;
  /** Книга открыта для правок (статус «черновик»): макет не согласовать, печатные файлы закрыты. */
  isOpenForEdits(bookId: string): Promise<boolean>;
}

/**
 * Книга сейчас для согласования макета: отпечаток печати и открыта ли она для правок. null — не знаем (книги нет,
 * не подключено) — тогда заказ, которому нужно согласование, в печать не уходит.
 */
export interface LayoutSource {
  current(bookId: string): Promise<CurrentLayout | null>;
}

/** Клиенты и сотрудники (контексты Identity и Access). */
export interface PeopleGateway {
  rememberPhoneIfMissing(userId: string, phone: string): Promise<void>;
  /** Активный сотрудник CRM — для подписи в журнале; null, если такого нет. */
  activeStaff(userId: string): Promise<{ name: string; email: string } | null>;
}

/** Договорённость менеджера с клиентом о цене и предоплате (контекст «Продажи»). */
export interface AgreementGateway {
  agreementFor(userId: string): Promise<{ dealId: string; dealNumber: number; agreedTotal: number; /** Экземпляров одной книги, которые покрывает agreedTotal (тираж); нет — 1. */ copies?: number; prepaid: number; deadline: string | null; plan: string | null; /** Что по договорённости бесплатно (упаковка, доставка). */ gifts?: AgreementGift[]; batch?: { index: number; size: number; left: number; agreedLeft: number; prepaidLeft: number; implicit?: boolean } | null; recipient?: string | null } | null>;
  /**
   * Заказ — к сделке договорённости в транзакции оформления: «у сделки есть заказ» сразу видят счета из чата (новый
   * не выставить, оплата старого — «нужен возврат или зачёт»). false — у сделки уже другой заказ.
   */
  attachOrder?(dealId: string, orderId: string): Promise<boolean>;
}

/** Заказ, для которого готовим файлы. */
export interface PrintJob {
  orderId: string;
  bookId: string;
  number: number;
  /** Тариф и тираж — в техзадание для типографии (deals-d11). */
  plan?: string;
  quantity?: number;
}

/** Файлы для типографии (контекст Production). */
export interface PrintFiles {
  prepare(job: PrintJob, opts?: { force?: boolean; fingerprint?: string }): Promise<OrderPrintSpec | null>;
  /** Отпечаток версии книги для печати сейчас; null — книги нет. */
  fingerprint(bookId: string): Promise<string | null>;
  /** После оплаты: готовит файлы заранее; сбой не бросается, а пишется в лог. spec — параметры собранного сейчас пакета для печати. */
  warmUp(job: PrintJob): Promise<{ status: "rendered" | "cached" | "failed"; spec: OrderPrintSpec | null }>;
  /**
   * Заказ из готовых файлов клиента: проверить PDF блока и развёртки обложки под формат книги и положить их в файлы заказа
   * (печатаются как есть, книга поверх них не собирается). Не подходят — ClientFilesError (Production) с текстом для менеджера.
   */
  importClientFiles?(job: PrintJob & { title: string; format: string; planName?: string }, files: { block: Buffer; cover: Buffer }): Promise<OrderPrintSpec>;
}

/** Что напечатано на подарочном сертификате. */
export interface GiftPdfData {
  /** Язык сертификата. */
  locale: Locale;
  number: number;
  code: string;
  plan: string;
  amount: number;
  buyerName: string;
  recipientName: string;
  message: string;
  validUntil: Date;
}

/** PDF подарочного сертификата (контекст Production). */
export interface GiftPdfRenderer {
  render(data: GiftPdfData): Promise<Buffer>;
}

/** Выпуск кода сертификата и платёжные настройки. */
export interface PaymentSettings {
  provider(): string;
  currency(): string;
}

export interface CodeGenerator {
  giftCode(): string;
  giftToken(): string;
}

/** Kaspi Pay через kaspi-pos-automation (сеть, сессия кассира). Нет связи с Kaspi — OrderingError("kaspiUnavailable"). */
export interface KaspiGateway {
  /** Кассир подключён (есть сессия) — можно выставлять счета. */
  connected(): Promise<boolean>;
  createInvoice(phone: string, amount: number, comment: string): Promise<KaspiPaymentView>;
  createQr(amount: number): Promise<KaspiPaymentView>;
  details(externalId: string, method: KaspiMethod): Promise<KaspiPaymentView | null>;
  cancel(externalId: string): Promise<void>;
  /**
   * Страница истории кассы (только чтение): period — 1 вчера, 2 сегодня, 3 месяц; after — OrderRegDate последней операции
   * прошлой страницы (следующие 10 операций, старше).
   */
  history(period: 1 | 2 | 3, after?: string | null): Promise<KaspiHistoryOp[]>;
}

/**
 * Что оплачивается счётом внешней CRM: заказ, счёт из чата по сделке или покупка без заказа (сертификат, пакет ИИ,
 * минуты видео) — у покупки во внешней CRM заводится своя запись продажи на покупателя.
 */
export type ExternalSale =
  | { kind: "order"; orderId: string }
  | { kind: "deal_invoice"; dealId: string; purpose: "prepayment" | "remainder" | "full" | "custom" }
  | { kind: "gift" | "ai_pack" | "media_pack"; id: string; number: number; buyer: { userId: string | null; phone: string | null; name: string } };

/**
 * Оплата через внешнюю CRM (мост Sauda, src/modules/integrations): счёт и попытка оплаты живут там, страница
 * оплаты и подтверждение покупки — наши, как у Kaspi. externalId таких попыток начинается с EXTERNAL_PAY_PREFIX: по нему
 * сверка и отмена идут во внешнюю CRM, а не в kaspi-pos. Статус в ответе — в словаре Kaspi (kaspiOutcome).
 */
export interface ExternalOrderPay {
  /** Включена ли оплата через внешнюю CRM (выключено — всё как раньше, через Kaspi MyBooks). */
  active(): Promise<boolean>;
  issue(input: { sale: ExternalSale; amount: number; method: KaspiMethod; phone: string | null; comment: string }): Promise<KaspiPaymentView>;
  details(externalId: string, method: KaspiMethod): Promise<KaspiPaymentView | null>;
  cancel(externalId: string): Promise<void>;
}

/** Сессия кассира Kaspi Pay (после входа по SMS-коду). Секреты хранятся зашифрованными в настройках. */
export interface KaspiSession {
  tokenSn: string;
  vtokenSecret: string;
  profileId: number;
  organizationId: number;
  orgName: string;
  phone: string;
}

/** Где лежат настройки Kaspi (контекст «Рабочее пространство», «Интеграции»). */
export interface KaspiConfigStore {
  /**
   * shared — сессия кассира общая с другим проектом на том же kaspi-pos и задана на сервере (KASPI_TOKEN_SN и др.):
   * вход по SMS здесь запрещён — он вытеснил бы сессию у другого проекта (Kaspi держит одну сессию на кассира).
   */
  config(): Promise<{ enabled: boolean; apiUrl: string; session: KaspiSession | null; shared: boolean }>;
  saveSession(session: KaspiSession | null, actorId: string | null): Promise<void>;
  setEnabled(enabled: boolean, actorId: string | null): Promise<void>;
  /** Адрес сервиса kaspi-pos-automation, указанный в «Интеграциях». */
  saveApiUrl(apiUrl: string, actorId: string | null): Promise<void>;
  /** Секрет подписи вебхуков kaspi-pos (создаётся при первом обращении). */
  webhookSecret(): Promise<string>;
}

/** Вход кассира в kaspi-pos-automation: номер → SMS-код → сессия. */
export interface KaspiAuthGateway {
  start(phone: string): Promise<{ processId: string }>;
  verify(processId: string, otp: string): Promise<KaspiSession>;
  /** Сессия ещё принимается Kaspi (запрос к Kaspi). */
  sessionActive(): Promise<boolean>;
  /** Сервис kaspi-pos отвечает по указанному адресу (без запроса к Kaspi). */
  reachable(): Promise<boolean>;
}
