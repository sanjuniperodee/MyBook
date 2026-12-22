import { cardFromGowaPayload, cardLine, type MessageCard } from "./catalog";
import { mediaCaption, type WazzupIncoming as InboundMessage, type WazzupStatus as DeliveryStatus } from "./wazzup";

/**
 * Протокол GOWA — go-whatsapp-web-multidevice (github.com/aldinokemal/go-whatsapp-web-multidevice, docs/webhook-payload.md):
 * разбор вебхуков без сети и БД. Свой шлюз WhatsApp вместо Wazzup: номер магазина привязывается по QR.
 */

/** channelId диалогов, пришедших через GOWA (один номер магазина). */
export const GOWA_CHANNEL = "gowa";

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Группы, рассылки, статусы и каналы в CRM не нужны — только личные чаты. */
const PERSONAL = /@(s\.whatsapp\.net|lid)$/;

/**
 * Идентификатор собеседника в CRM: номер (77011234567) для обычного чата, как у Wazzup — так диалоги
 * связываются с клиентами по телефону. Скрытый номер (LID, «…@lid») храним целиком, чтобы на него можно было ответить.
 */
export function gowaChatId(jid: string): string {
  const [user, server] = jid.split("@");
  return server === "s.whatsapp.net" ? user.split(":")[0] : jid;
}

/** Обратно: кому отправлять в GOWA. */
export function gowaJid(chatId: string): string {
  return chatId.includes("@") ? chatId : `${chatId.replace(/\D/g, "")}@s.whatsapp.net`;
}

/** Сегмент пути к файлу шлюза: имя без «/», не «.» и не «..», не начинается с точки. */
const MEDIA_SEGMENT = /^[\w-][\w.-]*$/;

/**
 * Путь к файлу вложения в каталоге шлюза: statics/media/<файл> или вложенный statics/media/<номер>/<дата>/<файл>
 * (так GOWA кладёт файлы, скачанные по запросу). Проверяется по сегментам — выйти из каталога вложений нельзя.
 */
export function isGowaMediaPath(path: string): boolean {
  if (path.length > 300) return false;
  const parts = path.split("/");
  if (parts.length < 3 || parts.length > 8 || parts[0] !== "statics" || parts[1] !== "media") return false;
  return parts.slice(2).every((s) => s !== "." && s !== ".." && MEDIA_SEGMENT.test(s));
}

/**
 * Как в сообщении запоминается файл, скачанный шлюзом. Это только формат хранения (так записаны и старые сообщения):
 * в браузер путь не уходит, файл открывается по id сообщения — /api/admin/chats/messages/<id>/media.
 */
export const gowaMediaUrl = (path: string) => `/api/admin/whatsapp/media?path=${encodeURIComponent(path)}`;

/** Обратно: путь к файлу шлюза из сохранённой в сообщении ссылки прокси; чужая ссылка (Wazzup) или мусор — null. */
export function gowaMediaPath(mediaUrl: string | null): string | null {
  if (!mediaUrl?.startsWith("/api/admin/whatsapp/media?")) return null;
  const path = new URLSearchParams(mediaUrl.slice(mediaUrl.indexOf("?") + 1)).get("path");
  return path && isGowaMediaPath(path) ? path : null;
}

/** id сообщения WhatsApp в шлюзе (3EB0C127D7BACC83D6A1…): только он попадает в адрес запроса к шлюзу. */
export const GOWA_MESSAGE_ID = /^[A-Za-z0-9]{6,64}$/;

/** Виды сообщений, файл которых шлюз может скачать по id сообщения. */
const DOWNLOADABLE = new Set(["image", "video", "sticker", "video_note", "audio", "document"]);

/**
 * Кого указать шлюзу при скачивании вложения (?phone=): номер цифрами для обычного чата, скрытый номер (LID) — целиком.
 * Чужие идентификаторы (группы, почта, мусор) — null.
 */
