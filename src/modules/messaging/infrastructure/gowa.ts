import "server-only";
import type { OutgoingFile } from "../application/ports";
import { createHmac, timingSafeEqual } from "node:crypto";
import { GOWA_CALL_ID, GOWA_MESSAGE_ID, gowaDownloadPhone, gowaJid, isGowaMediaPath } from "../domain/gowa";
import { toWaPrice } from "../domain/catalog";

const GOWA_ERROR = Symbol.for("mybook.gowa-error");

/** Ошибка шлюза с понятным сотруднику текстом. Проверка — GowaError.is(): классы в разных слоях бандла Next.js разные. */
export class GowaError extends Error {
  readonly [GOWA_ERROR] = true;
  constructor(
    message: string,
    /** Код ошибки шлюза (DEVICE_NOT_FOUND, INVALID_JID…), если он его прислал. */
    readonly code: string | null = null,
    /** HTTP-статус ответа шлюза; null — шлюз не ответил. */
    readonly status: number | null = null,
  ) {
    super(message);
  }
  static is(err: unknown): err is GowaError {
    return typeof err === "object" && err !== null && (err as Record<symbol, unknown>)[GOWA_ERROR] === true;
  }
}

export interface GowaConfig {
  baseUrl: string;
  /** «логин:пароль» из APP_BASIC_AUTH шлюза; пусто — без авторизации (только во внутренней сети). */
  basicAuth: string;
}

/** Куда шлюз шлёт события номера магазина и чем их подписывает. */
export interface GowaWebhook {
  url: string;
  secret: string;
}

/** Подключение номера магазина: привязан ли он и какой номер. */
export interface GowaStatus {
  reachable: boolean;
  /** Устройство магазина заведено в шлюзе, и его события идут на сайт. */
  registered: boolean;
  connected: boolean;
  loggedIn: boolean;
  /** Номер магазина (77011234567), пока номер привязан. */
  phone: string;
  /** Что мешает работе, — текстом для сотрудника; null — всё в порядке или номер просто не привязан. */
  problem: string | null;
}

/**
 * Устройство магазина в шлюзе. С GOWA v8 каждый номер — отдельное «устройство» со своим вебхуком, и запросы к номеру
 * адресуются заголовком X-Device-Id: так сайт сам настраивает шлюз, без переменных окружения на его стороне.
 */
export const GOWA_DEVICE = "mybooks";
/** Больше записей за запрос шлюз не отдаёт («limit: must be no greater than 100»). */
export const GOWA_PAGE_LIMIT = 100;

/**
 * События, которые нужны CRM: сообщения, отметки о доставке, правки и удаления в WhatsApp, входящие звонки — call.offer обычного шлюза и call.incoming
 * шлюза со звонками (какое из них в работе, решает настройка «Звонки WhatsApp»).
 */
const WEBHOOK_EVENTS = "message,message.ack,message.edited,message.revoked,call.offer,call.incoming";

type Method = "GET" | "POST" | "PATCH" | "DELETE";

/** id товара каталога WhatsApp — число; другое в адрес шлюза не пропускаем. */
const PRODUCT_ID = /^\d{1,40}$/;

/**
 * HTTP-клиент GOWA — go-whatsapp-web-multidevice (docs/openapi.yaml): устройство и вебхук, отправка, вход по QR или коду,
 * состояние, файлы. Шлюз держит сессию WhatsApp номера магазина, поэтому доступен только из внутренней сети и под логином.
 */
export class GowaClient {
  constructor(
    private readonly config: () => Promise<GowaConfig>,
    private readonly fetchImpl: typeof fetch = (...args) => fetch(...args),
  ) {}

  /**
   * Завести устройство магазина в шлюзе (или обновить его) и направить его события на сайт с нашей подписью.
   * Повторный вызов безопасен — так же меняется адрес сайта или секрет.
   */
  async connect(hook: GowaWebhook): Promise<void> {
    const config = { webhook_url: hook.url, webhook_secret: hook.secret, webhook_events: WEBHOOK_EVENTS };
    const list = await this.json<{ results?: { id?: string }[] | null }>("GET", "/devices");
    if ((list.results ?? []).some((d) => d.id === GOWA_DEVICE)) await this.json("PATCH", `/devices/${GOWA_DEVICE}/webhook`, config);
    else await this.json("POST", "/devices", { device_id: GOWA_DEVICE, ...config });
  }

