import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultBotConfig, parseBotConfig, type BotConfig } from "@/modules/messaging/domain/botConfig";

/**
 * Действия раздела «Интеграции» (app/admin/settings): что сохраняется, что пишется в журнал и какие тексты ошибок
 * получает форма. Хранилище настроек, права и контейнер подменены; разбор форм — настоящий.
 */
const w = vi.hoisted(() => ({
  env: new Set<string>(),
  stored: {} as Record<string, string>,
  saved: [] as Record<string, string>[],
  audits: [] as unknown[],
  tokens: [] as string[],
  smtpEnv: false,
}));

vi.mock("@/server/access", () => ({
  assertStaff: async () => ({ user: { id: "boss", email: "boss@b.kz" } }),
  audit: async (_s: unknown, ...rest: unknown[]) => void w.audits.push(rest),
}));
vi.mock("@/modules/workspace", () => ({
  getSetting: async (k: string) => w.stored[k] ?? "",
  fromEnv: (k: string) => w.env.has(k),
  getSettings: async (keys: string[]) => Object.fromEntries(keys.map((k) => [k, w.stored[k] ?? ""])),
  saveSettings: async (values: Record<string, string>) => void w.saved.push(values),
  ensureToken: async (k: string) => (w.tokens.push(k), "tok"),
  smtpFromEnvironment: () => w.smtpEnv,
  smtpConfig: async () => null,
}));
vi.mock("@/server/container", () => ({
  container: () => ({
    assistant: { proofreadProvider: async () => ({ provider: "openrouter" }), writerProvider: async () => ({ provider: "openrouter" }), sellerProvider: async () => ({ provider: "openrouter" }) },
    workspace: { templates: { add: async (t: unknown) => void w.saved.push({ template: JSON.stringify(t) }), update: async (id: string, t: unknown) => void w.saved.push({ [id]: JSON.stringify(t) }) } },
    messaging: { previewBot: async (input: { turns: unknown[] }) => ({ skipped: null, transcript: [], fields: [], intents: [], lang: "ru", done: false, summary: null, turns: input.turns.length }) },
    ordering: { kaspiWatch: { setAlertAfterMinutes: async (minutes: number, actorId: string) => void w.saved.push({ "kaspi.alertAfterMinutes": String(minutes), actorId }) } },
  }),
}));
vi.mock("@/modules/ordering", () => ({ KASPI_ALERT_AFTER_MAX: 240, OrderingError: { is: () => false } }));
vi.mock("@/server/bot-site", () => ({
  botSiteInfo: {
    catalog: async () => ({ plans: [{ id: "digital", price: 9900 }, { id: "hardcover", price: 30000 }], delivery: [{ id: "courier", price: 3500 }], addons: [], productionDays: { standard: "5–7", premium: "3–4" } }),
  },
}));

vi.mock("@/server/catalog", () => ({ ensureCatalog: async () => {}, saveCatalog: async (next: unknown) => void w.saved.push({ catalog: JSON.stringify(next) }) }));

const actions = {
  ...(await import("@/server/crm-actions/pricing")),
  ...(await import("@/server/crm-actions/settings-wazzup")),
  ...(await import("@/server/crm-actions/settings-telephony")),
  ...(await import("@/server/crm-actions/settings-crm")),
  ...(await import("@/server/crm-actions/settings-mail")),
  ...(await import("@/server/crm-actions/settings-ai")),
  ...(await import("@/server/crm-actions/settings-kaspi")),
  ...(await import("@/server/crm-actions/settings-whatsapp")),
};

const form = (fields: Record<string, string | string[] | File>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x);
  return f;
};

beforeEach(() => {
  w.env.clear();
  w.stored = {};
  w.saved = [];
  w.audits = [];
  w.tokens = [];
  w.smtpEnv = false;
});