export function gowaDownloadPhone(chatId: string): string | null {
  if (/^\d{5,20}$/.test(chatId)) return chatId;
  if (/^\d{5,25}@lid$/.test(chatId)) return chatId;
  return null;
}

/**
 * Файла у вложения нет (история из хранилища шлюза или вебхук без автоскачивания), но шлюз может его скачать:
 * WhatsApp-диалог шлюза (или любой WhatsApp, когда он идёт через шлюз), вид — фото, видео, кружок, стикер, голосовое или файл.
 */
export function gowaDownloadable(
  conv: { channel: string; channelId: string; chatId: string },
  viaGowa: boolean,
  m: { type: string; mediaUrl: string | null; externalId: string | null },
): boolean {
  if (m.mediaUrl || !DOWNLOADABLE.has(m.type) || !m.externalId || !GOWA_MESSAGE_ID.test(m.externalId)) return false;
  return conv.channel === "whatsapp" && (conv.channelId === GOWA_CHANNEL || viaGowa) && gowaDownloadPhone(conv.chatId) !== null;
}

/**
 * Content-Type файла для браузера: голосовые WhatsApp (Ogg Opus) шлюз отдаёт как application/ogg — тег <audio>
 * в части браузеров такой файл не играет, поэтому для голосовых — audio/ogg.
 */
export function gowaMediaType(type: string, upstream: string | null, path?: string): string {
  const mime = (upstream ?? "").split(";")[0].trim().toLowerCase();
  if (type === "audio" && (!mime || mime === "application/ogg" || mime === "application/octet-stream")) return "audio/ogg";
  if (type === "sticker" || type === "video_note") {
    // Only a known passive format may be rendered inline. If the gateway sent a binary stream,
    // the validated filename it generated is the fallback; never re-label arbitrary binary files.
    const expected = type === "sticker" ? "image/webp" : "video/mp4";
    if (mime === expected) return expected;
    if ((!mime || mime === "application/octet-stream") && path?.toLowerCase().endsWith(type === "sticker" ? ".webp" : ".mp4")) return expected;
    return "application/octet-stream";
  }
  return upstream || "application/octet-stream";
}

/** Вложение сообщения: тип в словаре CRM и путь к скачанному шлюзом файлу (statics/media/…). */
function attachment(p: Record<string, unknown>): { type: string; path: string | null } | null {
  const kinds: [string, string][] = [
    ["image", "image"],
    ["sticker", "sticker"],
    ["video", "video"],
    ["video_note", "video_note"],
    ["audio", "audio"],
    ["document", "document"],
  ];
  for (const [key, type] of kinds) {
    if (!(key in p)) continue;
    const v = p[key];
    const path = typeof v === "string" ? v : str(record(v).path);
    return { type, path: path && isGowaMediaPath(path) ? path : null };
  }
  if ("contact" in p || "contacts_array" in p) return { type: "vcard", path: null };
  if ("location" in p || "live_location" in p) return { type: "geo", path: null };
  return null;
}

/**
 * Текст сообщения-карточки в CRM: строка карточки («🛍️ Книга — 25 000 ₸») и подпись под ней, если есть. Тело вебхука
 * у товара — служебное «Product …» шлюза: его не берём.
 */
function cardText(card: MessageCard): string {
  const note = card.kind === "order" ? (card.note ?? "") : card.kind === "product" ? (card.body ?? "") : "";
  return [cardLine(card), note.trim()].filter(Boolean).join("\n");
}

/** id звонка WhatsApp (шестнадцатеричный); он уходит в адрес аудиопотока шлюза — другие символы не пропускаем. */
export const GOWA_CALL_ID = /^[A-Za-z0-9_.:-]{1,100}$/;

/**
 * id звонка из адреса аудиопотока (/wa-call/audio?call_id=…): только строка запроса, имя — без учёта регистра, значение —
 * как есть (%-коды и прочие символы не пропускаем). Шлюзу nginx отдаёт этот же id из ответа сайта (X-Wa-Call-Id), так что
 * разночтений с самим nginx нет; второй call_id в адресе — отказ, чтобы не гадать, какой имелся в виду.
 */
