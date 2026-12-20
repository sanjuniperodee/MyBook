import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/shared/infrastructure/db";
import { afterCommit, executor, inTransaction, type Executor } from "@/shared/infrastructure/database";
import { crmSettings } from "@/shared/infrastructure/db/schema";
import { decryptSecret, encryptSecret, randomToken } from "@/shared/crypto";
import type { SettingsStore } from "@/shared/application";

interface Def {
  /** Хранится зашифрованным и никогда не отдаётся в браузер целиком. */
  secret?: boolean;
  /** Переменная окружения, которая переопределяет значение из админки. */
  env?: string;
  /** Переменная окружения со значением по умолчанию: админка может его изменить (адреса сервисов в docker compose). */
  envDefault?: string;
  default?: string;
}

export const settingDefs = {
  "wazzup.apiKey": { secret: true, env: "WAZZUP_API_KEY" },
  "wazzup.baseUrl": { env: "WAZZUP_API_URL", default: "https://api.wazzup24.com" },
  /** Токен в адресе вебхука: без него входящие запросы отклоняются. */
  "wazzup.webhookToken": { secret: true },
  /** Канал WhatsApp для первых сообщений клиентам (когда диалога ещё нет). */
  "wazzup.channelId": { env: "WAZZUP_CHANNEL_ID" },
  "telephony.provider": { env: "TELEPHONY_PROVIDER", default: "off" },
  "zadarma.key": { secret: true, env: "ZADARMA_KEY" },
  "zadarma.secret": { secret: true, env: "ZADARMA_SECRET" },
  "zadarma.baseUrl": { env: "ZADARMA_API_URL", default: "https://api.zadarma.com" },
  "pbx.token": { secret: true, env: "PBX_WEBHOOK_TOKEN" },
  /** Веб-телефон Zadarma в браузере: номер АТС (SIP-логин сотрудника = <номер АТС>-<внутренний номер>). */
  "zadarma.pbxId": { env: "ZADARMA_PBX_ID" },
  "zadarma.webphone": { default: "off" },
  /** Сколько бесплатных запросов к ИИ-дизайнеру на клиента за всё время (админка «ИИ-дизайнер»); 0 — только купленные. */
  "designAi.freeLimit": { default: "5" },
  /** ИИ-дизайнер включён: on | off (клиент видит «недоступен»). Отдельно от AI-помощника CRM. */
  "designAi.enabled": { default: "on" },
  /** Уровень модели Claude по сценариям: haiku | sonnet | opus (lib/book/design-ai/settings.ts); пусто — по умолчанию. */
  "designAi.tier.edit": {},
  "designAi.tier.draw": {},
  "designAi.tier.create": {},
  "designAi.tier.variants": {},
  "designAi.tier.review": {},
  /** Свои идентификаторы моделей по уровням (когда вышла новая модель); пусто — по умолчанию. */
  "designAi.model.haiku": {},
  "designAi.model.sonnet": {},
  "designAi.model.opus": {},
  /** Осмотр готовой работы картинкой: on | off. */
  "designAi.polish": { default: "on" },
  /**
   * AI-помощник при письме у клиента (оформить, улучшить, короче, длиннее, по просьбе): отдельно от корректора. Пустые
   * провайдер и модель — как у корректора; пустой флажок — как у корректора (так было, пока настройки были общими).
   */
  "writer.enabled": {},
  "writer.provider": {},
  "writer.model": {},
  /**
   * Лимиты AI на клиента (страница «Лимиты AI», server/clientAiLimits.ts): perTenMin — запросов за короткое окно в windowMin
   * минут (имя ключа осталось с тех пор, когда окно было всегда 10 минут), perDay — за длинное окно в dayHours часов.
   */
  "writer.perTenMin": { default: "10" },
  "writer.perDay": { default: "60" },
  "writer.windowMin": { default: "10" },
  "writer.dayHours": { default: "24" },
  "proofread.perTenMin": { default: "10" },
  "proofread.perDay": { default: "80" },
  "proofread.windowMin": { default: "10" },
  "proofread.dayHours": { default: "24" },
  /** Помощник в кабинете книги (вопросы клиента). */
  "help.perTenMin": { default: "20" },
  "help.perDay": { default: "60" },
  "help.windowMin": { default: "10" },
  "help.dayHours": { default: "24" },
  /** Свои лимиты AI отдельных клиентов: JSON { [userId]: { tools: { writer?: { short?, long? }, proofread?, help? }, note?, at, by } }. */
  "ai.userLimits": { default: "{}" },
  /** Через сколько минут без ответа клиенту чат считается просроченным. */
  "crm.slaMinutes": { default: "15" },
  /** Рабочее время: JSON { days: [1..7], from: "09:00", to: "21:00" }. */
  "crm.workHours": { default: '{"days":[1,2,3,4,5,6,7],"from":"09:00","to":"21:00"}' },
  /** С какого действия клиента на сайте заводить сделку: off | registered | book_started | book_half | book_ready. */
  "crm.autoDealFrom": { default: "book_started" },
  /** Реквизиты перевода Kaspi для клиентов (заказ, сертификат, счёт из чата): номер получателя и имя. Пусто — перевод не показываем. */
  "pay.transferPhone": { env: "TRANSFER_PHONE" },
  "pay.transferName": { env: "TRANSFER_NAME" },
  /** Через сколько минут не взятая заявка переходит следующему менеджеру по кругу; 0 — не передавать. */
  "crm.reassignMinutes": { default: "15" },
  /** Куда падает новая заявка по источнику: JSON { messenger | call | site | repeat: id этапа }; нет записи — первый этап воронки. */
  "crm.entryStages": { default: "{}" },
  /** В успешную сделку заказа можно влить заявку того же контакта, пришедшую не дальше N дней от её закрытия; 0 — нельзя (sales mergeRefusal). */
  "crm.mergeClosedDays": { default: "14" },
  /**
   * «Порядок в воронке»: заявка без оплаты сама идёт по этапам вслед за перепиской. JSON { on, workStageId, silentStageId,
   * silentDays, lostDays, lostReason } — см. shared/domain/stageOrder.
   */
  "crm.stageOrder": { default: "{}" },
  /**
   * «ИИ ведёт этапы»: JSON { on } — модель читает свежую переписку и сама двигает сделку между этапами разговора и в отказ
   * (с пометкой «ИИ», причиной и цитатой), остальное предлагает менеджеру кнопкой. См. shared/domain/aiStages.
   */
  "crm.aiStages": { default: "{}" },
  /** «ИИ в CRM»: все голосовые WhatsApp сразу в текст (модель «Голосовые и фото»): on | off. См. shared/domain/aiCrm. */
  "crm.aiTranscribe": { default: "off" },
  /** «ИИ в CRM»: кто из сотрудников ведёт переписку с телефона магазина → ответственный и автор сообщений: on | off. */
  "crm.aiManager": { default: "off" },
  /** «ИИ в CRM»: все свои поля сделки и имя клиента из переписки (пустое — сам, вписанное — предложением): on | off. */
  "crm.aiCard": { default: "off" },
  /** «ИИ в CRM»: обещания из переписки → задачи, выполненные — закрыть, просроченные без следов — поднять: on | off. */
  "crm.aiTasks": { default: "off" },
  /** «ИИ в CRM»: ожидаемая сумма сделки — цена, названная клиенту в переписке, пока бюджета нет: on | off (по умолчанию on). */
  "crm.aiPrice": { default: "on" },
  /** Как сотрудники называют себя в чатах: JSON { id: "Марат" } — по этим именам ИИ узнаёт, кто ведёт переписку. */
  "crm.staffChatNames": { default: "{}" },
  /** Заявки с новых номеров сначала попадают в «Неразобранное»: on | off. */
  "crm.unsorted": { default: "on" },
  /** Максимальная персональная скидка, которую менеджер может дать из чата, %. */
  "crm.maxDiscount": { default: "15" },
  /** Номер WhatsApp магазина: рекламные ссылки «написать в WhatsApp» и контакты сайта (футер, сертификат, оплата); пусто — заглушка из config/site.ts. */
  "crm.whatsappNumber": {},
  /** Подписи объявлений Meta в отчёте «Лендинг» («Ссылки и каналы»): JSON { id объявления: название }. */
  "marketing.adLabels": { default: "{}" },
  /** Лендинг «Книга о тех, кого любишь» (главная и /podarok): тексты, креативы, пиксель, файлы — JSON поверх PODAROK_DEFAULTS (lib/content/podarok.ts); пусто — по умолчанию. */
  "landing.podarok": {},
  /** Бот-автоответчик: off | fallback (если менеджер не ответил за N минут) | off_hours | always — по умолчанию (docs/features/bot-autoresponder.md). */
  "bot.mode": { default: "always" },
  /** Настройки бота: JSON BotConfig (каналы, вопросы и тексты ru/kk, частые вопросы, акция); старый { greeting, questions: [{ text, field }], finish } тоже читается. */
  "bot.config": {},
  /** Уроки AI-продажника (работа над ошибками): JSON [{ id, text, why, at, source }] — пишет ночной разбор и владелец. */
  "bot.lessons": {},
  /** Подборка материалов AI-продажника (фото, видео, пример книги): JSON BotMaterial[]; файлы — в хранилище bot-media/. */
  "bot.materials": {},
  /** У кого сейчас телефон WhatsApp магазина ({ id, name }): ответ с телефона забирает новую заявку на него. */
  "whatsapp.phoneHolder": {},
  /**
   * Текст автоприветствия WhatsApp Business (если оно включено в приложении): эхо с таким текстом — автоматическое, не
   * ответ человека. Пусто — автоприветствий нет, любое эхо с телефона магазина — ответ менеджера.
   */
  "whatsapp.autoGreeting": {},
  /** Когда правила автоматизаций пишут клиентам первыми: JSON { from, to } по Алматы (automation-15). Автоответ — в любое время. */
  "whatsapp.rulesWindow": { default: '{"from":"09:00","to":"21:00"}' },
  /** Сколько дней хранить записи разговоров WhatsApp; 0 — без срока. Старше — удаляются ежедневной уборкой. */
  "calls.recordingDays": { default: "90" },
  /** Замены doc_id GraphQL каталога WhatsApp (когда WhatsApp сменит запросы): JSON { add: "…", edit: "…", … }; пусто — из кода. */
  "whatsapp.catalogDocs": {},
  /** Каталог WhatsApp в чатах: JSON CatalogSettings (кнопка «Товар из каталога», тексты ссылки и подписи, валюта). */
  "whatsapp.catalog": {},
  /** Сколько сообщений клиентам от правил уходит за сутки; 0 — правила первыми не пишут. */
  "whatsapp.rulesDailyLimit": { default: "40" },
  /**
   * Какие автописьма клиентам без почты уходят в WhatsApp (automation-16): JSON-список из deadline, almost, unpaid, review.
   * Пусто — ни одно (всё, что пишет клиентам, приезжает выключенным).
   */
  "notify.whatsapp": { default: "[]" },
  /** Автозаполнение пустых полей сделки (дата события, для кого, повод) из переписки менеджера моделью помощника (bots-4). */
  "ai.autofill": { default: "on" },
  /** Утренняя сводка сотрудникам в начале смены (bots-11): on/off; день, за который она уже ушла (ГГГГ-ММ-ДД). */
  "crm.digest": { default: "on" },
  /**
   * Автописьма клиентам (напоминания «почти готово», «не оплачено», «срок», просьба об отзыве) — общий выключатель:
   * off — не уходят ни почтой, ни в WhatsApp, что бы ни было в notify.whatsapp.
   */
  "notify.auto": { default: "on" },
  /**
   * Награда за друга, купившего из чата по счёту (contacts-d7): on/off. Владельцу кода уходит письмо с промокодом — пишет
   * клиентам, поэтому приезжает выключенной.
   */
  "referral.chatReward": { default: "off" },
  "crm.digestDay": {},
  /**
   * Праздники для повторных продаж (правило «Приближается праздник»): JSON [{ id, date: "ММ-ДД", ru, kk }]. Пусто —
   * праздники РК по умолчанию (DEFAULT_HOLIDAYS в automation), «[]» — праздников нет.
   */
  "automation.holidays": {},
  /** Журнал ночных разборов бесед AI-продажника (последние 14). */
  "bot.coach": {},
  /** Ключи Web Push (создаются автоматически). */
  "push.vapidPublic": {},
  "push.vapidPrivate": { secret: true },
  /** AI-помощник: выбранный провайдер (anthropic | openai | deepseek | openrouter | custom), включён ли, база знаний для ответов. */
  "ai.provider": { env: "CRM_AI_PROVIDER", default: "anthropic" },
  "ai.enabled": { default: "on" },
  "ai.knowledge": {},
  /** Claude (Anthropic API): ключ, адрес API (для прокси), модель (пусто — по умолчанию). */
  "ai.apiKey": { secret: true, env: "ANTHROPIC_API_KEY" },
  "ai.baseUrl": { env: "CRM_AI_BASE_URL", default: "https://api.anthropic.com" },
  "ai.anthropic.model": {},
  /** ChatGPT (OpenAI API). */
  "ai.openai.apiKey": { secret: true, env: "OPENAI_API_KEY" },
  "ai.openai.baseUrl": { env: "OPENAI_BASE_URL" },
  "ai.openai.model": {},
  /** DeepSeek (OpenAI-совместимый API). */
  "ai.deepseek.apiKey": { secret: true, env: "DEEPSEEK_API_KEY" },
  "ai.deepseek.baseUrl": {},
  "ai.deepseek.model": {},
  /** OpenRouter: сотни моделей по одному ключу, в том числе бесплатные (…:free, openrouter/free). */
  "ai.openrouter.apiKey": { secret: true, env: "OPENROUTER_API_KEY" },
  "ai.openrouter.baseUrl": {},
  "ai.openrouter.model": {},
  /** Groq: бесплатный Whisper для расшифровки голосовых (и быстрые открытые модели). */
  "ai.groq.apiKey": { secret: true, env: "GROQ_API_KEY" },
  "ai.groq.baseUrl": {},
  "ai.groq.model": {},
  /**
   * Проверка текста в редакторе книги (AI-корректор): свой провайдер (пусто — как у AI-помощника) и своя модель
   * (пусто — модель провайдера), чтобы, например, корректор работал на бесплатной модели OpenRouter, а помощник — на Claude.
   */
  "proofread.enabled": { default: "on" },
  "proofread.provider": {},
  "proofread.model": {},
  /** Модель AI-продажника бота (режим «Продаёт», движок AI): свой провайдер и модель или (пусто) — как у AI-помощника. */
  "seller.provider": {},
  "seller.model": {},
  /**
   * Маршрутизация продажника (docs/features/bot-llm-routing.md): Claude — основная модель по уровням, остальные провайдеры —
   * запасные. on — Haiku / Sonnet / Opus по сложности хода; shadow — всегда уровень по умолчанию, выбор только в след и
   * метрики; off — как раньше: одна модель seller.provider / seller.model без запасных.
   */
  "seller.route": { env: "AI_SELLER_ROUTING", default: "on" },
  /** Модели уровней Claude (пусто — claude-haiku-5-5 / claude-sonnet-5-5 / claude-opus-5-5). */
  "seller.route.haiku": { env: "AI_MODEL_HAIKU" },
  "seller.route.sonnet": { env: "AI_MODEL_SONNET" },
  "seller.route.opus": { env: "AI_MODEL_OPUS" },
  /** Уровень по умолчанию: haiku | sonnet | opus. */
  "seller.route.default": { env: "AI_ROUTE_DEFAULT_TIER", default: "haiku" },
  /** Пороги очков сложности хода для Sonnet и Opus. */
  "seller.route.sonnetAt": { env: "AI_ROUTE_SONNET_AT", default: "1" },
  "seller.route.opusAt": { env: "AI_ROUTE_OPUS_AT", default: "6" },
  /** Сколько дополнительных запросов-эскалаций можно за один ход клиента (0–4). */
  "seller.route.maxExtra": { env: "AI_ROUTE_MAX_EXTRA", default: "2" },
  /** Потолок расходов на беседу (пусто — $0.50) и на сутки (пусто — без потолка), $; 0 — без потолка. На потолке — только Haiku. */
  "seller.route.budget": { env: "AI_ROUTE_BUDGET_USD" },
  "seller.route.dailyBudget": { env: "AI_ROUTE_DAILY_BUDGET_USD" },
  /** Прайс, $ за 1M токенов: JSON { "модель": { input, output, cacheRead, cacheWrite } } поверх цен по умолчанию. */
  "seller.route.prices": { env: "AI_ROUTE_PRICES" },
  /** Запасные провайдеры продажника по порядку: «openai,deepseek»; пусто — прежний провайдер продажника, если не Claude. */
  "seller.fallbacks": { env: "AI_SELLER_FALLBACKS" },
  /** Распознавание голосовых и фото клиента для AI-продажника: свой провайдер и модель или (пусто) — как у продажника. */
  "media.provider": {},
  "media.model": {},
  /** Любой OpenAI-совместимый сервер: Qwen, локальная модель и т. п. */
  "ai.custom.apiKey": { secret: true },
  "ai.custom.baseUrl": {},
  "ai.custom.model": {},
  /**
   * Исходящая почта (SMTP): письма клиентам о заказах, сброс пароля, письма менеджеров из CRM.
   * Переменные SMTP_* сервера действуют группой: если задан SMTP_HOST, настройки берутся только из них.
   */
  "mail.smtpHost": {},
  "mail.smtpPort": { default: "587" },
  /** true — TLS сразу (порт 465), false — STARTTLS, пусто — по порту. */
  "mail.smtpSecure": {},
  "mail.smtpUser": {},
  "mail.smtpPassword": { secret: true },
  /** Отправитель: «MyBooks <hello@mybook.kz>». */
  "mail.from": {},
  /** Куда отвечать на письма менеджеров (если не на адрес отправителя). */
  "mail.replyTo": {},
  /** Почта как канал: входящие по IMAP (ящик, куда клиенты пишут) и/или вебхуком почтового сервиса. */
  "email.imapHost": { env: "CRM_IMAP_HOST" },
  "email.imapPort": { env: "CRM_IMAP_PORT", default: "993" },
  "email.imapUser": { env: "CRM_IMAP_USER" },
  "email.imapPassword": { secret: true, env: "CRM_IMAP_PASSWORD" },
  "email.imapMailbox": { default: "INBOX" },
  /** UID последнего обработанного письма — чтобы не забирать старые письма повторно. */
  "email.imapLastUid": {},
  "email.webhookToken": { secret: true },
  /** Виджет на сайте: кнопки WhatsApp и «Перезвоните мне», онлайн-чат. */
  "widget.enabled": { default: "on" },
  "widget.chat": { default: "on" },
  "widget.help": { default: "on" },
  /** Безопасность CRM: обязательная 2FA для сотрудников и список разрешённых IP (по строке на адрес/подсеть). */
  "security.require2fa": { default: "off" },
  "security.ipAllowlist": {},
  /** Цены и видимость тарифов из админки («Цены и тарифы»): JSON CatalogOverrides (config/site.ts) поверх заводских значений. */
  "catalog.overrides": {},
  /** Регистрация новых клиентов на сайте: on | off (выключена — страница регистрации закрыта, ссылки скрыты). */
  "site.registration": { default: "on" },
  /** Открытка к заказу: on | off (выключена — при оформлении нет поля «Текст открытки», присланный текст не сохраняется). */
  "site.giftNote": { default: "on" },
  /** Предел фото в одной книге (CRM → «Сайт» → «Фото в книге»): целое от 1 до MAX_PHOTOS_CEILING. */
  "books.maxPhotos": { default: "140" },
  /** Реквизиты продавца для оферты, футера и упаковочного листа (админка → «Сайт»); пусто — заглушка из config/site.ts. */
  "site.legalName": {},
  "site.bin": {},
  "site.phone": {},
  /**
   * Оплата через Kaspi Pay (kaspi-pos-automation): адрес сервиса, включена ли оплата, сессия кассира (JSON после входа
   * по SMS-коду) и секрет подписи вебхуков — необязательный: без подписи уведомление лишь повод сверить счёт с Kaspi.
   */
  "kaspi.apiUrl": { envDefault: "KASPI_API_URL", default: "http://127.0.0.1:3010" },
  "kaspi.enabled": { default: "off" },
  /** Google Календарь сотрудников (доски задач): OAuth-клиент из Google Cloud Console; без него кнопки «Подключить» нет. */
  "google.clientId": { env: "GOOGLE_CLIENT_ID" },
  "google.clientSecret": { secret: true, env: "GOOGLE_CLIENT_SECRET" },
  "kaspi.session": { secret: true },
  "kaspi.webhookSecret": { secret: true, env: "KASPI_WEBHOOK_SECRET" },
  /** Сигнал «кассир Kaspi отключён»: через сколько минут подряд без кассира сообщать руководителям (0 — сразу). */
  "kaspi.alertAfterMinutes": { default: "5" },
  /** Что показала последняя проверка кассира (JSON KaspiWatchState): пишет проход планировщика при смене состояния. */
  "kaspi.watch": {},
  /**
   * WhatsApp: через Wazzup (по умолчанию) или свой шлюз GOWA (go-whatsapp-web-multidevice, номер привязывается по QR).
   * Для GOWA — адрес шлюза и логин:пароль его API (APP_BASIC_AUTH); вебхук устройства магазина сайт настраивает в шлюзе сам.
   */
  "whatsapp.provider": { envDefault: "WHATSAPP_PROVIDER", default: "wazzup" },
  "gowa.baseUrl": { envDefault: "GOWA_API_URL", default: "http://127.0.0.1:3020" },
  "gowa.basicAuth": { secret: true, envDefault: "GOWA_BASIC_AUTH" },
  /** Куда шлюз отправляет входящие (вебхук устройства магазина); пусто — адрес сайта + /api/integrations/gowa. */
  "gowa.callbackUrl": { envDefault: "GOWA_CALLBACK_URL" },
  /** Секрет подписи вебхука: сайт сам передаёт его шлюзу при подключении устройства. */
  "gowa.webhookSecret": { secret: true },
  /**
   * Звонки WhatsApp из CRM («on»): сотрудники звонят клиентам и отвечают на входящие прямо в браузере. Нужен шлюз со
   * звонками (deploy/gowa-beta-build.sh) и прокси аудиопотока в nginx (deploy/nginx-mybook.conf, /wa-call/audio).
   */
  "gowa.calls": { default: "off" },
  /** Когда история чатов шлюза последний раз загружалась в CRM (ISO): следующий проход берёт только обновившиеся чаты. */
  "gowa.historySyncedAt": {},
  /** Комиссии банка по формам оплаты сделки: JSON «форма → % с суммы» (Kaspi Рассрочка, Red…); пусто — по умолчанию. */
  "finance.fees": {},
  /** Налог с выручки, % (упрощённый режим): «Прибыль» считает его с денег периода строкой «Налоги». Пусто — не считать. */
  "finance.taxRate": {},
  /** Распределение прибыли (как в таблице ФИН): JSON { dividend: % дивиденда, reserve: заморозка ₸ в месяц, partners: на сколько человек делим }. */
  "finance.payout": {},
  /** План продаж по месяцам (РНП): JSON { "YYYY-MM": { "*" | id сотрудника: { leads, sales, amount } } }; см. shared/domain/salesPlan. */
  "sales.plan": {},
  /**
   * Мост с Sauda CRM (modules/integrations/sauda, README там же). sauda.enabled — off | on; его читают и триггеры БД
   * (миграция 0132), поэтому без переопределения из окружения. Ключ API и секреты — только в базе (шифр) или в окружении.
   */
  "sauda.enabled": { default: "off" },
  "sauda.baseUrl": { envDefault: "SAUDA_API_URL" },
  "sauda.apiKey": { secret: true, env: "SAUDA_API_KEY" },
  /** Id ключа API моста в Sauda: события с actor = этот ключ — эхо собственных правок. */
  "sauda.apiKeyId": { env: "SAUDA_API_KEY_ID" },
  "sauda.webhookSecret": { secret: true, env: "SAUDA_WEBHOOK_SECRET" },
  /** Секрет подписи блока call_webhook сценария «Предоплата → кабинет» (provision). */
  "sauda.provisionSecret": { secret: true, env: "SAUDA_PROVISION_SECRET" },
  /** Метка источника внешних id в Sauda. */
  "sauda.source": { default: "mybooks" },
  /** Сотрудник MyBooks ↔ участник Sauda: JSON { userId: memberId } (список участников ключу API Sauda не отдаёт). */
  "sauda.members": { default: "{}" },
  /** Соответствия настроек организации: JSON SaudaMapping (этапы, статусы заказов, свои поля, формы оплаты, товары-тарифы). */
  "sauda.mapping": { default: "{}" },
  /** Постоплата заказов кабинета через счёт Sauda: off | on (нужен включённый мост). */
  "sauda.orderPay": { default: "off" },
  /** Окно сверки «цифры сходятся», дней (по умолчанию 30); расхождения видны в «Мониторинге» (sauda.reconcile). */
  "sauda.reconcileDays": {},
} satisfies Record<string, Def>;

