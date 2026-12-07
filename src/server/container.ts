import "server-only";
import { REMAINDER_TASK_PREFIX, remainderPaidResult } from "@/shared/domain/dealTasks";
import { bookKind } from "@/lib/content/kinds";
import { consoleLogger, systemClock, type Clock, type EventBus, type Mailer, type UnitOfWork } from "@/shared/application";
import { DrizzleUnitOfWork, InProcessEventBus, OutboxDispatcher } from "@/shared/infrastructure";
import { rootDb } from "@/shared/infrastructure/database";
import { deleteFile, putFile } from "@/shared/infrastructure/storage";
import { sql } from "drizzle-orm";
import { env } from "@/config/env";
import { createRateLimiter, createStepStore, redisHealthy } from "@/shared/infrastructure/redis";
import { SmtpMailer } from "@/shared/infrastructure/mail";
import { OrderingModule } from "@/modules/ordering";
import { IdentityModule, isPhoneEmail } from "@/modules/identity";
import { AccessModule } from "@/modules/access";
import { AuthoringModule } from "@/modules/authoring";
import { NotificationsModule } from "@/modules/notifications";
import { SalesModule, sourceFromChannel } from "@/modules/sales";
import { MessagingModule } from "@/modules/messaging";
import { missedCallMessage } from "@/modules/messaging/domain/gowa";
import { botInvoices } from "./deal-invoices";
import { TelephonyModule } from "@/modules/telephony";
import { MarketingModule } from "@/modules/marketing";
import { AssistantModule } from "@/modules/assistant";
import { ClientsModule } from "@/modules/clients";
import { BoardsModule } from "@/modules/boards";
import { ReportingModule } from "@/modules/reporting";
import { WorkspaceModule, getSettings, notifyMentions, smtpConfig, staffWith } from "@/modules/workspace";
import { FeedbackModule, reviewUrl, THANK_YOU, type StaffAlerts, type ThankYouPromos } from "@/modules/feedback";
import { ReferralsModule } from "@/modules/referrals";
import { SupportModule, ticketAlert } from "@/modules/support";
import { MonitoringModule } from "@/modules/monitoring";
import { IntegrationsModule } from "@/modules/integrations";
import { randomBytes as saudaRandom } from "node:crypto";
import { getPlan } from "@/config/site";
import { IdentityError } from "@/modules/identity/domain";
import type { MyBooksWriter } from "@/modules/integrations";
import { OPS_TEXT, opsText } from "@/shared/domain/opsHealth";
import { convertAudio } from "./audio-convert";
import { AutomationModule } from "@/modules/automation";
import { BookPreviewService, PrintFilesService, RenderProgress, pdfPageRaster, pdfRenderQueue, reactPdfRenderer, renderGiftPdf, storageFileStore, type BookRenderer } from "@/modules/production";
import { registerSubscriptions } from "./subscriptions";
import { createInvoiceAccess, type InvoiceAccess } from "./invoice-access";
import { kaspiConfig, whatsappSettings } from "./integration-settings";
import { whatsappCallGateway } from "./whatsapp-calls";
import { botSiteInfo } from "./bot-site";
import { referralPromos } from "./promo-ports";
import { requestOrigin } from "./rateLimit";
import { confirmDesignAiPurchase, findDesignAiPurchase } from "@/server/designAiStore";
import { confirmMediaPurchase, findMediaPurchase } from "@/server/answerFiles";

/**
 * Корень композиции: единственное место, где модули собираются из реализаций.
 * Слой представления (страницы, server actions, роуты) получает модули отсюда и
 * ничего не знает о БД, SMTP, PDF и прочей инфраструктуре.
 */
export class Container {
  readonly bus: EventBus = new InProcessEventBus(consoleLogger("events"));
  readonly outbox = new OutboxDispatcher(this.bus, consoleLogger("outbox"));
  readonly uow: UnitOfWork = new DrizzleUnitOfWork(this.outbox);
  readonly clock: Clock = systemClock;
  /** Лимиты частоты: Redis, если задан REDIS_URL (несколько экземпляров), иначе память процесса. */
  readonly rateLimiter = createRateLimiter();
  /** Почта по SMTP: настройки из «Интеграций» (переменные SMTP_* важнее); без них письма пишутся в лог. */
  readonly smtp = new SmtpMailer(smtpConfig);
  readonly mailer: Mailer = this.smtp;

  #ordering?: OrderingModule;
  #identity?: IdentityModule;
  #access?: AccessModule;
  #authoring?: AuthoringModule;
  #notifications?: NotificationsModule;
  #sales?: SalesModule;
  #automation?: AutomationModule;
  #messaging?: MessagingModule;
  #telephony?: TelephonyModule;
  #marketing?: MarketingModule;
  #assistant?: AssistantModule;
  #clients?: ClientsModule;
  #boards?: BoardsModule;
  #feedback?: FeedbackModule;
  #support?: SupportModule;
  #referrals?: ReferralsModule;
  #integrations?: IntegrationsModule;
  #invoiceAccess?: InvoiceAccess;
  #monitoring?: MonitoringModule;
  /** Отчёты — только чтение. */
  readonly reporting = new ReportingModule();
  readonly workspace = new WorkspaceModule();