  /** Отправить текст собеседнику (ответом на сообщение, пересланным). Возвращает id сообщения — по нему придут статусы. */
  async sendText(chatId: string, text: string, opts: { replyTo?: string | null; forwarded?: boolean } = {}): Promise<string | null> {
    const res = await this.json<{ results?: { message_id?: string } }>("POST", "/send/message", {
      phone: gowaJid(chatId),
      message: text,
      ...(opts.replyTo ? { reply_message_id: opts.replyTo } : {}),
      ...(opts.forwarded ? { is_forwarded: true } : {}),
    });
    return res.results?.message_id ?? null;
  }

  /**
   * Отправить файл: фото, видео, голосовое/аудио или документ (multipart, как в API шлюза). Видео шлюз готовит через
   * ffmpeg; если его на сервере нет («ffmpeg not installed»), видео уходит файлом — клиент всё равно его получит.
   */
  async sendFile(chatId: string, file: OutgoingFile, opts: { caption?: string; forwarded?: boolean; replyTo?: string | null } = {}): Promise<string | null> {
    try {
      return await this.sendFileAs(chatId, file, opts);
    } catch (err) {
      if (file.kind !== "video" || !GowaError.is(err) || !/ffmpeg/i.test(err.message)) throw err;
      return this.sendFileAs(chatId, { ...file, kind: "document" }, opts);
    }
  }

  private async sendFileAs(chatId: string, file: OutgoingFile, opts: { caption?: string; forwarded?: boolean; replyTo?: string | null }): Promise<string | null> {
    const field = file.kind === "document" ? "file" : file.kind;
    const form = new FormData();
    form.set("phone", gowaJid(chatId));
    if (opts.caption && file.kind !== "audio" && file.kind !== "sticker") form.set("caption", opts.caption);
    if (opts.forwarded) form.set("is_forwarded", "true");
    // Шлюз сверяет Content-Type с точным списком («audio/ogg»), а «audio/ogg; codecs=opus» отвергает как неразрешённый тип — параметры отбрасываем.
    const type = file.mime.split(";")[0].trim().toLowerCase() || "application/octet-stream";
    form.set(field, new Blob([file.data as BlobPart], { type }), file.name || "file");
    // Ogg Opus — голосовое (запись из CRM и приложения уже перекодирована в него). Без ptt шлюз шлёт его аудиофайлом
    // с типом «audio/ogg» без кодека: WhatsApp принимает, а телефон клиента такое не показывает — сообщение навсегда «отправлено».
    // С ptt шлюз ставит «audio/ogg; codecs=opus», длительность и волну — приходит обычное голосовое.
    if (file.kind === "sticker" && opts.replyTo) form.set("reply_message_id", opts.replyTo);
    if (file.kind === "audio" && type === "audio/ogg") form.set("ptt", "true");
    const res = await this.json<{ results?: { message_id?: string } }>("POST", `/send/${field}`, form, 120_000);
    if (file.kind === "sticker" && !res.results?.message_id) throw new GowaError("Шлюз не подтвердил отправку стикера");
    return res.results?.message_id ?? null;
  }

  /** Изменить отправленное сообщение (WhatsApp разрешает в течение 15 минут). */
  async edit(chatId: string, messageId: string, text: string) {
    if (!GOWA_MESSAGE_ID.test(messageId)) throw new GowaError("Неверный id сообщения");
    await this.json("POST", `/message/${encodeURIComponent(messageId)}/update`, { phone: gowaJid(chatId), message: text });
  }

  /** Удалить сообщение у всех («удалить для всех»). */
  async revoke(chatId: string, messageId: string) {
    if (!GOWA_MESSAGE_ID.test(messageId)) throw new GowaError("Неверный id сообщения");
    await this.json("POST", `/message/${encodeURIComponent(messageId)}/revoke`, { phone: gowaJid(chatId) });
  }