export function gowaAudioCallId(originalUri: string | null): string | null {
  const uri = originalUri ?? "";
  const query = uri.includes("?") ? uri.slice(uri.indexOf("?") + 1).split("#")[0] : "";
  const ids = query.split("&").filter((p) => /^call_id=/i.test(p));
  if (ids.length !== 1) return null;
  const raw = ids[0].slice("call_id=".length);
  return GOWA_CALL_ID.test(raw) ? raw : null;
}

/** Событие журнала звонков (формат контекста «Телефония»; здесь — структурно, чтобы контексты не зависели друг от друга). */
export type WhatsappCallEvent = {
  provider: "whatsapp";
  externalId: string;
  direction: "in";
  clientPhone: string;
  extension: null;
  at: Date;
} & ({ stage: "end"; status: "missed"; durationSec: 0 } | { stage: "start" });

/**
 * Входящий звонок в WhatsApp → событие журнала звонков. Звонок из группы — не звонок клиента; скрытый номер (LID), который
 * шлюз не смог сопоставить с телефоном, — пустой номер.
 *
 * - Обычный шлюз сообщает только о начале звонка (call.offer), ответить на него можно лишь на телефоне магазина, поэтому
 *   звонок записывается пропущенным: менеджер перезвонит, а если дозвонится — пропущенные с этого номера закроются.
 * - Шлюз со звонками (native — включены «Звонки WhatsApp» в «Интеграциях») присылает call.incoming: звонок звонит в CRM,
 *   и сотрудник отвечает из браузера. call.offer такой шлюз шлёт тоже — его пропускаем, иначе звонок сразу стал бы пропущенным.
 */
export function parseGowaCall(body: unknown, opts: { native: boolean }): WhatsappCallEvent | null {
  const b = record(body);
  const event = str(b.event);
  if (event !== (opts.native ? "call.incoming" : "call.offer")) return null;
  const p = record(b.payload);
  const callId = str(p.call_id);
  const from = str(p.from);
  if (!GOWA_CALL_ID.test(callId) || str(p.group_jid)) return null;
  const phone = /@s\.whatsapp\.net$/.test(from) ? gowaChatId(from).replace(/\D/g, "") : "";
  const at = new Date(str(b.timestamp));
  const base = { provider: "whatsapp", externalId: callId, direction: "in", clientPhone: phone, extension: null, at: Number.isNaN(at.getTime()) ? new Date() : at } as const;
  return opts.native ? { ...base, stage: "start" } : { ...base, stage: "end", status: "missed", durationSec: 0 };
}

/** Получатель статуса — сам аккаунт магазина (он прочитал входящее): такие отметки к нашим сообщениям не относятся. */
const ownJid = (deviceId: string) => deviceId.split("@")[0].split(":")[0];

/** Вебхук GOWA → входящие (и отправленные с телефона — эхо) и статусы доставки в формате инбокса. */
/**
 * Пропущенный звонок WhatsApp через свой шлюз — строкой в переписку (platform-d11), как Wazzup присылает missing_call:
 * бот ночью отвечает «перезвоним», менеджер видит звонок среди сообщений. Повтор события — тот же externalId.
 */
export function missedCallMessage(call: { externalId: string; clientPhone: string; at: Date }): InboundMessage {
  return {
    externalId: `call:${call.externalId}`,
    channelId: GOWA_CHANNEL,
    chatType: "whatsapp",
    chatId: call.clientPhone.replace(/\D/g, ""),
    at: call.at,
    isEcho: false,
    type: "missing_call",
    text: "📞 Пропущенный звонок в WhatsApp",
    mediaUrl: null,
    contactName: "",
    avatarUrl: null,
    status: null,
  };
}

/** Правка сообщения в WhatsApp (клиентом или с телефона магазина; правка из CRM приходит тем же событием). */
export interface ExternalEdit {
  externalId: string;
  text: string;
  at: Date;
  fromMe: boolean;
}