  /** Наблюдаемость фона: пульс заданий, сводка «Фон и очереди», уведомление руководителей о сбое. */
  get monitoring(): MonitoringModule {
    return (this.#monitoring ??= new MonitoringModule({ clock: this.clock, logger: consoleLogger("monitoring"), settings: this.workspace.settings, notifier: this.workspace.notifier }));
  }

  /** Правила CRM работают со сделками через узкий порт продаж. */
  get automation(): AutomationModule {
    return (this.#automation ??= new AutomationModule({
      clock: this.clock,
      notifier: this.workspace.notifier,
      schedule: this.workspace.schedule,
      fields: this.workspace.fieldsReader,
      // Задача из правила — через сервис задач: с напоминанием о сроке, без ответственного — ничья (видят все).
      createTask: (t) => this.clients.tasks.createSystem(t),
      createCard: async (c) => !!(await this.boards.cards.createFromRule(c)),
      moveCard: (m) => this.boards.cards.moveFromRule(m),
      // Автоответ правила молчит, если диалог ведёт бот-квалификатор (иначе клиенту два автоответа подряд); текст с
      // реквизитами не уходит — заметка в сделку и руководителю. Первым правило пишет только в окне и в пределах
      // суточного лимита («Интеграции» → «Мессенджеры»).
      sendMessage: async (conversationId, text, opts) => {
        const r = await this.messaging.chats.sendAutomated(conversationId, text, opts);
        return !r ? "skipped" : r.status === "deferred" ? "deferred" : r.status === "error" ? "failed" : "sent";
      },
      canMessageNow: async () => !(await this.messaging.chats.ruleSendBlock()),
      // Готовый текст клиенту (правило «праздник») — запись CRM в истории сделки: клиенту не уходит, отправит менеджер.
      addNote: async (n) => void (await this.clients.notes.addSystemOnce(n)),
      // «Уведомить» с дублем в WhatsApp (automation-22): личным сообщением на номер сотрудника, ссылка — абсолютная.
      whatsappStaff: async (to, text) => {
        const ids = Array.isArray(to) ? to : await staffWith(to === "managers" ? "team.manage" : "deals.view");
        let sent = 0;
        for (const id of [...new Set(ids)]) {
          const phone = (await this.identity.accounts.account(id))?.phone;
          if (phone && (await this.messaging.sendToPhone(phone, text.replace(/\n(\/admin\S*)$/, `\n${env.appUrl}$1`)))) sent++;
        }
        return sent;
      },
      // Праздники для повторных продаж — «Интеграции» → CRM.
      settings: this.workspace.settings,
      sales: {
        nextRoundRobin: () => this.sales.routing.next(),
        assign: async (dealId, userId) => void (await this.sales.deals.assign(dealId, userId, { reason: "automation" })),
        move: async (dealId, stageId) => void (await this.sales.deals.move(dealId, stageId, null)),
        findOpenDealId: async (clientId) => (await this.sales.deals.findOpen({ clientId }))?.id ?? null,
        createDeal: (input) => this.sales.deals.create(input),
      },
    }));
  }

  /** Переписка создаёт и ведёт сделки через порт продаж, а правила на входящие — через движок автоматизаций. */
  get messaging(): MessagingModule {
    return (this.#messaging ??= new MessagingModule({
      bus: this.bus,
      clock: this.clock,
      settings: this.workspace.settings,
      notifier: this.workspace.notifier,
      live: this.workspace.live,
      schedule: this.workspace.schedule,
      fields: this.workspace.fieldsReader,
      smtpConfig,
      smtp: this.smtp,
      // Задачи бота и «Перезвоните мне» — через сервис задач: с напоминанием о сроке, без ответственного — ничья.
      // Ответ клиенту (из CRM или с телефона магазина) закрывает задачи «ответить» по сделке.
      tasks: { create: (t) => this.clients.tasks.createSystem(t), answered: (dealId) => this.clients.tasks.closeAnswered(dealId) },
      // Переписка с номерами действующих сотрудников (ответ на напоминание о задаче) — служебная, не заявки.
      staffPhones: () => this.access.queries.activeStaffPhones(),
      rules: {
        messageIncoming: async (ctx) => {
          await this.automation.engine.run("message.incoming", ctx);
          // Клиент написал в чат счёта, по которому доступ не ушёл, — отправить ещё раз (один раз); сбой не ломает приём.
          await this.invoiceAccess.onIncoming(ctx).catch((err) => console.error("[invoice-access] incoming", err));
        },
      },
      links: { fromText: (text) => this.marketing.service.attributionFromText(text), fromVisit: (input) => this.marketing.landing.attribute(input) },
      whatsapp: () => this.marketing.service.shopWhatsapp(),
      whatsappSettings,
      botInvoices,
      sales: {
        findClientByPhone: (phone) => this.sales.deals.findClientByPhone(phone),
        findOpenDeal: (opts) => this.sales.deals.findOpen(opts),
        createDeal: ({ channel, source, ...input }) => this.sales.deals.create({ ...input, source: source ?? sourceFromChannel(channel) }),
        setUtmIfEmpty: (dealId, utm) => this.sales.deals.setUtmIfEmpty(dealId, utm),
        acceptUnsorted: (dealId, authorId, how) => this.sales.deals.acceptUnsorted(dealId, authorId, how),
        claimNewLead: async (dealId, userId, how) => {
          const d = await this.sales.deals.findById(dealId);
          if (!d) return { claimed: false, previous: null };
          if (d.assigneeId === userId) {
            await this.sales.deals.acceptUnsorted(dealId, userId, how);
            return { claimed: true, previous: null };
          }
          const stage = await this.sales.deals.stage(d.stageId);
          const first = stage ? await this.sales.deals.stageOfKind("open", stage.pipelineId) : null;
          // Новая заявка: ещё в «Неразобранном», без ответственного или на первом этапе воронки.
          const fresh = d.unsorted || !d.assigneeId || (!!stage && first?.id === stage.id);
          if (!fresh) return { claimed: false, previous: null };
          await this.sales.deals.assign(dealId, userId, { reason: "accept", actorId: userId });
          await this.sales.deals.acceptUnsorted(dealId, userId, how);
          return { claimed: true, previous: d.assigneeId };
        },
        note: (deal, text) => this.sales.deals.note(deal, text, null),
        setField: (dealId, key, value) => this.sales.deals.setField(dealId, key, value),
        deal: (dealId) => this.sales.deals.findById(dealId),
        nextRoundRobin: () => this.sales.routing.next(),
      },
      // Бот-квалификатор: перед опросом смотрит сделку (этап, ответственный, заказ) и клиента (заказы, книги).
      botCrm: {
        deal: async (dealId) => {
          const d = await this.sales.deals.findById(dealId);
          if (!d) return null;
          const stage = await this.sales.deals.stage(d.stageId);
          const first = stage ? await this.sales.deals.stageOfKind("open", stage.pipelineId) : null;
          return {
            orderId: d.orderId,
            // Сколько по сделке уже оплачено (счета): если больше нуля — предоплату бот не предлагает.
            paid: await this.sales.payments.paidTotal(d.id),
            firstStage: !!stage && first?.id === stage.id,
            closed: !!stage && stage.kind !== "open",
            assigneeId: d.assigneeId,
            unsorted: d.unsorted,
            customFields: d.customFields,
            contactName: d.contactName,
            title: d.title,
            clientId: d.clientId,
          };
        },
        client: async (clientId) => {
          const [orders, books, profile] = await Promise.all([this.ordering.queries.userOrders(clientId), this.authoring.queries.userBooks(clientId), this.clients.clients.find(clientId)]);
          return { orders: orders.length, books: books.length, locale: null, name: profile?.name ?? null };
        },
        tag: async (dealId, tag) => void (await this.sales.deals.addTag(dealId, tag)),
        // Книги клиента в кабинете — для ответов бота «как это сделать у вас» (без текста книги: название и счётчики).
        books: async (clientId) =>
          (await this.authoring.queries.userBooks(clientId)).slice(0, 5).map(({ book, answered, total, words, photos }) => ({
            title: book.title,
            kind: bookKind(book.theme),
            theme: book.theme,
            status: book.status,
            answered: Number(answered) || 0,
            total: Number(total) || 0,
            words: Number(words) || 0,
            photos: Number(photos) || 0,
            coverDesigned: !!book.coverDesign,
            language: book.language,
          })),
        // Оплата для AI: платежи сделки — и ручные (менеджер), и онлайн по счетам из чата; у пакета книг — по всем его сделкам.
        payments: async ({ id, clientId, orderId }) => {
          const batch = await this.sales.batch.of(id);
          const ids = batch.length ? batch.map((b) => b.id) : [id];
          const [money, deal, rows, invoices, orders, gifts] = await Promise.all([
            this.sales.batch.money(id),
            this.sales.deals.findById(id),
            Promise.all(ids.map((x) => this.sales.payments.list(x))).then((r) => r.flat()),
            Promise.all(ids.map((x) => this.ordering.invoices.listFor(x))).then((r) => r.flat()),
            clientId ? this.ordering.queries.userOrders(clientId) : Promise.resolve([]),
            this.sales.agreedGifts.get(id),
          ]);
          return {
            gifts,
            repeat: deal?.repeatCount ?? 0,
            paid: money.paid,
            agreed: deal?.amount ?? 0,
            batchSize: money.size,
            payments: rows.map((p) => ({ amount: p.amount, kind: p.kind, method: p.method, at: p.paidAt.toISOString() })),
            invoices: invoices.map((inv) => {
              const s = inv.snapshot();
              return { number: s.number, amount: s.amount, purpose: s.purpose, status: s.status, method: s.paidMethod, at: s.createdAt.toISOString(), paidAt: s.paidAt?.toISOString() ?? null, viewedAt: s.viewedAt?.toISOString() ?? null };
            }),
            orders: orders.map((o) => ({ number: o.number, status: o.status, dealOrder: o.id === orderId })),
          };
        },
      },
      botSite: botSiteInfo,
      // Режим «Продаёт» с движком AI: отдельная модель продажника («Интеграции» → AI → «Модель продажника»).
      // Claude — основная модель по уровням (Haiku / Sonnet / Opus), остальные провайдеры — запасные.
      sellerModel: {
        configured: () => this.assistant.seller.configured(),
        complete: (input) => this.assistant.seller.complete(input),
        policy: () => this.assistant.seller.policy(),
        media: (input) => this.assistant.seller.media(input),
      },
      // Квалификатор: AI только понимает ответ, который бот не разобрал сам; тексты клиенту — шаблоны из настроек.
      brain: {
        understand: async (input) => {
          const r = await this.assistant.service.understandForBot(input);
          return r && { fields: r.fields, intents: r.intents, handoff: r.handoff, lang: r.lang };
        },
      },
    }));
  }

  /** Звонки создают сделки через порт продаж; спам-лист и шлюз звонков WhatsApp — из переписки, правила на пропущенные — из автоматизаций. */
  get telephony(): TelephonyModule {
    return (this.#telephony ??= new TelephonyModule({
      clock: this.clock,
      settings: this.workspace.settings,
      notifier: this.workspace.notifier,
      live: this.workspace.live,
      whatsapp: whatsappCallGateway(() => this.messaging.gowa, whatsappSettings.callsEnabled),
      isBlocked: (phone) => this.messaging.chats.isBlocked(phone),
      missedRules: (ctx) => this.automation.engine.run("call.missed", ctx),
      // Пропущенный звонок WhatsApp — строкой в переписку: бот ночью ответит «перезвоним» (о звонке уже уведомили).
      missedChat: (call) => this.messaging.chats.ingest(missedCallMessage(call), { anyWhatsappChannel: true, silent: true }),
      sales: {
        findClientByPhone: (phone) => this.sales.deals.findClientByPhone(phone),
        findOpenDealId: async (opts) => (await this.sales.deals.findOpen(opts))?.id ?? null,
        createCallDeal: (input) => this.sales.deals.create({ ...input, source: "call", unsorted: true }),
        dealOwner: (dealId) => this.sales.deals.findById(dealId),
        acceptDeal: (dealId, staffId, how) => this.sales.deals.acceptUnsorted(dealId, staffId, how),
      },
    }));
  }

  /** Персональные промокоды выпускает контекст заказов. */
  get marketing(): MarketingModule {
    return (this.#marketing ??= new MarketingModule({ clock: this.clock, settings: this.workspace.settings, promos: { issuePersonal: (input) => this.ordering.promos.issuePersonal(input) } }));
  }

  /** Приглашения: коды для друзей и награды — промокоды контекста заказов. */
  get referrals(): ReferralsModule {
    return (this.#referrals ??= new ReferralsModule({ mailer: this.mailer, clock: this.clock, logger: consoleLogger("referrals"), promos: referralPromos(this.ordering.promos, () => this.clock.now()) }));
  }

  /** Отзывы: благодарность — промокод контекста заказов, низкая оценка — уведомление тем, кто разбирает отзывы. */
  /** Порты Feedback из других контекстов (промокод — Ordering, сигнал сотрудникам — Workspace): одни для фасада и бэкенда на Nest (ADR 0014). */
  get feedbackPorts(): { promos: ThankYouPromos; alerts: StaffAlerts } {
    return {
      promos: { issue: async (input) => (await this.ordering.promos.issuePersonal(input))?.code ?? null },
      alerts: {
        lowRating: (r) =>
          this.workspace.notifier.notifyAllWith("reviews.manage", {
            kind: "system",
            title: `Отзыв ${r.rating}★ к заказу №${r.orderNumber} — свяжитесь с клиентом`,
            body: r.text ? `${r.authorName}: ${r.text}` : r.authorName,
            link: "/admin/reviews",
          }),
      },
    };
  }

  get feedback(): FeedbackModule {
    return (this.#feedback ??= new FeedbackModule({ uow: this.uow, clock: this.clock, logger: consoleLogger("feedback"), ...this.feedbackPorts }));
  }


  /**
   * Обращения: расшифровка и суть — AI-помощник, уведомление — WhatsApp магазина, звук из видео — ffmpeg; о новом
   * обращении узнают те, кто ведёт настройки CRM (разработчик и руководитель).
   */
  get support(): SupportModule {
    return (this.#support ??= new SupportModule({
      clock: this.clock,
      logger: consoleLogger("support"),
      appUrl: env.appUrl,
      ai: { transcribe: (input) => this.assistant.transcribeSupport(input), brief: (req) => this.assistant.briefly(req) },
      audio: (data) => convertAudio(data, "ogg"),
      messenger: { send: (phone, text) => this.messaging.sendToPhone(phone, text) },
      chats: {
        conversation: (id) => this.messaging.queries.conversation(id),
        messagesIn: (conversationId, ids) => this.messaging.queries.messagesIn(conversationId, ids),
        mediaBytes: (messageId) => this.messaging.media.bytes(messageId, 25_000_000).catch(() => null),
      },
      alerts: {
        created: (t) => this.workspace.notifier.notifyAllWith("settings.manage", { kind: "system", ...ticketAlert(t), link: `/admin/support/${t.number}` }),
      },
    }));
  }

  /** Доски задач: карточки — задачи CRM; уведомления и упоминания — рабочее пространство, права — Access. */
  get boards(): BoardsModule {
    return (this.#boards ??= new BoardsModule({
      clock: this.clock,
      live: this.workspace.live,
      appUrl: env.appUrl,
      // Ключи OAuth из «Интеграций» → CRM (переменные GOOGLE_CLIENT_* важнее); адреса — на сайте.
      googleConfig: async () => {
        const v = await getSettings(["google.clientId", "google.clientSecret"]);
        return v["google.clientId"] && v["google.clientSecret"] ? { clientId: v["google.clientId"], clientSecret: v["google.clientSecret"], redirectUri: `${env.appUrl}/api/integrations/google/callback`, webhookUrl: `${env.appUrl}/api/integrations/google/webhook` } : null;
      },
      notifier: {
        notify: (ids, n) => this.workspace.notifier.notify(ids, n),
        mentions: (text, authorId, authorName, link, where) => notifyMentions(text, authorId, authorName, link, where),
      },
      // Лента iCal: права сотрудника — как сейчас в CRM (отключили или сменили роль — лента это учтёт).
      staffContext: (account) => this.access.resolver.resolve(account as Parameters<AccessModule["resolver"]["resolve"]>[0]),
    }));
  }

  get clients(): ClientsModule {
    return (this.#clients ??= new ClientsModule({
      clock: this.clock,
      notifier: this.workspace.notifier,
      // Напоминания о задачах — личным сообщением сотруднику на его номер (users.phone), ссылка на задачу — абсолютная;
      // в WhatsApp — только в рабочее время (график CRM): ночное напоминание о сроке после начала смены ждёт её начала.
      schedule: this.workspace.schedule,
      messenger: {
        send: async (userId, text) => {
          const phone = (await this.identity.accounts.account(userId))?.phone;
          return phone ? this.messaging.sendToPhone(phone, text.replace(/\n(\/admin\S*)$/, `\n${env.appUrl}$1`)) : false;
        },
      },
      // Онбординг клиента ходит в identity и sales через порты — модули друг друга не знают.
      accounts: { provisionClient: (input) => this.identity.accounts.provisionClient(input) },
      sales: {
        stages: () => this.sales.queries.listStages(),
        createDeal: (input) => this.sales.deals.create(input),
        setAgreedPlan: async (dealId, plan) => void (await this.sales.agreedPlan.set(dealId, plan)),
        setAgreedGifts: async (dealId, gifts) => void (await this.sales.agreedGifts.set(dealId, gifts)),
        setAgreedCopies: async (dealId, copies) => void (await this.sales.agreedCopies.set(dealId, copies)),
        setBatch: (dealId, batchId, index, size) => this.sales.batch.set(dealId, batchId, index, size),
        tagDeal: async (dealId, tag) => void (await this.sales.deals.addTag(dealId, tag)),
        addPayment: (input) => this.sales.payments.add(input),
        // Клиент заведён из сделки: сделка и её переписка привязываются к аккаунту.
        linkClient: async (dealId, clientId) => {
          await this.sales.deals.linkClient(dealId, clientId);
          await this.messaging.chats.linkDealClient(dealId, clientId);
        },
        absorbRequests: (dealId, actorId) => this.sales.deals.absorbRequests(dealId, actorId),
        linkRequests: async (clientId, phone) => {
          for (const id of await this.sales.deals.linkRequests(clientId, phone)) await this.messaging.chats.linkDealClient(id, clientId);
        },
      },
      // Заметка «звонок/сообщение/письмо» в сделке — менеджер связался с клиентом: заявка принята в работу.
      deals: { accept: (dealId, staffId, how) => this.sales.deals.acceptUnsorted(dealId, staffId, how) },
    }));
  }

  get assistant(): AssistantModule {
    return (this.#assistant ??= new AssistantModule({ clock: this.clock, settings: this.workspace.settings, fields: this.workspace.fieldsReader, conversations: { messages: (conversationId, limit) => this.messaging.view.messages(conversationId, limit) } }));
  }

  get sales(): SalesModule {
    return (this.#sales ??= new SalesModule({
      uow: this.uow,
      clock: this.clock,
      logger: consoleLogger("sales"),
      settings: this.workspace.settings,
      schedule: this.workspace.schedule,
      // Принятые деньги: заметка в карточке клиента, журнал сотрудников и письмо клиенту — через порты.
      paymentEffects: {
        note: async (actor, input) => void (await this.clients.notes.add(actor, { kind: "note", text: input.text, dealId: input.dealId, clientId: input.clientId ?? undefined })),
        audit: (input) => this.access.audit.record(input),
        mailClient: async (input) => (await import("./client-mail")).mailPaymentToClient(this, input),
        markInvoicePaid: async (input) => void (await this.ordering.invoices.markPaidManually(input)),
        paidUp: async ({ dealId }) => void (await this.clients.tasks.closeOpenByPrefix({ dealId, prefix: REMAINDER_TASK_PREFIX, result: remainderPaidResult() })),
      },
      notifier: {
        notify: (userIds, n) => this.workspace.notifier.notify(userIds, n),
        owners: (n) => this.workspace.notifier.notifyAllWith("team.manage", n),
      },
      // Счета из чата живут в заказах: слияние сделок переносит их, удаление сделки их учитывает — в транзакции продаж.
      invoices: {
        moveAll: (input) => this.ordering.invoiceLifecycle.moveAll(input),
        holdForDelete: (dealId) => this.ordering.invoiceLifecycle.holdForDelete(dealId),
        purgeClosed: (dealId) => this.ordering.invoiceLifecycle.purgeClosed(dealId),
      },
    }));
  }

  get notifications(): NotificationsModule {
    return (this.#notifications ??= new NotificationsModule({
      mailer: this.mailer,
      clock: this.clock,
      reviews: { url: reviewUrl, thankYouPercent: THANK_YOU.percent },
      // Автописьма клиентам без почты — в их переписку WhatsApp, как сообщения правил (окно, лимит, стоп-лист).
      chat: { send: (clientId, text, rule) => this.messaging.chats.sendToClient(clientId, text, { rule }) },
      settings: this.workspace.settings,
    }));
  }

  get authoring(): AuthoringModule {
    return (this.#authoring ??= new AuthoringModule({ uow: this.uow, clock: this.clock, bus: this.bus, orders: { bookHasOrders: (bookId) => this.ordering.queries.bookHasOrders(bookId) }, mailer: this.mailer }));
  }

  get identity(): IdentityModule {
    return (this.#identity ??= new IdentityModule({ uow: this.uow, clock: this.clock, steps: createStepStore(), mailer: this.mailer }));
  }

  /** Access пользуется учётными записями Identity через узкий порт — модули не импортируют друг друга. */
  get access(): AccessModule {
    return (this.#access ??= new AccessModule({
      settings: this.workspace.settings,
      login: { isPhoneEmail },
      origin: requestOrigin,
      accounts: {
        create: (input) => this.identity.accounts.provision(input),
        setPassword: (userId, password) => this.identity.accounts.setPassword(userId, password),
        revokeSessions: (userId) => this.identity.auth.revokeAllSessions(userId),
        resetTwoFactor: (userId) => this.identity.accounts.resetTwoFactorByAdmin(userId),
      },
    }));
  }
  #printFiles?: PrintFilesService;
  #previews?: BookPreviewService;
  #renderer?: BookRenderer;
  #renderProgress?: RenderProgress;

  /** Рендер PDF читает книгу через read-модель Authoring, а не таблицы напрямую. */
  private get renderer(): BookRenderer {
    return (this.#renderer ??= reactPdfRenderer((bookId) => this.authoring.queries.bundle(bookId)));
  }

  /** Ход сборок PDF — один на процесс: его показывают экраны заказа и предпросмотра. */
  get renderProgress(): RenderProgress {
    return (this.#renderProgress ??= new RenderProgress(storageFileStore));
  }

  get printFiles(): PrintFilesService {
    return (this.#printFiles ??= new PrintFilesService(this.renderer, storageFileStore, pdfRenderQueue, consoleLogger("production"), this.renderProgress));
  }

  get previews(): BookPreviewService {
    return (this.#previews ??= new BookPreviewService(this.renderer, storageFileStore, pdfRenderQueue, pdfPageRaster, consoleLogger("production"), (bookId) => this.ordering.queries.bookPaid(bookId), undefined, this.renderProgress));
  }

  /** Мосты с внешними системами: Sauda CRM (src/modules/integrations/sauda/README.md). */
  get integrations(): IntegrationsModule {
    return (this.#integrations ??= new IntegrationsModule({ uow: this.uow, logger: consoleLogger("sauda"), settings: this.workspace.settings, mybooks: saudaWriter(this) }));
  }

  get ordering(): OrderingModule {
    return (this.#ordering ??= new OrderingModule({
      uow: this.uow,
      bus: this.bus,
      clock: this.clock,
      logger: consoleLogger("ordering"),
      // Сборка файлов после оплаты — с пульсом: сбой виден в «Фон и очереди» («Файлы для печати»), а не только в логе.
      printFiles: {
        prepare: (job, opts) => this.printFiles.prepare(job, opts),
        fingerprint: (bookId) => this.printFiles.fingerprint(bookId),
        importClientFiles: (job, files) => this.printFiles.importClientFiles(job, files),
        warmUp: (job) => this.monitoring.pulses.track("print.warmup", () => this.printFiles.warmUp(job), (r) => (r.status === "failed" ? opsText(OPS_TEXT.printFailed, { n: job.number }) : null)),
      },
      giftPdf: { render: renderGiftPdf },
      mailer: this.mailer,
      books: {
        checkoutInfo: (bookId, userId, locale) => this.authoring.ordering.checkoutInfo(bookId, userId, locale),
        lockForOrder: (bookId) => this.authoring.ordering.lockForOrder(bookId),
        unlock: (bookId) => this.authoring.ordering.unlock(bookId),
        toggleEditing: (bookId) => this.authoring.ordering.toggleEditing(bookId),
        isOpenForEdits: (bookId) => this.authoring.ordering.isOpenForEdits(bookId),
      },
      agreements: { agreementFor: (userId) => this.sales.agreementFor(userId), attachOrder: (dealId, orderId) => this.sales.attachAgreementOrder(dealId, orderId) },
      kaspiConfig,
      // Пакеты ИИ-дизайнера: покупка и начисление запросов — у дизайнера, оплата — общая через Kaspi.
      aiPacks: { find: findDesignAiPurchase, confirm: confirmDesignAiPurchase },
      // Минуты для своих видео и аудио: покупка и лимит — у файлов книги, оплата — общая через Kaspi.
      mediaPacks: { find: findMediaPurchase, confirm: confirmMediaPurchase },
      // Постоплата заказов через счёт Sauda (мост, выключен по умолчанию): попытки с externalId «ext:…».
      externalOrderPay: {
        active: () => this.integrations.sauda.orderPay.active(),
        issue: (input) => this.integrations.sauda.orderPay.issue(input),
        details: (externalId) => this.integrations.sauda.orderPay.details(externalId),
        cancel: (externalId) => this.integrations.sauda.orderPay.cancel(externalId),
      },
      // Слежка за кассиром Kaspi: состояние и порог тревоги — в настройках, тревога — руководителям.
      settings: this.workspace.settings,
      notifier: this.workspace.notifier,
      // Счёт из чата читает сделку и пишет её деньги через порт продаж.
      invoiceSales: {
        deal: async (dealId) => {
          const d = await this.sales.deals.findById(dealId);
          if (!d) return null;
          const stage = await this.sales.deals.stage(d.stageId);
          // Деньги пакета (клиент оплатил сразу несколько книг) лежат в сделке счёта, а делятся между книгами при расчёте: счёт видит пакет целиком.
          const batch = await this.sales.batch.money(d.id);
          return { id: d.id, number: d.number, title: d.title, clientId: d.clientId, assigneeId: d.assigneeId, amount: d.amount, paid: batch.size ? batch.paid : await this.sales.payments.paidTotal(d.id), batchSize: batch.size, orderId: d.orderId, closed: !!stage && stage.kind !== "open", gifts: await this.sales.agreedGifts.get(d.id), copies: await this.sales.agreedCopies.get(d.id) };
        },
        setAgreement: async (dealId, { plan, agreedTotal, count, copies, gifts, actorId }) => {
          await this.sales.agreedPlan.set(dealId, plan);
          // Тираж — до пакета: копии сделки его наследуют.
          await this.sales.agreedCopies.set(dealId, copies ?? 1);
          // Бесплатное по договорённости — в сделку (до пакета: копии сделки его наследуют).
          await this.sales.changeAgreedGifts(dealId, gifts, actorId, "invoice");
          await this.sales.deals.setAgreedTotal(dealId, agreedTotal, actorId);
          // Несколько книг — сделка становится пакетом (копии под остальные книги).
          if (count > 1) await this.sales.splitIntoBatch(dealId, count, actorId);
        },
        acceptOnline: async (input) => {
          const row = await this.sales.payments.addOnline(input);
          return row ? { paymentId: row.id } : null;
        },
      },
    }));
  }

  /**
   * После оплаты счёта из чата: клиент находится или заводится по номеру чата, сделка, переписка и деньги привязываются,
   * доступ в кабинет уходит в тот же чат (проход планировщика), заметки и уведомления — подписчики событий счёта.
   */
  get invoiceAccess(): InvoiceAccess {
    return (this.#invoiceAccess ??= createInvoiceAccess(this));
  }

  /** Состояние инфраструктуры для /api/health: Redis (null — не настроен) и очередь событий outbox. */
  /** База отвечает (для мониторинга). */
  async databaseHealthy() {
    try {
      await rootDb.execute(sql`select 1`);
      return true;
    } catch {
      return false;
    }
  }

  /** Хранилище файлов доступно на запись. */
  async storageHealthy() {
    try {
      await putFile("cache/health-check", "ok");
      await deleteFile("cache/health-check");
      return true;
    } catch {
      return false;
    }
  }

  async infraHealth() {
    const [redis, outbox] = await Promise.all([redisHealthy(), this.outbox.stats().catch(() => null)]);
    return { redis, outbox };
  }

  /** Создать все модули сразу — чтобы их подписки на события были зарегистрированы до первой команды. */
  boot(): this {
    void this.ordering;
    void this.identity;
    void this.access;
    void this.authoring;
    void this.sales;
    void this.automation;
    registerSubscriptions(this);
    return this;
  }
}

const saudaLocalePrefix = (locale: string) => (locale === "kk" ? "/kk" : "");

/**
 * Корень композиции моста Sauda: запись правок из Sauda в MyBooks — только через фасады модулей (продажи, клиенты,
 * личность, тарифы, заказы). Мост вызывает эти методы внутри своей транзакции с пометкой origin='sauda'.
 */
export function saudaWriter(c: Container): MyBooksWriter {
  return {
    clientsByPhone: async (phone) => (await c.identity.accounts.clientsByPhone(phone)).map((u) => ({ id: u.id, name: u.name, phone: u.phone, locale: u.locale })),
    clientsByOtherPhones: async (phone) => (await c.clients.accountsByOtherPhones(phone)).filter((u) => u.role === "user").map((u) => ({ id: u.id })),
    createClient: async (input) => {
      try {
        const made = await c.clients.onboarding.onboardFromPayment({ ...input, channel: "sauda", password: saudaRandom(24).toString("base64url") });
        return { id: made.clientId };
      } catch (err) {
        if (IdentityError.is(err) && err.code === "exists") return { existingId: (err as unknown as { existingId?: string }).existingId ?? null };
        throw err;
      }
    },
    renameClient: async (id, name) => {
      const user = await c.identity.accounts.account(id);
      if (user) await c.identity.accounts.updateProfile(id, name, user.phone);
    },

    createDeal: async (input) => {
      const d = await c.sales.deals.create({
        title: input.title,
        source: "manual",
        clientId: input.clientId,
        contactName: input.contactName,
        contactPhone: input.contactPhone,
        amount: input.amount,
        assigneeId: input.assigneeId,
        ...(input.stageId ? { stageId: input.stageId } : {}),
        agreedPlan: input.agreedPlan,
      });
      return { id: d.id };
    },
    editDeal: async (id, patch) => {
      const d = await c.sales.deals.findById(id);
      if (!d) return;
      await c.sales.deals.edit(id, { title: patch.title ?? d.title, contactName: d.contactName, amount: patch.amount ?? d.amount, source: d.source, tags: d.tags, customFields: d.customFields }, null, null);
    },
    moveDeal: async (id, stageId, lostReason) => void (await c.sales.deals.move(id, stageId, null, lostReason)),
    assignDeal: async (id, userId) => void (await c.sales.deals.assign(id, userId, { reason: "manual" })),
    linkDealClient: async (id, clientId) => {
      await c.sales.deals.linkClient(id, clientId);
      await c.sales.payments.assignClient(id, clientId);
    },
    setAgreedPlan: async (id, plan) => void (await c.sales.agreedPlan.set(id, plan)),

    createTask: async (input) =>
      void (await c.clients.tasks.createSystem({ title: input.title, kind: "task", dueAt: input.dueAt, dealId: input.dealId, clientId: input.clientId, assigneeId: input.assigneeId })),
    completeTask: async (id, result) => void (await c.clients.tasks.completeByAi(id, result)),

    recordDealPayment: async (input) => {
      const row = await c.sales.payments.add({ dealId: input.dealId, clientId: input.clientId, amount: input.amount, paidAt: input.paidAt, note: input.note, createdById: null, payForm: input.payForm, requestKey: input.key });
      return { id: row.id };
    },
    recordDealRefund: async (input) => {
      const row = await c.sales.payments.refund({ dealId: input.dealId, clientId: input.clientId, amount: input.amount, paidAt: input.paidAt, note: input.note, createdById: null, requestKey: input.key });
      return { id: row.id };
    },
    removeDealPayment: (id) => c.sales.payments.remove(id),

    orderPaid: (externalId) => c.ordering.kaspi.onExternalPaid(externalId),

    issueRights: async (input) => {
      const r = await c.authoring.tariffs.issueForPaidInvoice({ dealId: input.dealId, invoiceId: null, userId: input.userId, plan: input.plan, booksCount: input.books });
      return { issued: r.issued.length };
    },
    accessLink: async (userId, ttlMs) => {
      const user = await c.identity.accounts.account(userId);
      const link = await c.identity.auth.issueAccessLink(userId, ttlMs);
      return { url: `${env.appUrl}${saudaLocalePrefix(user?.locale ?? "ru")}/reset/${link.token}`, login: link.login };
    },
    clientUrl: () => `${env.appUrl}/books`,
    isPlan: (id) => !!getPlan(id),
  };
}

const g = globalThis as unknown as { __mybookContainer?: Container };

/** Контейнер приложения (один на процесс). */
export function container(): Container {
  return (g.__mybookContainer ??= new Container().boot());
}