  /**
   * Состояние шлюза для экрана чата: открытие чата и каждое его обновление спрашивали шлюз заново, а он обрабатывает
   * события номера по очереди (история, медиа) и может отвечать долго. Ответ живёт maxAgeMs, параллельные вызовы
   * ждут один общий запрос. Настройки и проверки после действий берут свежее status().
   */
  cachedStatus(maxAgeMs = 10_000, now: () => number = Date.now): Promise<GowaStatus> {
    const hit = this.statusCache;
    if (hit && now() - hit.at < maxAgeMs) return hit.value;
    const value = this.status();
    const entry = { at: now(), value };
    this.statusCache = entry;
    // Ответ, который не дошёл до шлюза, не держим — следующий вызов спросит снова.
    void value.then((s) => {
      if (!s.reachable && this.statusCache === entry) this.statusCache = null;
    });
    return value;
  }

  private statusCache: { at: number; value: Promise<GowaStatus> } | null = null;

  async status(): Promise<GowaStatus> {
    const off = { registered: false, connected: false, loggedIn: false, phone: "" };
    try {
      const res = await this.json<{ results?: { is_connected?: boolean; is_logged_in?: boolean; jid?: string } }>("GET", "/app/status");
      const r = res.results ?? {};
      return { reachable: true, registered: true, connected: !!r.is_connected, loggedIn: !!r.is_logged_in, phone: (r.jid ?? "").split("@")[0].split(":")[0], problem: null };
    } catch (err) {
      if (!GowaError.is(err) || err.code === "UNREACHABLE") return { reachable: false, ...off, problem: "Шлюз WhatsApp недоступен — проверьте адрес и что шлюз запущен" };
      if (err.code === "DEVICE_NOT_FOUND" || err.code === "DEVICE_ID_REQUIRED") return { reachable: true, ...off, problem: null };
      return { reachable: true, ...off, problem: err.message };
    }
  }

  /** QR для привязки номера (WhatsApp → Связанные устройства): картинка data-URL и сколько секунд она действует. */
  async loginQr(): Promise<{ image: string; seconds: number }> {
    const res = await this.json<{ results?: { qr_link?: string; qr_duration?: number } }>("GET", "/app/login");
    const link = res.results?.qr_link;
    if (!link) throw new GowaError("Шлюз не выдал QR — возможно, номер уже привязан");
    // Ссылка указывает на сам шлюз (внутренний адрес): забираем картинку сервером и отдаём в админку готовой.
    const { baseUrl } = await this.config();
    const path = new URL(link, baseUrl).pathname;
    const png = await this.raw(path);
    return { image: `data:image/png;base64,${Buffer.from(await png.arrayBuffer()).toString("base64")}`, seconds: res.results?.qr_duration ?? 30 };
  }

  /** Привязка по коду вместо QR: код вводится в WhatsApp на телефоне магазина. */
  async loginCode(phone: string): Promise<string> {
    const res = await this.json<{ results?: { pair_code?: string } }>("GET", `/app/login-with-code?phone=${encodeURIComponent(phone)}`);
    if (!res.results?.pair_code) throw new GowaError("Шлюз не выдал код привязки");
    return res.results.pair_code;
  }

  /** Отвязать номер: сессия WhatsApp удаляется, устройство и его вебхук остаются — номер можно привязать заново. */
  async logout() {
    this.statusCache = null;
    await this.json("POST", `/devices/${GOWA_DEVICE}/logout`);
  }

  /** Файл вложения, скачанный шлюзом (statics/media/…), — для CRM; range — заголовок Range браузера (перемотка, Safari). */
  async media(path: string, range?: string | null): Promise<Response> {
    if (!isGowaMediaPath(path)) throw new GowaError("Неверный путь к файлу");
    return this.raw(`/${path}`, range ? { Range: range } : undefined);
  }