/** «Удалить для всех» в WhatsApp (клиентом или с телефона магазина; удаление из CRM приходит тем же событием). */
export interface ExternalRevoke {
  externalId: string;
  at: Date;
  fromMe: boolean;
}

/** Правка или удаление из вебхука GOWA (message.edited / message.revoked); только личные чаты. */
export function parseGowaChange(body: unknown): { edit: ExternalEdit | null; revoke: ExternalRevoke | null } {
  const b = record(body);
  const p = record(b.payload);
  const none = { edit: null, revoke: null };
  if (!PERSONAL.test(str(p.chat_id))) return none;
  const parsed = new Date(str(p.timestamp));
  const at = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const fromMe = p.is_from_me === true;
  if (str(b.event) === "message.edited") {
    const externalId = str(p.original_message_id);
    const text = str(p.body).trim();
    if (!GOWA_MESSAGE_ID.test(externalId) || !text) return none;
    return { edit: { externalId, text, at, fromMe }, revoke: null };
  }
  if (str(b.event) === "message.revoked") {
    const externalId = str(p.revoked_message_id);
    if (!GOWA_MESSAGE_ID.test(externalId)) return none;
    return { edit: null, revoke: { externalId, at, fromMe } };
  }
  return none;
}

/**
 * Сообщения клиента прочитали на телефоне магазина (или в другом WhatsApp этого номера): шлюз шлёт message.ack с
 * receipt_type «read-self» (у номера выключены отчёты о прочтении) или «read» от самого номера. Это не статус наших
 * исходящих, а «прочитано у нас» — по этим id CRM снимает счётчик непрочитанных диалога. Иначе — пусто.
 */
export function parseGowaSelfRead(body: unknown): string[] {
  const b = record(body);
  if (str(b.event) !== "message.ack") return [];
  const p = record(b.payload);
  const type = str(p.receipt_type);
  const deviceId = str(b.device_id);
  const self = type === "read-self" || (type === "read" && !!deviceId && ownJid(str(p.from)) === ownJid(deviceId));
  if (!self || !PERSONAL.test(str(p.chat_id))) return [];
  return Array.isArray(p.ids) ? p.ids.map(str).filter(Boolean) : [];
}

export function parseGowaWebhook(body: unknown): { messages: InboundMessage[]; statuses: DeliveryStatus[] } {
  const b = record(body);
  const event = str(b.event);
  const p = record(b.payload);
  const deviceId = str(b.device_id);
  if (event === "message") {
    const chatJid = str(p.chat_id);
    const externalId = str(p.id);
    if (!externalId || !PERSONAL.test(chatJid) || "poll" in p) return { messages: [], statuses: [] };
    // Товар или корзина из каталога WhatsApp — карточкой (фото товара шлюз не скачивает).
    const card = cardFromGowaPayload(p);
    const media = card ? null : attachment(p);
    const type = card?.kind ?? media?.type ?? "text";
    const text = card ? cardText(card) : str(p.body).trim();
    if (!text && !media) return { messages: [], statuses: [] }; // служебные сообщения без содержимого
    const at = new Date(str(p.timestamp));
    const isEcho = p.is_from_me === true;
    return {
      messages: [
        {
          externalId,
          channelId: GOWA_CHANNEL,
          chatType: "whatsapp",
          chatId: gowaChatId(chatJid),
          at: Number.isNaN(at.getTime()) ? new Date() : at,
          isEcho,
          type,
          text: text || mediaCaption(type),
          mediaUrl: media?.path ? gowaMediaUrl(media.path) : null,
          contactName: isEcho ? "" : str(p.from_name),
          avatarUrl: null,
          status: null,
          replyToExternalId: str(p.replied_to_id) || null,
          ...(card ? { card } : {}),
        },
      ],
      statuses: [],
    };
  }
  if (event === "message.ack") {
    const status = str(p.receipt_type) === "read" ? "read" : str(p.receipt_type) === "delivered" ? "delivered" : null;
    if (!status || (deviceId && ownJid(str(p.from)) === ownJid(deviceId))) return { messages: [], statuses: [] };
    const ids = Array.isArray(p.ids) ? p.ids.map(str).filter(Boolean) : [];
    return { messages: [], statuses: ids.map((externalId) => ({ externalId, status, error: null })) };
  }
  return { messages: [], statuses: [] };
}