export type SettingKey = keyof typeof settingDefs;
const defs: Record<SettingKey, Def> = settingDefs;

/**
 * Кэш общий для процесса (globalThis): Next.js загружает модуль в разные слои бандла (страницы, server actions,
 * instrumentation), а контейнер — один на процесс. Иначе сохранение сбросило бы кэш только в своём слое.
 */
const store = globalThis as unknown as { __mybookSettings?: { at: number; values: Map<string, string> } | null };
const TTL_MS = 10_000;
// Only registered settings belong to this cache, not the append-only print-profile snapshots.
const cacheKeys = Object.keys(defs);

async function load() {
  const cache = store.__mybookSettings;
  if (cache && Date.now() - cache.at < TTL_MS) return cache.values;
  const rows = await db.select().from(crmSettings).where(inArray(crmSettings.key, cacheKeys));
  const values = new Map<string, string>();
  for (const r of rows) {
    const def = defs[r.key as SettingKey];
    if (!def) continue;
    const v = def.secret ? decryptSecret(r.value) : r.value;
    if (v !== null) values.set(r.key, v);
  }
  store.__mybookSettings = { at: Date.now(), values };
  return values;
}

function invalidateSettings() {
  store.__mybookSettings = null;
}

export async function getSetting(key: SettingKey): Promise<string> {
  const def = defs[key];
  const fromEnv = def.env ? process.env[def.env] : undefined;
  if (fromEnv) return fromEnv;
  return (await load()).get(key) ?? (def.envDefault ? process.env[def.envDefault] : undefined) ?? def.default ?? "";
}