  /**
   * Скачать в шлюз вложение сообщения, которое пришло без файла (история, вебхук без автоскачивания): шлюз берёт его
   * у WhatsApp по id сообщения и чату. Возвращает путь к файлу (statics/media/<номер>/<дата>/<файл>) — его отдаёт media().
   */
  async download(messageId: string, chatId: string): Promise<string> {
    const phone = gowaDownloadPhone(chatId);
    if (!GOWA_MESSAGE_ID.test(messageId) || !phone) throw new GowaError("Неверный id сообщения или номер");
    const res = await this.json<{ results?: { file_path?: unknown } }>("GET", `/message/${encodeURIComponent(messageId)}/download?phone=${encodeURIComponent(phone)}`, undefined, 60_000);
    const path = typeof res.results?.file_path === "string" ? res.results.file_path.replace(/^\.?\//, "") : "";
    // Путь приходит от шлюза, но в прокси и в базу попадает только путь внутри каталога вложений.
    if (!isGowaMediaPath(path)) throw new GowaError("Шлюз вернул неверный путь к файлу");
    return path;
  }

  /**
   * Фото профиля собеседника в WhatsApp: адрес картинки на сервере WhatsApp (временный) и её id — он меняется, когда
   * человек ставит другое фото. null — фото нет или человек скрыл его от нас.
   */
  async avatar(chatId: string): Promise<{ id: string; url: string } | null> {
    try {
      const res = await this.json<{ results?: { id?: unknown; url?: unknown } }>("GET", `/user/avatar?phone=${encodeURIComponent(gowaJid(chatId))}&is_preview=false`, undefined, 20_000);
      const id = typeof res.results?.id === "string" ? res.results.id : "";
      const url = typeof res.results?.url === "string" ? res.results.url : "";
      return id && url ? { id, url } : null;
    } catch (err) {
      if (GowaError.is(err) && /profile picture|not-authorized|item-not-found|forbidden/i.test(err.message)) return null;
      throw err;
    }
  }

  /** Личные и групповые чаты номера магазина из хранилища шлюза (jid и время последнего сообщения), постранично — сначала те, где писали последними. */
  async chats(offset: number, limit: number): Promise<{ chats: { jid: string; lastMessageAt: string; updatedAt: string }[]; total: number }> {
    const res = await this.json<{ results?: { data?: { jid?: string; last_message_time?: string; updated_at?: string }[] | null; pagination?: { total?: number } } }>("GET", `/chats?limit=${Math.min(limit, GOWA_PAGE_LIMIT)}&offset=${offset}`);
    const data = res.results?.data ?? [];
    return { chats: data.flatMap((c) => (c.jid ? [{ jid: c.jid, lastMessageAt: c.last_message_time ?? "", updatedAt: c.updated_at ?? "" }] : [])), total: res.results?.pagination?.total ?? 0 };
  }

  /** Сообщения чата из хранилища шлюза (сырые записи — разбирает parseGowaHistory), постранично, новые первыми. */
  async chatMessages(jid: string, offset: number, limit: number): Promise<{ messages: unknown[]; total: number }> {
    const res = await this.json<{ results?: { data?: unknown[] | null; pagination?: { total?: number } } }>("GET", `/chat/${encodeURIComponent(jid)}/messages?limit=${Math.min(limit, GOWA_PAGE_LIMIT)}&offset=${offset}`);
    return { messages: res.results?.data ?? [], total: res.results?.pagination?.total ?? 0 };
  }

  // ─── каталог WhatsApp Business (наш патч шлюза gowa-03-catalog) ─────────

  /**
   * GraphQL-операция каталога на graph.facebook.com с токеном рекламного аккаунта номера (шлюз получает его по сокету).
   * Возвращает ответ GraphQL как есть; разбирает infrastructure/waCatalog.
   */
  async catalogGraphql(docId: string, variables: unknown): Promise<unknown> {
    const res = await this.json<{ results?: { http_status?: number; body?: unknown; text?: string } }>("POST", "/catalog/graphql", { doc_id: docId, variables, locale: "ru_RU" }, 180_000);
    const r = res.results ?? {};
    if (r.body === undefined) throw new GowaError(`WhatsApp: ответ каталога не разобрать (HTTP ${r.http_status ?? "?"})`);
    return r.body;
  }

  /** Проверить, что WhatsApp выдаёт токен для правки каталога. */
  /**
   * Токен для правки каталога: WhatsApp выдаёт его по сокету (шлюз держит токен у себя). Отдаёт, от чьего имени правки
   * (businessPersonId → actor_id мутаций), номер и LID номера (мутации адресуют бизнес по LID).
   */
  async catalogToken(fresh = false): Promise<{ businessPersonId: string; jid: string; lid: string }> {
    const res = await this.json<{ results?: { business_person_id?: string; jid?: string; lid?: string } }>("GET", `/catalog/token${fresh ? "?fresh=1" : ""}`, undefined, 120_000);
    const r = res.results ?? {};
    return { businessPersonId: r.business_person_id ?? "", jid: r.jid ?? "", lid: r.lid ?? "" };
  }

  /** Загрузить фото товара в WhatsApp; адреса — для product_info.media. */
  async uploadProductImages(images: { data: Uint8Array; name: string; mime: string }[]): Promise<string[]> {
    if (!images.length) return [];
    const form = new FormData();
    for (const img of images) form.append("image", new Blob([img.data as BlobPart], { type: img.mime || "image/jpeg" }), img.name || "photo.jpg");
    const res = await this.json<{ results?: { urls?: string[] } }>("POST", "/catalog/upload-image", form, 120_000);
    const urls = res.results?.urls ?? [];
    if (urls.length !== images.length) throw new GowaError("WhatsApp не принял фото товара");
    return urls;
  }

  /** Отправить карточку товара: клиент открывает её в WhatsApp (фото, цена, «Написать продавцу», корзина). */
  async sendProduct(chatId: string, card: { productId: string; title: string; description: string; currency: string; price: number | null; retailerId: string; url: string; imageUrl: string | null; imageCount: number; body: string }): Promise<string | null> {
    if (!PRODUCT_ID.test(card.productId)) throw new GowaError("Неверный id товара");
    const res = await this.json<{ results?: { message_id?: string } }>(
      "POST",
      "/catalog/send-product",
      {
        phone: gowaJid(chatId),
        product: {
          product_id: card.productId,
          title: card.title,
          description: card.description,
          currency: card.currency,
          price_amount_1000: card.price ? toWaPrice(card.price) : 0,
          retailer_id: card.retailerId,
          url: card.url,
          image_url: card.imageUrl ?? "",
          image_count: card.imageCount,
          body: card.body,
        },
      },
      120_000,
    );
    return res.results?.message_id ?? null;
  }

  /** Ссылка на весь каталог (wa.me/c/<номер>) с превью: обложка — фото первого товара. */
  async sendCatalogLink(chatId: string, text: string, preview: { title: string; description: string; imageUrl: string | null }): Promise<string | null> {
    const res = await this.json<{ results?: { message_id?: string } }>("POST", "/catalog/send-link", { phone: gowaJid(chatId), text, title: preview.title, description: preview.description, image_url: preview.imageUrl ?? "" }, 60_000);
    return res.results?.message_id ?? null;
  }

  /** Фото товара из WhatsApp (адрес из каталога) — для копии в CRM. */
  async catalogImage(url: string): Promise<{ data: Uint8Array; mime: string }> {
    const res = await this.raw(`/catalog/image?url=${encodeURIComponent(url)}`);
    return { data: new Uint8Array(await res.arrayBuffer()), mime: res.headers.get("content-type") ?? "image/jpeg" };
  }

  /** Состав корзины, которую прислал клиент (id и токен — из сообщения заказа). */
  async orderDetails(orderId: string, token: string): Promise<unknown> {
    if (!PRODUCT_ID.test(orderId) || !token) throw new GowaError("Неверный заказ");
    const res = await this.json<{ results?: unknown }>("GET", `/catalog/order?order_id=${orderId}&token=${encodeURIComponent(token)}`, undefined, 60_000);
    return res.results ?? null;
  }

  // ─── звонки (шлюз со звонками, WHATSAPP_BETA_CALL_ENABLED=true) ───────────

  /**
   * Шлюз умеет звонки: у сборки со звонками пустой id звонка — ошибка проверки (400), у обычной маршрута нет (404 без кода).
   * null — не понять (номер не заведён в шлюзе, шлюз недоступен).
   */
  async callsSupported(): Promise<boolean | null> {
    try {
      await this.json("POST", "/call/hangup", { call_id: "" });
      return true;
    } catch (err) {
      if (!GowaError.is(err)) throw err;
      if (err.status === 400) return true;
      if (err.status === 404 && !err.code) return false;
      return null;
    }
  }

  /** Позвонить клиенту (голосом, 1:1). Возвращает id звонка WhatsApp — по нему аудиопоток, ответ и «положить трубку». */
  async callStart(phone: string): Promise<string> {
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10) throw new GowaError("Неверный номер телефона");
    const res = await this.json<{ results?: { call_id?: unknown } }>("POST", "/call/start", { target: gowaJid(digits) }, 30_000);
    const id = typeof res.results?.call_id === "string" ? res.results.call_id : "";
    if (!GOWA_CALL_ID.test(id)) throw new GowaError("Шлюз не вернул id звонка");
    return id;
  }

