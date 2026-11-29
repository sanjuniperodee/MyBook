import { isPhoneLike, normalizePhone, phoneTail } from "@/shared/domain/phone";
import { statusRank } from "@/modules/messaging/domain/wazzup";

export type { WazzupIncoming as InboundMessage, WazzupStatus as DeliveryStatus } from "@/modules/messaging/domain/wazzup";

export interface ConversationMeta {
  /** Чат с сайта: страница, с которой написали, и контакты, которые оставил посетитель. */
  page?: string;
  phone?: string;
  email?: string;
  /** Беседа помощника в кабинете книги (чат на сайте клиента, вошедшего в аккаунт). */
  help?: boolean;
  /** Почта: тема последнего письма и Message-ID для In-Reply-To. */
  subject?: string;
  lastMessageId?: string;
}

/** Диалог с клиентом в одном канале (WhatsApp, Instagram, Telegram, сайт, почта). */
export interface Conversation {
  id: string;
  channel: string;
  channelId: string;
  chatId: string;
  contactName: string;
  avatarUrl: string | null;
  clientId: string | null;
  dealId: string | null;
  assigneeId: string | null;
  botStep: number | null;
  /** С какого момента последнее сообщение клиента ждёт ответа человека; null — не ждёт. */
  awaitingSince?: Date | null;
  /** Время последнего сообщения диалога (в любую сторону). */
  lastMessageAt?: Date | null;
  /** Чат закрыт (менеджер закрыл, спам): бот сам туда не пишет (повторное сообщение по договорённости). */
  status?: "open" | "closed";
  meta: ConversationMeta;
}

const channelLabels: Record<string, string> = {
  whatsapp: "WhatsApp",
  wapi: "WhatsApp API",
  instagram: "Instagram",
  telegram: "Telegram",
  tgapi: "Telegram",
  vk: "ВКонтакте",
  avito: "Avito",
  viber: "Viber",
  site: "Чат на сайте",
  email: "E-mail",
};
export const channelLabel = (c: string) => channelLabels[c] ?? c;

/**
 * Секреты в тексте сообщения: ссылка «задайте пароль» (/reset/<токен>) уходит клиенту целиком, а в CRM — переписка,
 * превью диалога, история для помощника — хранится только с маской: кто читает чат, не войдёт в кабинет клиента.
 */
export const redactSecrets = (t: string) => t.replace(/(\/reset\/)[A-Za-z0-9_-]{8,}/g, "$1••••");

/** В CRM сообщение хранится с маской ссылки доступа — заново его не отправить, клиент получил бы «••••». */
export const hasRedactedSecret = (t: string) => /\/reset\/••••/.test(t);

/** Отметка у ошибки отправки, что автоповтор уже был или ответственному сообщили (chats-22): второй раз не трогаем. */
export const RESEND_MARK = " · повтор";

/** Шлюз не ответил (недоступен, таймаут) — такое сообщение имеет смысл отправить ещё раз; «номер не в WhatsApp» — нет. */
export const isGatewayDown = (error: string | null | undefined) => /недоступен|unreachable|econnrefused|etimedout|timeout|socket hang up|502|503|504/i.test(error ?? "");

/** Строка для списка чатов (без секретов). */
export const preview = (t: string) => redactSecrets(t).replace(/\s+/g, " ").trim().slice(0, 160);

/** Телефон собеседника: идентификатор чата (WhatsApp) или номер, который оставил посетитель. */
export function contactPhone(c: Pick<Conversation, "chatId" | "meta">): string | null {
  if (isPhoneLike(c.chatId)) return normalizePhone(c.chatId);
  return c.meta.phone ? normalizePhone(c.meta.phone) : null;
}

export function contactEmail(c: Pick<Conversation, "channel" | "chatId" | "meta">): string | null {
  return c.channel === "email" ? c.chatId : (c.meta.email ?? null);
}