export async function getSettings<K extends SettingKey>(keys: K[]): Promise<Record<K, string>> {
  const out = {} as Record<K, string>;
  for (const k of keys) out[k] = await getSetting(k);
  return out;
}

/** Задано ли значение переменной окружения (тогда поле в админке только для чтения). */
export const fromEnv = (key: SettingKey) => !!(defs[key].env && process.env[defs[key].env!]);

/**
 * Сохранить настройки: пустое значение — удалить ключ, остальные — upsert. Всё одной транзакцией и одним запросом
 * на вставку (B7): при ошибке не остаётся половины настроек. Внутри внешней транзакции — в ней же.
 */
export async function saveSettings(values: Partial<Record<SettingKey, string>>, actorId: string | null) {
  const entries = Object.entries(values) as [SettingKey, string][];
  const toDelete = entries.filter(([, v]) => v === "").map(([k]) => k);
  const rows = entries.filter(([, v]) => v !== "").map(([key, v]) => ({ key, value: defs[key].secret ? encryptSecret(v) : v, updatedById: actorId }));
  const write = async (tx: Executor) => {
    if (toDelete.length) await tx.delete(crmSettings).where(inArray(crmSettings.key, toDelete));
    if (rows.length)
      await tx
        .insert(crmSettings)
        .values(rows)
        .onConflictDoUpdate({ target: crmSettings.key, set: { value: sql`excluded.value`, updatedById: sql`excluded.updated_by_id`, updatedAt: new Date() } });
  };
  await inTransaction(() => write(executor()));
  // Внутри чужой транзакции кэш сбрасывается после её COMMIT, а не сейчас: иначе соседний запрос успел бы закэшировать
  // старые значения до фиксации. Своя транзакция уже зафиксирована — сброс сразу.
  afterCommit(invalidateSettings);
}

/** Токен вебхука: создаётся при первом обращении, чтобы адрес для провайдера был сразу готов. */
export async function ensureToken(key: "wazzup.webhookToken" | "pbx.token" | "email.webhookToken" | "kaspi.webhookSecret" | "gowa.webhookSecret"): Promise<string> {
  const existing = await getSetting(key);
  if (existing) return existing;
  const token = randomToken();
  await saveSettings({ [key]: token }, null);
  return token;
}

export async function deleteSetting(key: SettingKey) {
  await db.delete(crmSettings).where(eq(crmSettings.key, key));
  invalidateSettings();
}

/** Порт настроек для других модулей (src/shared/application): каждый объявляет только свои ключи. */
export const settingsStore: SettingsStore<SettingKey> = { get: getSetting, getMany: getSettings, save: saveSettings };

/** «••••1a2b» — для показа сохранённого секрета. */
export const maskSecret = (v: string) => (v ? `••••${v.slice(-4)}` : "");