  /** Ответить на входящий звонок (он звонит, пока звонящий не положит трубку). */
  async callAnswer(callId: string) {
    if (!GOWA_CALL_ID.test(callId)) throw new GowaError("Неверный id звонка");
    await this.json("POST", "/call/answer", { call_id: callId });
  }

  /** Положить трубку: завершить разговор, отменить набор или отклонить входящий. */
  async callHangup(callId: string) {
    if (!GOWA_CALL_ID.test(callId)) throw new GowaError("Неверный id звонка");
    await this.json("POST", "/call/hangup", { call_id: callId });
  }

  /** Заголовок Authorization для запросов к шлюзу (аудиопоток звонка идёт через nginx — он берёт заголовок у сайта). */
  async authorization(): Promise<string | null> {
    const { basicAuth } = await this.config();
    return basicAuth ? `Basic ${Buffer.from(basicAuth).toString("base64")}` : null;
  }

  // ─── внутреннее ──────────────────────────────────────────────────────────

  private async headers(): Promise<Record<string, string>> {
    const auth = await this.authorization();
    return { "X-Device-Id": GOWA_DEVICE, ...(auth ? { Authorization: auth } : {}) };
  }

  /**
   * Файл со шлюза потоком. Таймаут — только на ожидание ответа: тело (большое видео, медленный интернет менеджера)
   * передаётся сколько нужно, иначе оборвалось бы на середине.
   */
  private async raw(path: string, extra?: Record<string, string>): Promise<Response> {
    const { baseUrl } = await this.config();
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 20_000);
    let res: Response;
    try {
      res = await this.fetchImpl(`${baseUrl.replace(/\/+$/, "")}${path}`, { headers: { ...(await this.headers()), ...extra }, signal: abort.signal });
    } catch {
      throw new GowaError("Шлюз WhatsApp (GOWA) недоступен", "UNREACHABLE");
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new GowaError(res.status === 401 ? "Шлюз WhatsApp не принял логин и пароль" : `Шлюз WhatsApp: HTTP ${res.status}`, res.status === 404 ? "NOT_FOUND" : null);
    return res;
  }

