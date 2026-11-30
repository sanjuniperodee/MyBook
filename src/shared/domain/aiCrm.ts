/**
 * «ИИ в CRM»: выключатели того, что ИИ делает за менеджеров, — один список для сервера, страницы настроек и приложения.
 * Каждый — своя настройка crm_settings; по умолчанию всё выключено, кроме «Ставит ожидаемую сумму» (crm.aiPrice: клиенту
 * ничего не пишет и денег не трогает). «Двигает этапы» — crm.aiStages (JSON { on }, см. aiStages.ts), остальные — "on" | "off".
 */
export const AI_CRM_FLAGS = [
  {
    key: "crm.aiStages",
    label: "Двигает сделки по этапам",
    about:
      "Читает свежую переписку и переводит сделку между этапами разговора и в отказ по словам клиента; оплату, книгу, возврат из отказа и «заказ выдан» предлагает в карточке сделки кнопкой «Применить».",
  },
  {
    key: "crm.aiManager",
    label: "Определяет менеджера",
    about:
      "С телефона магазина пишут разные сотрудники. Если в переписке сотрудник представился («меня зовут Индира»), ИИ назначает его ответственным за сделку и приписывает ему сообщения с телефона магазина; если по имени обратился клиент — предлагает.",
  },
  {
    key: "crm.aiCard",
    label: "Заполняет карточку сделки",
    about:
      "Из переписки — все свои поля сделки (для кого, повод, дата, формат, пожелания, договорённости) и имя клиента вместо ника из мессенджера («…6965», «💋»). Пустое заполняет сам; то, что уже вписано, не перезаписывает — предлагает замену кнопкой.",
  },
  {
    key: "crm.aiTasks",
    label: "Обещания и задачи",
    about:
      "Кто и к какому сроку обещал («пришлю фото к пятнице», «перезвоню завтра») — задача ответственному на эту дату. Задача по переписке сделана — закрывает с цитатой; срок прошёл, а следов нет — поднимает приоритет и пишет в ленту.",
  },
  {
    key: "crm.aiPrice",
    label: "Ставит ожидаемую сумму",
    about:
      "Пока у сделки нет бюджета, ИИ находит в переписке полную цену, которую назвали клиенту («34 000 ₸ вместо 45 000» — 34 000), и ставит её ожидаемой суммой с цитатой в ленте. На доске она видна как «≈ 34 000 ₸»; счёт, заказ и лимит скидки её не берут. Включено по умолчанию.",
  },
  {
    key: "crm.aiTranscribe",
    label: "Расшифровывает все голосовые",
    about: "Входящие и исходящие голосовые WhatsApp сразу превращаются в текст: он виден в чате, и по нему ИИ понимает переписку. Модель — «Интеграции» → «Голосовые и фото».",
  },
] as const;

export type AiCrmFlagKey = (typeof AI_CRM_FLAGS)[number]["key"];
export const isAiCrmFlag = (v: unknown): v is AiCrmFlagKey => AI_CRM_FLAGS.some((f) => f.key === v);

/** Включено по умолчанию: пустая настройка — «включено». */
const AI_PRICE_FLAG: AiCrmFlagKey = "crm.aiPrice";

/** Включён ли выключатель по сохранённому значению: crm.aiStages — JSON { on }, остальные — "on". */
export function aiFlagOn(key: AiCrmFlagKey, raw: string | null | undefined): boolean {
  if (key === "crm.aiStages") {
    try {
      const v: unknown = JSON.parse(raw || "{}");
      return !!v && typeof v === "object" && (v as Record<string, unknown>).on === true;
    } catch {
      return false;
    }
  }
  if (key === AI_PRICE_FLAG) return raw !== "off";
  return raw === "on";
}

/** Ожидаемая сумма: сделок за проход (раз в 15 минут), в сутки и сколько минут переписка должна затихнуть. */
export const AI_PRICE = { batch: 12, perDay: 300, quietMinutes: 30 } as const;

/** Значение для сохранения. */
export const aiFlagValue = (key: AiCrmFlagKey, on: boolean) => (key === "crm.aiStages" ? JSON.stringify({ on }) : on ? "on" : "off");

/** Расшифровка голосовых: за проход (раз в минуту) и за сколько дней назад брать нерасшифрованные. */
export const AI_TRANSCRIBE = { batch: 10, lookbackDays: 3 } as const;

/** Обещания и задачи: обещание без срока — на завтра; задача «просрочена», если срок прошёл больше стольких часов назад. */
export const AI_TASKS = { defaultDays: 1, dueHour: 10, overdueHours: 2, raiseWithinDays: 7 } as const;

/** Заголовки задач из обещаний — по ним ИИ узнаёт свои задачи (поднимать просроченные — только их и задачи сотрудников). */
export const AI_PROMISE_TITLES = { client: "Клиент обещал: ", manager: "Обещали клиенту: " } as const;
export const aiPromiseTitle = (who: keyof typeof AI_PROMISE_TITLES, what: string) => `${AI_PROMISE_TITLES[who]}${what.trim().replace(/\.$/, "")}`.slice(0, 200);

/** Поля сделки, которые ИИ из переписки не трогает: форму оплаты ставят платежи. */
export const AI_CARD_SKIP_FIELDS: readonly string[] = ["pay_form"];

/**
 * Имя контакта — заглушка из мессенджера, а не имя: нет двух букв подряд («…6965», «💋», «.», «A~»), начинается с «…»
 * (скрытый номер) или одни цифры. Такое ИИ заменяет именем, которым клиент представился; настоящее — не трогает.
 */
export function placeholderName(name: string | null | undefined): boolean {
  const n = (name ?? "").trim();
  if (!n || n.startsWith("…")) return true;
  return !/\p{L}{2,}/u.test(n);
}

/**
 * Как сотрудники называют себя в чатах (crm.staffChatNames): JSON { id сотрудника: "Марат, Марик" }. Аккаунт может
 * называться иначе («Margo»), а клиентам сотрудник представляется своим именем — по нему ИИ узнаёт, кто ведёт переписку.
 */
export function parseStaffChatNames(raw: string | null | undefined): Record<string, string[]> {
  try {
    const v: unknown = JSON.parse(raw || "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Record<string, string[]> = {};
    for (const [id, names] of Object.entries(v as Record<string, unknown>)) {
      const list = (typeof names === "string" ? names.split(",") : Array.isArray(names) ? names : []).map((n) => String(n).trim().slice(0, 40)).filter(Boolean).slice(0, 5);
      if (list.length) out[id] = list;
    }
    return out;
  } catch {
    return {};
  }
}

/** Сотрудник для ИИ: имя аккаунта и имена из чатов — «Margo (в чатах — Марат)». */
export const staffForAi = (name: string, chatNames: readonly string[] = []) => (chatNames.length ? `${name} (в чатах — ${chatNames.join(", ")})` : name);