describe("Wazzup", () => {
  it("сохраняет ключ, канал и адрес; пустой ключ не трогает, «удалить» стирает; вебхук-токен заводится", async () => {
    expect(await actions.saveWazzupAction({}, form({ apiKey: " k1 ", baseUrl: " https://api.wazzup24.com ", channelId: "c".repeat(120) }))).toEqual({ ok: "Сохранено" });
    expect(w.saved).toEqual([{ "wazzup.apiKey": "k1", "wazzup.baseUrl": "https://api.wazzup24.com", "wazzup.channelId": "c".repeat(100) }]);
    expect(w.tokens).toEqual(["wazzup.webhookToken"]);
    expect(w.audits).toEqual([["settings.update", "settings", "wazzup", { channelId: "c".repeat(100), baseUrl: "https://api.wazzup24.com" }]]);
    await actions.saveWazzupAction({}, form({ apiKey: "", apiKeyClear: "on" }));
    expect(w.saved[1]).toEqual({ "wazzup.apiKey": "", "wazzup.baseUrl": "", "wazzup.channelId": "" });
  });

  it("поля из переменных окружения не сохраняются; адрес не https — ошибка; файл вместо текста — подмена", async () => {
    w.env = new Set(["wazzup.apiKey", "wazzup.baseUrl", "wazzup.channelId"]);
    await actions.saveWazzupAction({}, form({ apiKey: "k", baseUrl: "https://x", channelId: "c" }));
    expect(w.saved).toEqual([{}]);
    expect(await actions.saveWazzupAction({}, form({ baseUrl: "ftp://x" }))).toEqual({ error: "Адрес API должен начинаться с https://" });
    expect(await actions.saveWazzupAction({}, form({ apiKey: new File(["x"], "x.txt") }))).toEqual({ error: "Проверьте введённые данные" });
    expect(w.saved).toHaveLength(1);
  });
});

describe("Kaspi: порог сигнала «кассир отключён»", () => {
  it("целые минуты 0…240 сохраняются с журналом; дробное, отрицательное и больше 240 — понятная ошибка", async () => {
    expect(await actions.saveKaspiAlertAfterAction(15)).toEqual({ ok: true });
    expect(await actions.saveKaspiAlertAfterAction(0)).toEqual({ ok: true });
    expect(w.saved).toEqual([
      { "kaspi.alertAfterMinutes": "15", actorId: "boss" },
      { "kaspi.alertAfterMinutes": "0", actorId: "boss" },
    ]);
    expect(w.audits[0]).toEqual(["settings.update", "settings", "kaspi", { alertAfterMinutes: 15 }]);
    for (const bad of [2.5, -1, 241, Number.NaN]) expect(await actions.saveKaspiAlertAfterAction(bad)).toEqual({ ok: false, error: "Порог — целое число минут от 0 до 240" });
    expect(w.saved).toHaveLength(2);
  });
});

describe("WhatsApp: окно и суточный лимит сообщений от правил", () => {
  it("окно ЧЧ:ММ и лимит 0…300 сохраняются с журналом; кривое время и лимит — понятная ошибка, ничего не сохраняется", async () => {
    expect(await actions.saveRuleSendingAction({ from: "10:00", to: "20:30", dailyLimit: 25 })).toEqual({ ok: true });
    expect(w.saved).toEqual([{ "whatsapp.rulesWindow": '{"from":"10:00","to":"20:30"}', "whatsapp.rulesDailyLimit": "25" }]);
    expect(w.audits[0]).toEqual(["settings.update", "settings", "whatsapp", { rulesWindow: "10:00–20:30", rulesDailyLimit: 25 }]);
    expect(await actions.saveRuleSendingAction({ from: "9:00", to: "21:00", dailyLimit: 40 })).toEqual({ ok: false, error: "Время окна — в формате ЧЧ:ММ, например 09:00 и 21:00" });
    for (const bad of [-1, 2.5, 301, Number.NaN]) expect(await actions.saveRuleSendingAction({ from: "09:00", to: "21:00", dailyLimit: bad })).toEqual({ ok: false, error: "Сообщений в сутки — целое число от 0 до 300" });
    expect(await actions.saveRuleSendingAction({ from: "09:00", to: "21:00", dailyLimit: 0 })).toEqual({ ok: true });
    expect(w.saved).toHaveLength(2);
  });
});

describe("Телефония", () => {
  it("Zadarma: ключи, номер АТС только цифрами, веб-телефон; своя АТС — заводит токен; без выбора — ошибка", async () => {
    expect(await actions.saveTelephonyAction({}, form({ provider: "zadarma", zadarmaKey: "k", zadarmaSecret: "s", pbxId: "12-345abc", webphone: "on" }))).toEqual({ ok: "Сохранено" });
    expect(w.saved).toEqual([{ "telephony.provider": "zadarma", "zadarma.key": "k", "zadarma.secret": "s", "zadarma.pbxId": "12345", "zadarma.webphone": "on" }]);
    await actions.saveTelephonyAction({}, form({ provider: "pbx" }));
    expect(w.saved[1]).toEqual({ "telephony.provider": "pbx" });
    expect(w.tokens).toEqual(["pbx.token"]);
    expect(await actions.saveTelephonyAction({}, form({ provider: "skype" }))).toEqual({ error: "Выберите АТС" });
    w.env = new Set(["telephony.provider", "zadarma.pbxId", "zadarma.key"]);
    await actions.saveTelephonyAction({}, form({ provider: "zadarma", zadarmaKey: "k", pbxId: "1" }));
    expect(w.saved[2]).toEqual({ "zadarma.webphone": "off" });
  });
});