/** Имя контакта для новой заявки: имя из канала, иначе телефон, иначе понятная подпись. */
export function contactTitle(c: Pick<Conversation, "channel" | "chatId" | "clientId" | "meta">, name: string, formatPhone: (p: string) => string) {
  const phone = contactPhone(c as Conversation);
  if (name) return name;
  if (c.clientId) return "";
  if (phone) return formatPhone(phone);
  return c.channel === "site" ? "Посетитель сайта" : c.chatId;
}

/** Нужно ли обновить карточку диалога данными из нового сообщения. */
export function contactChanges(c: Conversation, m: { contactName: string; avatarUrl: string | null; isEcho: boolean }, extra: { meta?: ConversationMeta; clientId?: string | null }) {
  const meta = extra.meta ? { ...c.meta, ...extra.meta } : c.meta;
  const clientId = c.clientId ?? extra.clientId ?? null;
  const renamed = !!m.contactName && m.contactName !== c.contactName && !m.isEcho;
  const changed = renamed || (!!m.avatarUrl && m.avatarUrl !== c.avatarUrl) || !!extra.meta || clientId !== c.clientId;
  if (!changed) return null;
  return { contactName: m.isEcho ? c.contactName : m.contactName || c.contactName, avatarUrl: m.avatarUrl ?? c.avatarUrl, meta, clientId };
}

/**
 * «Доставлено» не откатывается до «отправлено», если вебхуки пришли не по порядку; ошибка — всегда. Ошибку снимают
 * «доставлено» и «прочитано»: шлюз не ответил за 15 секунд, а сообщение ушло — иначе оно навсегда «не отправлено»
 * и автоповтор отправит его второй раз.
 */
export function shouldApplyStatus(current: string, next: string) {
  if (next === "error") return true;
  if (current === "error") return next === "delivered" || next === "read";
  return (statusRank[next] ?? 0) > (statusRank[current] ?? 0);
}

/** Имя из канала, в котором клиент записал номер («+7 701 234 56 78», «Мама 87012345678»): номер скрыт до «…5678». */
export function safeContactName(name: string) {
  return name.replace(/\+?\d[\d\s().-]{8,}\d/g, (m) => phoneTail(m) || "…");
}

/** Автоприветствие WhatsApp Business приходит эхом спустя секунды после сообщения клиента (окно с запасом на задержку шлюза). */
export const AUTO_GREETING_WINDOW_MS = 30_000;
/** WhatsApp шлёт приветствие новому контакту и тому, кто не писал дольше 14 дней. */
export const AUTO_GREETING_QUIET_MS = 14 * 86_400_000;

/** Текст для сравнения с приветствием: регистр, пробелы, переводы строк и эмодзи не важны. */
export function greetingKey(text: string) {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * Эхо с телефона магазина — автоприветствие WhatsApp Business, а не ответ человека: его текст — приветствие из настроек
 * («whatsapp.autoGreeting»: то, что включено в WhatsApp Business), оно пришло в течение 30 с после сообщения клиента, и
 * до этого магазин (сотрудник из CRM или телефон) клиенту 14 дней не писал. Бот, правила, прошлые автоприветствия (у всех
 * них source есть) и заметки не в счёт. `history` — переписка до эха, от старых к новым.
 * Нет приветствия в настройках — эхо всегда ответ человека: по одному времени их не отличить (29.11 так ~1 000 ответов
 * менеджеров быстрыми ответами «/…» за 30 дней записались автоприветствием, и заявки не принимались в работу).
 */
export function isAutoGreetingEcho(echoAt: Date, history: { direction: "in" | "out"; source: string | null; internal: boolean; createdAt: Date }[], echoText = "", greetingText = "") {
  const greeting = greetingKey(greetingText);
  if (!greeting || greetingKey(echoText) !== greeting) return false;
  const t = echoAt.getTime();
  const dialog = history.filter((m) => !m.internal && m.createdAt.getTime() <= t && !(m.direction === "out" && m.source !== null));
  const last = dialog[dialog.length - 1];
  if (!last || last.direction !== "in" || t - last.createdAt.getTime() > AUTO_GREETING_WINDOW_MS) return false;
  return !dialog.some((m) => m.direction === "out" && t - m.createdAt.getTime() < AUTO_GREETING_QUIET_MS);
}