  private async json<T>(method: Method, path: string, body?: unknown, timeoutMs = 15_000): Promise<T> {
    const { baseUrl } = await this.config();
    let res: Response;
    try {
      res = await this.fetchImpl(`${baseUrl.replace(/\/+$/, "")}${path}`, {
        method,
        // FormData (файлы) — с границей multipart, её ставит fetch; остальное — JSON.
        headers: { ...(await this.headers()), ...(body === undefined || body instanceof FormData ? {} : { "Content-Type": "application/json" }) },
        body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new GowaError("Шлюз WhatsApp (GOWA) недоступен", "UNREACHABLE");
    }
    const text = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      data = {};
    }
    if (!res.ok) {
      const code = typeof data.code === "string" ? data.code : null;
      if (res.status === 401) throw new GowaError("Шлюз WhatsApp не принял логин и пароль", code ?? "UNAUTHORIZED", 401);
      throw new GowaError(`WhatsApp: ${String(data.message ?? data.code ?? (text.trim().slice(0, 200) || `HTTP ${res.status}`))}`, code, res.status);
    }
    return data as T;
  }
}

/** Подпись вебхука GOWA: `X-Hub-Signature-256: sha256=<hex HMAC-SHA256(тело, секрет)>`. */
export function verifyGowaSignature(rawBody: string, signature: string | null, secret: string | null | undefined): boolean {
  if (!signature || !secret) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(rawBody, "utf8").digest("hex"), "hex");
  const got = Buffer.from(signature.trim().replace(/^sha256=/, ""), "hex");
  return expected.length === got.length && timingSafeEqual(expected, got);
}