describe("Праздники для повторных продаж (bots-10)", () => {
  it("день.месяц → ММ-ДД, код праздника сохраняется, у нового — h<ММДД>; ошибки — словами сотруднику", async () => {
    const list = [
      { id: "newyear", day: "31.12", ru: "Новый год", kk: "Жаңа жыл" },
      { id: "", day: "21.3", ru: "Наурыз", kk: "Наурыз мейрамы" },
    ];
    expect(await actions.saveHolidaysAction(list)).toEqual({ ok: true });
    expect(JSON.parse(w.saved[0]["automation.holidays"])).toEqual([
      { id: "newyear", date: "12-31", ru: "Новый год", kk: "Жаңа жыл" },
      { id: "h0321", date: "03-21", ru: "Наурыз", kk: "Наурыз мейрамы" },
    ]);
    expect(w.audits[0]).toEqual(["settings.update", "settings", "holidays", { holidays: ["12-31 Новый год", "03-21 Наурыз"] }]);
    expect(await actions.saveHolidaysAction([])).toEqual({ ok: true });
    expect(w.saved[1]).toEqual({ "automation.holidays": "[]" });
    const bad = (patch: Partial<(typeof list)[number]>) => actions.saveHolidaysAction([{ ...list[0], ...patch }]);
    expect(await bad({ day: "29.02" })).toEqual({ ok: false, error: "Дата праздника — день и месяц, например 31.12; 29 февраля не подходит — праздник должен быть каждый год" });
    expect(await bad({ day: "31 декабря" })).toEqual({ ok: false, error: "Дата праздника — день и месяц, например 31.12; 29 февраля не подходит — праздник должен быть каждый год" });
    expect(await bad({ kk: "" })).toEqual({ ok: false, error: "У каждого праздника — название на русском и на казахском" });
    expect(await actions.saveHolidaysAction([list[0], { ...list[0], id: "" }])).toEqual({ ok: false, error: "Два праздника в один день — оставьте один" });
    expect(w.saved).toHaveLength(2);
  });
});

describe("Отдел продаж", () => {
  it("сохраняет график, норматив, передачу не взятой заявки, автосделки, скидку и виджет; ошибки — первым сообщением схемы", async () => {
    const ok = { slaMinutes: "15", reassignMinutes: "10", from: "09:00", to: "18:00", autoDealFrom: "book_started", maxDiscount: "10", days: ["5", "1", "1", "9"], unsorted: "on", widgetChat: "on" };
    expect(await actions.saveCrmSettingsAction({}, form(ok))).toEqual({ ok: "Сохранено" });
    expect(w.saved).toEqual([
      { "crm.slaMinutes": "15", "crm.reassignMinutes": "10", "crm.workHours": JSON.stringify({ days: [1, 5], from: "09:00", to: "18:00" }), "crm.autoDealFrom": "book_started", "crm.unsorted": "on", "crm.digest": "off", "notify.auto": "off", "referral.chatReward": "off", "crm.maxDiscount": "10", "crm.mergeClosedDays": "14", "widget.enabled": "off", "widget.chat": "on", "widget.help": "off" },
    ]);
    // Праздничные выходные (tasks-23) — в том же графике; непонятная дата — ошибка с ней.
    expect(await actions.saveCrmSettingsAction({}, form({ ...ok, off: "16.12.2026\n2027-01-01", digest: "on", chatReward: "on" }))).toEqual({ ok: "Сохранено" });
    // Награда за покупку из чата (contacts-d7) пишет клиентам — включается только галочкой.
    expect(w.saved.at(-1)).toMatchObject({ "crm.workHours": JSON.stringify({ days: [1, 5], from: "09:00", to: "18:00", off: ["2026-12-16", "2027-01-01"] }), "crm.digest": "on", "referral.chatReward": "on" });
    expect(await actions.saveCrmSettingsAction({}, form({ ...ok, off: "32.12.2026" }))).toEqual({ error: "Не понял даты выходных: 32.12.2026. Пишите «16.12.2026»" });
    w.saved.splice(1);
    expect(await actions.saveCrmSettingsAction({}, form({ ...ok, slaMinutes: "0" }))).toEqual({ error: "Норматив ответа — от 1 минуты" });
    expect(await actions.saveCrmSettingsAction({}, form({ ...ok, from: "9" }))).toEqual({ error: "Время начала в формате ЧЧ:ММ" });
    expect(await actions.saveCrmSettingsAction({}, form({ ...ok, maxDiscount: "60" }))).toEqual({ error: "Лимит скидки — не больше 50%" });
    expect(await actions.saveCrmSettingsAction({}, form({ ...ok, days: ["8"] }))).toEqual({ error: "Выберите хотя бы один рабочий день" });
  });

  it("окно слияния с закрытой сделкой заказа (deals-d6): 0 — нельзя, до 90 дней; вне пределов — текст словаря", async () => {
    const ok = { slaMinutes: "15", reassignMinutes: "10", from: "09:00", to: "18:00", autoDealFrom: "book_started", maxDiscount: "10", days: ["1"] };
    expect(await actions.saveCrmSettingsAction({}, form({ ...ok, mergeClosedDays: "0" }))).toEqual({ ok: "Сохранено" });
    expect(await actions.saveCrmSettingsAction({}, form({ ...ok, mergeClosedDays: "30" }))).toEqual({ ok: "Сохранено" });
    expect(w.saved.map((v) => v["crm.mergeClosedDays"])).toEqual(["0", "30"]);
    for (const bad of ["91", "-1", "2.5"]) expect(await actions.saveCrmSettingsAction({}, form({ ...ok, mergeClosedDays: bad }))).toEqual({ error: "Окно слияния с закрытой сделкой заказа — целое число дней от 0 до 90" });
    expect(w.saved).toHaveLength(2);
  });
});