/** Вид вложения из хранилища чатов GOWA (media_type) в словаре CRM. */
const HISTORY_MEDIA: Record<string, string> = { image: "image", sticker: "sticker", video: "video", video_note: "video_note", ptv: "video_note", audio: "audio", ptt: "audio", document: "document", contact: "vcard", location: "geo" };

/**
 * Сообщение из хранилища чатов GOWA (GET /chat/{jid}/messages) — история, которую WhatsApp передал шлюзу при привязке
 * номера. Файлов вложений в истории нет: CRM просит шлюз скачать файл, когда его впервые открывают. Пустые и служебные — null.
 */
export function parseGowaHistory(raw: unknown): InboundMessage | null {
  const p = record(raw);
  const externalId = str(p.id);
  const chatJid = str(p.chat_jid);
  if (!externalId || !PERSONAL.test(chatJid)) return null;
  // Звонок шлюз хранит строкой-сообщением (media_type «call»): это не сообщение клиента.
  if (str(p.media_type) === "call") return null;
  const type = HISTORY_MEDIA[str(p.media_type)] ?? (str(p.media_type) ? "document" : "text");
  const text = str(p.content).trim();
  if (!text && type === "text") return null;
  const at = new Date(str(p.timestamp));
  if (Number.isNaN(at.getTime())) return null;
  const isEcho = p.is_from_me === true;
  return {
    externalId,
    channelId: GOWA_CHANNEL,
    chatType: "whatsapp",
    chatId: gowaChatId(chatJid),
    at,
    isEcho,
    type,
    text: text || mediaCaption(type),
    mediaUrl: null,
    contactName: isEcho ? "" : str(p.sender_display_name),
    avatarUrl: null,
    status: null,
    replyToExternalId: repliedTo(p.context_metadata),
  };
}

/** id сообщения, на которое ответили, из context_metadata истории шлюза (JSON-строка {"replied_to_id": …}). */
function repliedTo(meta: unknown): string | null {
  if (typeof meta !== "string" || !meta.trim()) return null;
  try {
    return str(record(JSON.parse(meta)).replied_to_id) || null;
  } catch {
    return null;
  }
}

/** Личный чат (не группа, не рассылка, не канал) — только такие идут в CRM. */
export const isGowaPersonalJid = (jid: string) => PERSONAL.test(jid);

/**
 * Подстраховка вебхука. GOWA отдаёт событие сайту 30 секунд (попытка — 10 с, повторы через 1, 2, 4, 8 с) и бросает:
 * пока сайт перезапускается или отвечает дольше, сообщение в CRM само не попадёт. Поэтому планировщик каждые 30 секунд
 * сверяет хранилище шлюза с CRM. Последние 45 секунд не берём — их ещё доставляет вебхук; первый проход после запуска
 * процесса смотрит на 2 часа назад (сайт мог лежать), следующие — на 10 минут.
 */
export const GOWA_CATCHUP = { everyMs: 30_000, settleMs: 45_000, windowMs: 10 * 60_000, firstWindowMs: 2 * 3600_000 } as const;

/** Окно сверки: с какого и по какой момент сообщения шлюза должны уже быть в CRM. */
export function gowaCatchUpRange(now: Date, first: boolean): { from: Date; to: Date } {
  const to = new Date(now.getTime() - GOWA_CATCHUP.settleMs);
  return { from: new Date(to.getTime() - (first ? GOWA_CATCHUP.firstWindowMs : GOWA_CATCHUP.windowMs)), to };
}