describe("Почта: входящие (IMAP) и отправка (SMTP)", () => {
  it("IMAP: сохраняет ящик, пароль, папку; сменился ящик — UID сбрасывается", async () => {
    w.stored = { "email.imapHost": "imap.old.ru", "email.imapUser": "a@b.kz", "email.imapMailbox": "INBOX" };
    expect(await actions.saveEmailAction({}, form({ imapHost: " imap.yandex.ru ", imapPort: "993", imapUser: "a@b.kz", imapPassword: "p", imapMailbox: "" }))).toEqual({ ok: "Сохранено" });
    expect(w.saved).toEqual([{ "email.imapHost": "imap.yandex.ru", "email.imapPort": "993", "email.imapUser": "a@b.kz", "email.imapPassword": "p", "email.imapMailbox": "INBOX", "email.imapLastUid": "" }]);
    expect(w.tokens).toEqual(["email.webhookToken"]);
    expect(await actions.saveEmailAction({}, form({ imapHost: "imap yandex" }))).toEqual({ error: "Сервер IMAP — например, imap.yandex.ru" });
  });

  it("SMTP: сохраняет сервер, порт, шифрование, логин и отправителя; проверяет отправителя и ответы; из окружения — не меняется", async () => {
    const ok = { smtpHost: "smtp.yandex.ru", smtpPort: "465", smtpSecure: "true", smtpUser: "u@b.kz", smtpPassword: "p", mailFrom: "MyBooks <u@b.kz>", mailReplyTo: "" };
    expect(await actions.saveSmtpAction({}, form(ok))).toEqual({ ok: "Сохранено" });
    expect(w.saved).toEqual([{ "mail.smtpHost": "smtp.yandex.ru", "mail.smtpPort": "465", "mail.smtpSecure": "true", "mail.smtpUser": "u@b.kz", "mail.smtpPassword": "p", "mail.from": "MyBooks <u@b.kz>", "mail.replyTo": "" }]);
    expect(await actions.saveSmtpAction({}, form({ ...ok, smtpPort: "70000" }))).toEqual({ error: "Порт — от 1 до 65535" });
    expect(await actions.saveSmtpAction({}, form({ ...ok, mailFrom: "кто-то" }))).toEqual({ error: "Отправитель — адрес или «Имя <адрес>»" });
    expect(await actions.saveSmtpAction({}, form({ ...ok, mailReplyTo: "нет" }))).toEqual({ error: "Адрес для ответов — e-mail" });
    w.smtpEnv = true;
    expect(await actions.saveSmtpAction({}, form(ok))).toEqual({ error: "Почта задана переменными окружения сервера — меняйте её там" });
    expect(w.saved).toHaveLength(1);
  });
});

describe("AI-помощник и корректор", () => {
  it("помощник: провайдер, ключ, модель, адрес без хвостового /, база знаний; проверки полей", async () => {
    const ok = { provider: "openrouter", aiKey: "sk", aiModel: "qwen/qwen3", aiBaseUrl: "https://openrouter.ai/api/v1//", knowledge: " правила ", enabled: "on" };
    expect(await actions.saveAiAction({}, form(ok))).toEqual({ ok: "Сохранено" });
    expect(w.saved).toHaveLength(1);
    expect(w.saved[0]).toMatchObject({ "ai.provider": "openrouter", "ai.enabled": "on", "ai.knowledge": "правила" });
    expect(Object.values(w.saved[0])).toEqual(expect.arrayContaining(["sk", "qwen/qwen3", "https://openrouter.ai/api/v1"]));
    expect(w.audits).toEqual([["settings.update", "settings", "ai", { provider: "openrouter", model: "qwen/qwen3", enabled: true, autofill: false, knowledge: 7 }]]);
    expect(await actions.saveAiAction({}, form({ ...ok, provider: "skynet" }))).toEqual({ error: "Выберите провайдера" });
    expect(await actions.saveAiAction({}, form({ ...ok, aiBaseUrl: "openrouter.ai" }))).toEqual({ error: "Адрес API должен начинаться с https://" });
    expect(await actions.saveAiAction({}, form({ ...ok, aiModel: "модель" }))).toEqual({ error: "Название модели — латиница, цифры и символы . : / - _" });
    expect(await actions.saveAiAction({}, form({ ...ok, provider: "custom", aiModel: "" }))).toEqual({ error: "Для своего сервера укажите адрес API и модель" });
    expect(await actions.saveAiAction({}, form({ ...ok, knowledge: "x".repeat(6001) }))).toEqual({ error: "База знаний — не больше 6000 символов" });
    expect(await actions.saveAiAction({}, form({ ...ok, aiKey: new File(["x"], "k") }))).toEqual({ error: "Проверьте введённые данные" });
    expect(w.saved).toHaveLength(1);
  });

  it("база знаний: суммы не из «Цен и тарифов» — сохраняется, но с предупреждением (бот назвал бы старую цену)", async () => {
    const ok = { provider: "openrouter", aiModel: "", knowledge: "" };
    expect(await actions.saveAiAction({}, form({ ...ok, knowledge: "Печатная — 30 000 ₸, электронная 9 900 тг, до 200 фото" }))).toEqual({ ok: "Сохранено" });
    const r = await actions.saveAiAction({}, form({ ...ok, knowledge: "Печатная — 29 000 ₸, по акции 25 тыс." }));
    expect(r).toEqual({ ok: "Сохранено", warning: expect.any(String) });
    expect(r.warning?.replace(/\s/g, " ")).toContain("в базе знаний AI — 25 000 ₸, 29 000 ₸");
    expect(r.warning).toContain("Бот может назвать их клиенту");
    expect(w.saved).toHaveLength(2);
  });

  it("AI-помощник при письме у клиента: свои провайдер, модель и флажок (лимиты — на «Лимиты AI»); ключ — выбранного провайдера", async () => {
    expect(await actions.saveWriterAction({}, form({ provider: "", model: "", enabled: "on" }))).toEqual({ ok: "Сохранено" });
    expect(w.saved[0]).toMatchObject({ "writer.provider": "", "writer.model": "", "writer.enabled": "on" });
    // Лимиты эта форма не трогает: их владелец меняет на странице «Лимиты AI».
    expect(w.saved[0]).not.toHaveProperty("writer.perTenMin");
    // Снят флажок — сохраняется «off»: помощник отвязан от корректора и выключен сам по себе.
    expect(await actions.saveWriterAction({}, form({ provider: "openrouter", model: "openrouter/free", key: "sk" }))).toEqual({ ok: "Сохранено" });
    expect(w.saved[1]).toMatchObject({ "writer.provider": "openrouter", "writer.model": "openrouter/free", "writer.enabled": "off" });
    expect(Object.values(w.saved[1])).toContain("sk");
    expect(w.audits.at(-1)).toEqual(["settings.update", "settings", "writer", { provider: "openrouter", model: "openrouter/free", enabled: false }]);
    expect(await actions.saveWriterAction({}, form({ provider: "skynet" }))).toEqual({ error: "Выберите провайдера" });
  });

  it("помощник: провайдер из окружения не сохраняется, берётся сохранённый", async () => {
    w.env = new Set(["ai.provider"]);
    w.stored = { "ai.provider": "anthropic" };
    await actions.saveAiAction({}, form({ provider: "openrouter", aiModel: "" }));
    expect(w.saved[0]).not.toHaveProperty("ai.provider");
    expect(w.audits).toEqual([["settings.update", "settings", "ai", { provider: "anthropic", model: null, enabled: false, autofill: false, knowledge: 0 }]]);
  });

  it("корректор: свой провайдер или как у помощника (ключ — провайдера помощника), модель, включение", async () => {
    expect(await actions.saveProofreadAction({}, form({ provider: "", model: "openrouter/free", key: "sk", enabled: "on" }))).toEqual({ ok: "Сохранено" });
    expect(w.saved[0]).toMatchObject({ "proofread.provider": "", "proofread.model": "openrouter/free", "proofread.enabled": "on" });
    expect(w.saved[0]).not.toHaveProperty("proofread.perDay");
    expect(Object.values(w.saved[0])).toContain("sk");
    expect(w.audits).toEqual([["settings.update", "settings", "proofread", { provider: "assistant", model: "openrouter/free", enabled: true }]]);
    expect(await actions.saveProofreadAction({}, form({ provider: "skynet" }))).toEqual({ error: "Выберите провайдера" });
    expect(await actions.saveProofreadAction({}, form({ provider: "anthropic", model: "a b" }))).toEqual({ error: "Название модели — латиница, цифры и символы . : / - _" });
  });

  it("модель продажника: свой провайдер или как у помощника, модель; ключ — провайдера продажника", async () => {
    expect(await actions.saveSellerAction({}, form({ provider: "anthropic", model: "claude-sonnet-5-5", key: "sk-ant" }))).toEqual({ ok: "Сохранено" });
    expect(w.saved[0]).toMatchObject({ "seller.provider": "anthropic", "seller.model": "claude-sonnet-5-5" });
    expect(Object.values(w.saved[0])).toContain("sk-ant");
    expect(w.audits).toEqual([["settings.update", "settings", "seller", { provider: "anthropic", model: "claude-sonnet-5-5" }]]);
    expect(await actions.saveSellerAction({}, form({ provider: "", model: "" }))).toEqual({ ok: "Сохранено" });
    expect(await actions.saveSellerAction({}, form({ provider: "skynet" }))).toEqual({ error: "Выберите провайдера" });
    expect(await actions.saveSellerAction({}, form({ provider: "openai", model: "a b" }))).toEqual({ error: "Название модели — латиница, цифры и символы . : / - _" });
  });
});

describe("Шаблоны ответов и бот", () => {
  it("шаблон: новый или правка по id; пустые поля — ошибки", async () => {
    expect(await actions.saveTemplateAction({}, form({ title: " Сроки ", text: " 5 дней " }))).toEqual({ ok: "Сохранено" });
    const id = "0b0b0b0b-0000-4000-8000-000000000001";
    await actions.saveTemplateAction({}, form({ id, title: "Т", text: "Х" }));
    expect(w.saved).toEqual([{ template: JSON.stringify({ title: "Сроки", text: "5 дней" }) }, { [id]: JSON.stringify({ title: "Т", text: "Х" }) }]);
    expect(await actions.saveTemplateAction({}, form({ title: "", text: "x" }))).toEqual({ error: "Название шаблона" });
    expect(await actions.saveTemplateAction({}, form({ id: "1", title: "Т", text: "x" }))).toEqual({ error: expect.any(String) });
  });

  it("бот: режим, каналы, вопросы на двух языках; новый формат читается обратно без потерь", async () => {
    const config = { ...defaultBotConfig, channels: ["whatsapp", "site"] as BotConfig["channels"], questions: [{ field: "occasion", text: { ru: "Повод?", kk: "Қандай мереке?" } }] };
    expect(await actions.saveBotAction({ mode: "fallback", ...config })).toEqual({ ok: "Сохранено" });
    expect(w.saved).toHaveLength(1);
    expect(w.saved[0]["bot.mode"]).toBe("fallback");
    expect(parseBotConfig(w.saved[0]["bot.config"])).toEqual(config);
    expect(w.audits).toEqual([["settings.update", "settings", "bot", { mode: "fallback", channels: ["whatsapp", "site"], questions: 1, faq: ["price", "how", "timing", "delivery", "payment", "examples", "language"], ai: false, sell: false, engine: "ai", takeover: true, invoice: false }]]);
  });

  it("бот продаёт: предоплата не больше цены печатной из «Цен и тарифов» (своей цены в счёте у бота нет)", async () => {
    const sell = (p: Partial<BotConfig["sell"]>) => ({ mode: "always" as const, ...defaultBotConfig, sell: { ...defaultBotConfig.sell, on: true, invoice: true, ...p } });
    expect(await actions.saveBotAction(sell({ prepay: 10000 }))).toEqual({ ok: "Сохранено" });
    expect(await actions.saveBotAction(sell({ prepay: 35000 }))).toEqual({ error: expect.stringMatching(/^Предоплата больше цены печатной книги \(30\s000 ₸\)$/u) });
    // Прежнее поле «цена в счёте бота» из старой формы не сохраняется и не поднимает потолок предоплаты.
    expect(await actions.saveBotAction({ ...sell({ prepay: 35000 }), sell: { ...sell({ prepay: 35000 }).sell, prices: { hardcover: 40000, digital: 0 } } } as never)).toEqual({ error: expect.stringMatching(/^Предоплата больше цены печатной книги/u) });
  });

  it("бот-продажник на AI: вопросы не обязательны; потолок беседы и указания проверяются; номер в указаниях — нет", async () => {
    const ai = (p: Partial<BotConfig["sell"]>, c: Partial<BotConfig> = {}) => ({ mode: "always" as const, ...defaultBotConfig, questions: [], ...c, sell: { ...defaultBotConfig.sell, on: true, engine: "ai" as const, ...p } });
    expect(await actions.saveBotAction(ai({ persona: "Говори тепло и коротко", takeover: false, maxTurns: 25 }))).toEqual({ ok: "Сохранено" });
    expect(parseBotConfig(w.saved[0]["bot.config"]).sell).toMatchObject({ engine: "ai", takeover: false, persona: "Говори тепло и коротко", maxTurns: 25 });
    // Шаблонному продажнику вопросы по-прежнему нужны.
    expect(await actions.saveBotAction(ai({ engine: "template" }))).toEqual({ error: "Добавьте хотя бы один вопрос" });
    expect(await actions.saveBotAction(ai({ maxTurns: 2 }))).toEqual({ error: "Потолок беседы — от 4 ответов" });
    expect(await actions.saveBotAction(ai({ persona: "Пиши на +7 701 555 44 33" }))).toEqual({ error: "В указаниях продажнику номер телефона — бот такое не отправляет" });
  });

  it("бот: включённый без вопросов или каналов, неизвестный режим — ошибка", async () => {
    expect(await actions.saveBotAction({ mode: "off_hours", ...defaultBotConfig, questions: [] })).toEqual({ error: "Добавьте хотя бы один вопрос" });
    expect(await actions.saveBotAction({ mode: "always", ...defaultBotConfig, channels: [] })).toEqual({ error: "Выберите хотя бы один канал" });
    expect(await actions.saveBotAction({ mode: "sometimes" as "always", ...defaultBotConfig })).toEqual({ error: expect.any(String) });
    expect(await actions.saveBotAction({ mode: "always", ...defaultBotConfig, waitMinutes: 0 })).toEqual({ error: "Ожидание менеджера — от 1 минуты" });
    expect(w.saved).toEqual([]);
  });

  it("бот: цена не из тарифов или номер в тексте — не сохраняется; переменные и строка акции — можно", async () => {
    const withPrice = (text: string) => ({ ...defaultBotConfig, faq: { ...defaultBotConfig.faq, price: { on: true, text: { ru: text, kk: "" } } } });
    expect(await actions.saveBotAction({ mode: "always", ...withPrice("Книга 40 000 ₸, сегодня 20 000") })).toEqual({
      error: "В ответе «Цена» (RU) число «40 000 ₸» не из «Цен и тарифов» — подставьте переменную, например {цена.печатная}, а скидку напишите процентом в строке «Акция»",
    });
    expect(await actions.saveBotAction({ mode: "always", ...withPrice("Звоните +7 701 555 44 33") })).toEqual({ error: "В ответе «Цена» (RU) номер телефона — бот такое не отправляет" });
    expect(await actions.saveBotAction({ mode: "always", ...withPrice("Печатная — {цена.печатная} (это 30 000 ₸). {акция}"), promo: { ru: "Сегодня скидка 25%", kk: "" } })).toEqual({ ok: "Сохранено" });
  });

  it("бот: в строке акции — проценты и слова; точная цена со скидкой (сумма в тенге) не сохраняется", async () => {
    expect(await actions.saveBotAction({ mode: "always", ...defaultBotConfig, promo: { ru: "Сегодня 20 000 вместо 40 000", kk: "" } })).toEqual({
      error: "В строке акции (RU) сумма «20 000» — бот называет только цены «от» из «Цен и тарифов»; скидку напишите процентом или словами",
    });
    expect(await actions.saveBotAction({ mode: "always", ...defaultBotConfig, promo: { ru: "Скидка 25% до конца дня", kk: "Бүгін 29к теңге" } })).toEqual({ error: expect.stringContaining("В строке акции (KK) сумма «29к»") });
    expect(w.saved).toEqual([]);
    expect(await actions.saveBotAction({ mode: "always", ...defaultBotConfig, promo: { ru: "Скидка 25% до 31.12.2026", kk: "31.12.2026 дейін 25% жеңілдік" } })).toEqual({ ok: "Сохранено" });
  });

  it("тест-режим: проверяет вход и отдаёт результат прогона", async () => {
    expect(await actions.previewBotAction({ config: defaultBotConfig, turns: [], workTime: true, client: "new", name: "" })).toEqual({ error: "Напишите сообщение клиента" });
    expect(await actions.previewBotAction({ config: defaultBotConfig, turns: [[{ text: "Здравствуйте", type: "text" }]], workTime: false, client: "order", name: "Айгерим" })).toMatchObject({ result: { turns: 1 } });
    expect(w.saved).toEqual([]);
  });
});

describe("Цены и тарифы", () => {
  const prices = (hardcover: string) =>
    form({ plan_digital_price: "9900", plan_digital_visible: "on", plan_hardcover_price: hardcover, plan_hardcover_extra: "17900", plan_hardcover_visible: "on", plan_premium_price: "35000", plan_premium_extra: "24900", addon_express_price: "5000", addon_giftwrap_price: "5000", delivery_courier_price: "2000", delivery_post_price: "3500", delivery_pickup_price: "0" });

  it("после сохранения — предупреждение, если в базе знаний или включённом ответе бота остались суммы не из цен", async () => {
    expect(await actions.savePricingAction({}, prices("30000"))).toEqual({ ok: expect.stringContaining("в счетах бота") });
    w.stored = { "ai.knowledge": "Печатная — 29 000 ₸", "bot.config": JSON.stringify({ ...defaultBotConfig, faq: { ...defaultBotConfig.faq, price: { on: true, text: { ru: "Печатная — 28 000 ₸", kk: "" } } } }) };
    const r = await actions.savePricingAction({}, prices("30000"));
    expect(r.ok).toContain("Сохранено");
    expect(r.warning?.replace(/\s/g, " ")).toContain("в базе знаний AI — 29 000 ₸");
    expect(r.warning?.replace(/\s/g, " ")).toContain("в ответе бота «Цена» (RU) — 28 000 ₸");
  });

  it("тарифы v2: форма без новых тарифов их не трогает (скрыты); с полями — сохраняет предоплату, рассрочку, зачёркнутую цену и лимиты", async () => {
    const saved = () => JSON.parse(w.saved.at(-1)!.catalog as string).plans;
    expect(await actions.savePricingAction({}, prices("30000"))).toMatchObject({ ok: expect.stringContaining("Сохранено") });
    expect(saved().standard).toEqual({ hidden: true });
    expect(saved().basic).toEqual({ hidden: true });
    const full = prices("30000");
    for (const [k, v] of Object.entries({ plan_standard_price: "31900", plan_standard_extra: "19000", plan_standard_visible: "on", plan_standard_prepayment: "12000", plan_standard_installmentMonthly: "3100", plan_standard_compareAtPrice: "0", plan_standard_pages: "50", plan_standard_photos: "25" })) full.set(k, v);
    expect(await actions.savePricingAction({}, full)).toMatchObject({ ok: expect.stringContaining("Сохранено") });
    expect(saved().standard).toEqual({ price: 31900, extraCopyPrice: 19000, hidden: false, prepayment: 12000, installmentMonthly: 3100, compareAtPrice: 0, pages: 50, photos: 25 });
    full.set("plan_standard_photos", "0");
    expect((await actions.savePricingAction({}, full)).error?.replace(/\s/g, " ")).toBe("Стандарт: лимит фото: укажите целое число от 1 до 1 000");
  });

  it("редактор тарифа: новый тариф — в customPlans со своим кодом; заводской — переопределение состава; ошибки — текстом", async () => {
    const saved = () => JSON.parse(w.saved.at(-1)!.catalog as string);
    const base = { price: 39900, hidden: true, features: { kinds: ["gift" as const], aiWriter: true, qr: false }, texts: { ru: { name: "Семейный" } } };
    const created = await actions.savePlanAction({ id: null, copyFrom: "basic", ...base });
    expect(created).toMatchObject({ ok: true, id: expect.stringMatching(/^t-[0-9a-f]{8}$/) });
    expect(saved().customPlans).toEqual([expect.objectContaining({ id: created.ok ? created.id : "", price: 39900, hidden: true, custom: true, features: expect.objectContaining({ kinds: ["gift"], aiWriter: true, qr: false, personalManager: true }), limits: { pages: 120, photos: 60 } })]);
    expect(await actions.savePlanAction({ id: null, ...base, texts: { ru: { name: " " } } })).toEqual({ ok: false, message: "Назовите тариф по-русски" });
    expect(await actions.savePlanAction({ id: "standard", price: 30900, hidden: true, features: { kinds: [] } })).toEqual({ ok: false, message: "Отметьте хотя бы один вид книги, который можно начать на тарифе" });
    expect(await actions.savePlanAction({ id: "standard", price: 30900, hidden: false, pages: 0, features: { kinds: ["gift", "blank"], ghostwriting: true } })).toMatchObject({ ok: true, id: "standard" });
    expect(saved().plans.standard).toMatchObject({ price: 30900, hidden: false, pages: 0, features: { kinds: ["gift", "blank"], ghostwriting: true } });
  });
});
