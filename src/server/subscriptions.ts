import { SAUDA_CHANGED, type SaudaChanged } from "@/modules/integrations";
import "server-only";
import { systemActor } from "@/shared/application";
import {
  DEAL_INVOICE_CLOSE_REASONS,
  dealInvoiceCancelledNote,
  type DealInvoiceClaimed,
  type DealInvoiceExtraMoney,
  type DealInvoicePaid,
  type DealInvoiceViewed,
  type LayoutApproved,
  type OrderCancelled,
  type OrderOverpaid,
  type OrderPaid,
  type OrderPlaced,
  type OrderRepriced,
  type OrderStatusChanged,
  type PaymentClaimed,
  type PostpayDue,
  type TrackingAdded,
} from "@/modules/ordering";
import type { UserRegistered } from "@/modules/identity";
import type { BookProgressed, BookStarted, PlanLimitReached } from "@/modules/authoring";
import type { DealAssigned, DealClosed, DealCreated, DealStageChanged } from "@/modules/sales";
import { messagesFor } from "@/i18n/messages";
import { recipientPolicy } from "@/lib/content/kinds";
import { orderRuleSubject } from "@/shared/domain/orders";
import { REMAINDER_TASK_PREFIX, remainderClosedNote, remainderPaidResult } from "@/shared/domain/dealTasks";
import { isOrderRuleStatus } from "@/modules/automation/domain/meta";
import { runInBackground } from "@/shared/infrastructure/background";
import { getSetting } from "@/modules/workspace";
import { stageTaskDue } from "@/shared/domain/stageWork";
import { fromZonedTime, zonedDay } from "@/shared/domain/time";
import { registerClientPushSubscriptions } from "./client-push";
import type { Container } from "./container";
import { planName } from "@/i18n/labels";
import { bookEntitlements, limitsExceeded, type LimitKind } from "@/shared/domain/entitlements";

/**
 * Связи между контекстами через доменные события. Подписчик живёт на стороне потребителя:
 * «Заказы» не знают о CRM, а продажи и автоматизации реагируют на их события.
 * Подписчики одного события вызываются по порядку регистрации.
 */
export function registerSubscriptions(c: Container) {
  const rules = () => c.automation.engine;
  const notify = () => import("@/modules/workspace");

  // ─── заказы → воронка продаж и правила CRM ───────────────────────────────
  // Сделка заказа — для правил: сообщение клиенту ищет её переписку, а пропуск пишется заметкой в неё.
  // У заказа может быть несколько сделок (пакет книг): byOrder отдаёт их по порядку создания — берём первую, всегда одну и ту же.
  const orderDeal = async (orderId: string) => (await c.sales.deals.byOrder(orderId))[0]?.id ?? null;
  c.bus.subscribe<OrderPlaced>("ordering.order_placed", (e) => c.sales.funnel.orderCreated({ id: e.payload.orderId, ...e.payload, amount: e.payload.amount + (e.payload.prepaid ?? 0), dealId: e.payload.agreementDealId ?? null }).then(() => undefined), "crm.deal.order_created");
  // Ответственный заказа — ответственный его сделки (deals-d15): фильтр «мои» в заказах и на доске производства. Только
  // что оформленный заказ ничей; сотрудник, которого уже нет, — заказ остаётся ничьим.
  c.bus.subscribe<OrderPlaced>(
    "ordering.order_placed",
    async (e) => {
      const deal = (await c.sales.deals.byOrder(e.payload.orderId))[0];
      if (deal?.assigneeId) await c.ordering.orders.assign(e.payload.orderId, deal.assigneeId, systemActor("crm")).catch((err) => console.error("[crm] order assignee", err));
    },
    "crm.order.assignee",
  );
  // После привязки заказа к сделке (подписчики — по порядку регистрации).
  c.bus.subscribe<OrderPlaced>(
    "ordering.order_placed",
    async (e) => rules().run("order.created", { subject: e.payload.orderId, orderId: e.payload.orderId, clientId: e.payload.userId, dealId: await orderDeal(e.payload.orderId) }),
    "crm.automation.order_created",
  );
  // Статус заказа — один раз на статус (откат и повторный перевод клиенту не повторяются); трек — один раз на номер
  // (исправили опечатку — клиент получит верный). Событие правил — только «В печати», «Отправлен», «Доставлен»: откат в
  // «Оплачен» или «Ждёт оплаты» клиенту не сообщается (оплату ловит «Заказ оплачен»), даже правилом «любой статус».
  c.bus.subscribe<OrderStatusChanged>(
    "ordering.order_status_changed",
    async (e) => {
      const p = e.payload;
      if (!isOrderRuleStatus(p.to)) return;
      await rules().run("order.status_changed", { subject: orderRuleSubject.status(p.orderId, p.to), orderId: p.orderId, clientId: p.userId, dealId: await orderDeal(p.orderId), orderStatus: p.to });
    },
    "crm.automation.order_status_changed",
  );
  // Статус заказа → сделка по воронке оплаченных: «В печати», «Отправлен», «Получил книгу» (только вперёд).
  c.bus.subscribe<OrderStatusChanged>("ordering.order_status_changed", (e) => c.sales.funnel.orderStatusChanged(e.payload.orderId, e.payload.to), "crm.deal.order_status");
  c.bus.subscribe<TrackingAdded>(
    "ordering.tracking_added",
    async (e) => {
      const p = e.payload;
      await rules().run("order.tracking_added", { subject: orderRuleSubject.track(p.orderId, p.trackingNumber), orderId: p.orderId, clientId: p.userId, dealId: await orderDeal(p.orderId) });
    },
    "crm.automation.order_tracking_added",
  );
  c.bus.subscribe<OrderPaid>(
    "ordering.order_paid",
    async (e) => {
      const dealId = await c.sales.funnel.orderPaid({ id: e.payload.orderId, userId: e.payload.userId, amount: e.payload.amount + (e.payload.prepaid ?? 0) });
      await rules().run("order.paid", { subject: e.payload.orderId, orderId: e.payload.orderId, clientId: e.payload.userId, dealId });
    },
    "crm.deal.order_paid",
  );
  // Заказ оплачен — остаток по договорённости получен: задача «Получить остаток …» сделки больше не нужна (обращение
  // владельца 27.11, Д1913: оплачено полностью, а задача висела). Закрывается с итогом и записью в ленту.
  c.bus.subscribe<OrderPaid>(
    "ordering.order_paid",
    async (e) => {
      for (const d of await c.sales.deals.byOrder(e.payload.orderId)) {
        const closed = await c.clients.tasks.closeOpenByPrefix({ dealId: d.id, prefix: REMAINDER_TASK_PREFIX, result: remainderPaidResult(e.payload.number) });
        if (closed) await c.sales.deals.note({ id: d.id, clientId: d.clientId }, remainderClosedNote(e.payload.number), null);
      }
    },
    "crm.tasks.remainder_paid",
  );
  // Сумма заказа изменилась — сумма его сделки тоже (итог заказа с предоплатой по сделке, как при оформлении).
  c.bus.subscribe<OrderRepriced>(
    "ordering.order_repriced",
    (e) => c.sales.funnel.orderRepriced({ id: e.payload.orderId, number: e.payload.number, total: e.payload.amount + (e.payload.prepaid ?? 0), previousTotal: e.payload.previousAmount + (e.payload.prepaid ?? 0) }),
    "crm.deal.order_repriced",
  );
  c.bus.subscribe<OrderCancelled>("ordering.order_cancelled", (e) => c.sales.funnel.orderCancelled(e.payload.orderId, e.payload.number), "crm.deal.order_cancelled");

  // ─── заказы → ответственному менеджеру сделки: клиент оформил заказ или сообщил об оплате ──
  const tellManager = async (orderId: string, title: (dealNumber: number) => string, body: (dealTitle: string) => string) => {
    for (const d of await c.sales.deals.byOrder(orderId)) {
      if (d.assigneeId) await (await notify()).notify([d.assigneeId], { kind: "deal", title: title(d.number), body: body(d.title), link: `/admin/deals/${d.id}` });
    }
  };
  c.bus.subscribe<OrderPlaced>(
    "ordering.order_placed",
    (e) => tellManager(e.payload.orderId, (n) => `Клиент оформил заказ №${e.payload.number} (сделка Д${n})`, (t) => `${t}${e.payload.prepaid ? ` · предоплата ${e.payload.prepaid.toLocaleString("ru-RU")} ₸ учтена` : ""}`),
    "crm.notify.order_placed",
  );
  // Деньги по заказу требуют решения: переплата (возврат или зачёт) и постоплата после доставки — задача ответственному
  // сделки со сроком «2 рабочих часа» (ночью — к 11:00 утра) и напоминанием. Ответственного нет — задача ничья: её видят
  // все в «Просрочено» и в бейдже, напоминание — всем с deals.view (tasks-d4). Повтор события (outbox повторяет упавший
  // подписчик) задачу не дублирует, а уведомление дойдёт.
  const ORDER_TASK_WORK_MIN = 120;
  const orderTask = async (orderId: string, title: string) => {
    for (const d of await c.sales.deals.byOrder(orderId)) {
      const dueAt = await c.workspace.schedule.addWorkMinutes(c.clock.now(), ORDER_TASK_WORK_MIN);
      await c.clients.tasks.createSystem({ title, kind: "task", dueAt, orderId, dealId: d.id, assigneeId: d.assigneeId, once: true });
      await (await notify()).staffNotifier.notifyOwnerOr(d.assigneeId, "orders.view", { kind: "task", title, body: d.title, link: `/admin/deals/${d.id}` });
    }
  };
  c.bus.subscribe<OrderOverpaid>("ordering.order_overpaid", (e) => orderTask(e.payload.orderId, `Переплата ${e.payload.overpaid.toLocaleString("ru-RU")} ₸ по заказу №${e.payload.number} — оформите возврат или зачёт`), "crm.task.order_overpaid");
  c.bus.subscribe<PostpayDue>("ordering.postpay_due", (e) => orderTask(e.payload.orderId, `Получить постоплату ${e.payload.outstanding.toLocaleString("ru-RU")} ₸ по заказу №${e.payload.number}`), "crm.task.postpay_due");
  // Внесено по договорённости больше итога заказа — вернуть разницу (после привязки заказа к сделке: подписчики — по порядку).
  c.bus.subscribe<OrderPlaced>(
    "ordering.order_placed",
    async (e) => {
      if (e.payload.prepaidExcess && e.payload.prepaidExcess > 0) await orderTask(e.payload.orderId, `Переплата ${e.payload.prepaidExcess.toLocaleString("ru-RU")} ₸ по договорённости (заказ №${e.payload.number}) — оформите возврат`);
    },
    "crm.task.prepaid_excess",
  );
  // Стоимость доставки рассчитывается индивидуально: в заказ она не вошла — менеджер считает её и согласует с клиентом.
  c.bus.subscribe<OrderPlaced>(
    "ordering.order_placed",
    async (e) => {
      const d = e.payload.deliveryQuoted ?? (e.payload.deliveryAbroad ? { ...e.payload.deliveryAbroad, method: "abroad" } : null);
      if (d) await orderTask(e.payload.orderId, `Рассчитать доставку (${d.method === "abroad" ? "другая страна: " : ""}${[d.country, d.city].filter(Boolean).join(", ") || "адрес не указан"}) по заказу №${e.payload.number} и согласовать с клиентом стоимость и оплату`);
    },
    "crm.task.delivery_abroad",
  );
  // Клиент согласовал макет: ответственному заказа (или сделки; никого — всем с заказами) — печатные файлы открыты.
  c.bus.subscribe<LayoutApproved>(
    "ordering.layout_approved",
    async (e) => {
      const order = await c.ordering.queries.orderDetails(e.payload.orderId);
      const assignee = order?.assigneeId ?? (await c.sales.deals.byOrder(e.payload.orderId)).find((d) => d.assigneeId)?.assigneeId ?? null;
      const title = `Клиент ${e.payload.again ? "повторно " : ""}согласовал макет заказа №${e.payload.number}`;
      await (await notify()).staffNotifier.notifyOwnerOr(assignee, "orders.view", { kind: "deal", title, body: "Файлы для типографии можно скачать", link: `/admin/orders/${e.payload.orderId}` });
    },
    "crm.notify.layout_approved",
  );
  c.bus.subscribe<PaymentClaimed>("ordering.payment_claimed", (e) => tellManager(e.payload.orderId, () => `Проверьте оплату заказа №${e.payload.number}`, (t) => `${t} · клиент сообщил, что оплатил`), "crm.notify.payment_claimed");

  // ─── счёт из чата → CRM: заметки и уведомления (каждый подписчик идемпотентен: outbox повторяет только упавших) ──
  // Клиент, привязка и доступ в кабинет — надёжный шаг планировщика по состоянию счёта (access_status='due' ставит
  // оплата); здесь только быстрый путь: не ждать минутного прохода — клиент получает доступ сразу после оплаты.
  const access = () => c.invoiceAccess;
  c.bus.subscribe<DealInvoicePaid>("ordering.deal_invoice_paid", (e) => access().paidNote(e.payload), "crm.invoice.paid_note");
  c.bus.subscribe<DealInvoicePaid>("ordering.deal_invoice_paid", (e) => access().paidNotify(e.payload), "crm.invoice.paid_notify");
  c.bus.subscribe<DealInvoicePaid>("ordering.deal_invoice_paid", (e) => runInBackground(() => access().process(e.payload.invoiceId)), "crm.invoice.access_now");
  c.bus.subscribe<DealInvoiceExtraMoney>("ordering.deal_invoice_extra_money", (e) => access().extraMoney(e.payload), "crm.invoice.extra_money");
  c.bus.subscribe<DealInvoiceClaimed>("ordering.deal_invoice_claimed", (e) => access().claimed(e.payload), "crm.invoice.claimed");
  c.bus.subscribe<DealInvoiceViewed>("ordering.deal_invoice_viewed", (e) => access().viewed(e.payload), "crm.invoice.viewed");

  // ─── заказы → приглашения: друг оплатил заказ по коду-приглашению — награда тому, кто пригласил ──
  c.bus.subscribe<OrderPaid>(
    "ordering.order_paid",
    async (e) => c.referrals.service.onOrderPaid({ orderId: e.payload.orderId, number: e.payload.number, userId: e.payload.userId, promoCode: e.payload.promoCode, dealId: await orderDeal(e.payload.orderId) }),
    "referrals.reward",
  );
  // Друг купил из чата — оплатил счёт по сделке, пришёл по приглашению (contacts-d7): награда за сделку одна.
  // Пишет клиенту (письмо владельцу кода), поэтому за выключателем «Интеграции» → CRM, по умолчанию выключено.
  c.bus.subscribe<DealInvoicePaid>(
    "ordering.deal_invoice_paid",
    async (e) => {
      if ((await getSetting("referral.chatReward")) === "on") await c.referrals.service.onDealPaid(e.payload.dealId);
    },
    "referrals.reward_chat",
  );

  // ─── клиент и книга → воронка (после ответа: клиент не ждёт CRM, ошибка CRM не ломает его сценарий) ──
  c.bus.subscribe<UserRegistered>("identity.user_registered", (e) => runInBackground(() => c.sales.funnel.advance(e.payload.userId, "registered")), "crm.deal.client_registered");
  c.bus.subscribe<BookStarted>(
    "authoring.book_started",
    (e) =>
      runInBackground(() => {
        const p = e.payload;
        // Повод, дата и адресат из книги сразу попадают в поля сделки (подписи — по-русски, как в CRM).
        const occasion = p.occasion ? (messagesFor("ru").common.occasions as Record<string, { label: string }>)[p.occasion]?.label : undefined;
        const fields = { ...(occasion ? { occasion } : {}), ...(p.occasionDate ? { event_date: p.occasionDate } : {}), ...(p.recipientName && recipientPolicy(p.theme) !== "none" ? { recipient: p.recipientName } : {}) };
        return c.sales.funnel.bookStarted(p.userId, p, fields);
      }),
    "crm.deal.book_started",
  );
  c.bus.subscribe<BookProgressed>("authoring.book_progressed", (e) => runInBackground(() => c.sales.funnel.bookProgressed(e.payload.bookId, e.payload.userId)), "crm.deal.book_progressed");
  // ─── тарифы v2: книга упёрлась в лимит тарифа → задача в сделке «написать и предложить повышение» ──
  c.bus.subscribe<PlanLimitReached>("authoring.plan_limit_reached", async (e) => void (await notePlanLimit(c, e.payload)), "crm.task.plan_limit");
  c.bus.subscribe<BookProgressed>("authoring.book_progressed", (e) => runInBackground(async () => void (await checkPageLimit(c, e.payload.bookId))), "crm.task.plan_pages");

  // ─── сделки → правила CRM и уведомления сотрудникам ──────────────────────
  c.bus.subscribe<DealCreated>(
    "sales.deal_created",
    async (e) => rules().run("deal.created", { subject: e.payload.dealId, dealId: e.payload.dealId, clientId: e.payload.clientId, source: e.payload.source, stageId: e.payload.stageId }),
    "crm.automation.deal_created",
  );
  // После правил: ответственного могло назначить правило «распределить по кругу».
  c.bus.subscribe<DealCreated>(
    "sales.deal_created",
    async (e) => {
      const deal = await c.sales.deals.findById(e.payload.dealId);
      if (deal?.assigneeId && deal.assigneeId !== e.payload.createdById) await (await notify()).notify([deal.assigneeId], { kind: "deal", title: `Новая сделка Д${deal.number}`, body: deal.title, link: `/admin/deals/${deal.id}` });
    },
    "crm.notify.deal_created",
  );
  // Чат идёт за сделкой: новый ответственный получает её переписку, прежний перестаёт её видеть и вести.
  c.bus.subscribe<DealAssigned>(
    "sales.deal_assigned",
    async (e) => {
      if (e.payload.assigneeId) await c.messaging.chats.assignDealConversations(e.payload.dealId, e.payload.assigneeId);
    },
    "crm.chats.follow_deal",
  );
  // Задачи идут за сделкой: открытые задачи прежнего ответственного и ничьи (ночная задача бота) — новому, напоминание
  // ему заново. Повтор из outbox после следующей передачи не уводит задачи к тому, у кого сделки уже нет.
  c.bus.subscribe<DealAssigned>(
    "sales.deal_assigned",
    async (e) => {
      const p = e.payload;
      if (!p.assigneeId || (await c.sales.deals.findById(p.dealId))?.assigneeId !== p.assigneeId) return;
      await c.clients.tasks.followDeal({ dealId: p.dealId, from: p.fromAssigneeId, to: p.assigneeId });
    },
    "crm.tasks.follow_deal",
  );
  // Сделка закрыта (успех, отказ, отклонена) — её открытый счёт из чата отменяется: платить по закрытой сделке нельзя.
  // Счёт Kaspi на номер по нему закроет сверка платежей.
  c.bus.subscribe<DealClosed>(
    "sales.deal_closed",
    async (e) => {
      const p = e.payload;
      // Повтор из outbox мог прийти, когда сделку уже вернули в работу и выставили новый счёт — его не трогаем.
      const deal = await c.sales.deals.findById(p.dealId);
      if (!deal || (await c.sales.deals.stage(deal.stageId))?.kind === "open") return;
      const cancelled = await c.ordering.invoices.cancelOpenFor(p.dealId, p.outcome === "won" ? DEAL_INVOICE_CLOSE_REASONS.dealWon : DEAL_INVOICE_CLOSE_REASONS.dealLost(p.reason));
      if (cancelled) await c.sales.deals.note({ id: p.dealId, clientId: p.clientId }, dealInvoiceCancelledNote(cancelled), null);
    },
    "ordering.invoices.cancel_on_deal_closed",
  );
  // Сделка проиграна — её открытые задачи закрываются с итогом (tasks-6); повтор из outbox по вернувшейся в работу — нет.
  c.bus.subscribe<DealClosed>(
    "sales.deal_closed",
    async (e) => {
      const p = e.payload;
      if (p.outcome !== "lost") return;
      const deal = await c.sales.deals.findById(p.dealId);
      if (!deal || (await c.sales.deals.stage(deal.stageId))?.kind !== "lost") return;
      await c.clients.tasks.closeForLostDeal(p.dealId, p.reason);
    },
    "crm.tasks.close_on_deal_lost",
  );
  c.bus.subscribe<DealStageChanged>(
    "sales.deal_stage_changed",
    async (e) => rules().run("deal.stage_changed", { subject: `${e.payload.dealId}:${e.payload.stageId}:${e.payload.at}`, dealId: e.payload.dealId, clientId: e.payload.clientId, stageId: e.payload.stageId, source: e.payload.source }),
    "crm.automation.deal_stage_changed",
  );
  // Задача этапа (crm_stages.task_title): сделка пришла на этап «в работе» без открытой задачи — ответственному задача на
  // срок этапа. Уже есть следующий шаг — не ставим; задача правила не держит «Порядок в воронке» (как другие служебные).
  c.bus.subscribe<DealStageChanged>(
    "sales.deal_stage_changed",
    async (e) => {
      const stage = (await c.sales.queries.listStages()).find((s) => s.id === e.payload.stageId);
      if (!stage?.taskTitle || stage.kind !== "open") return;
      const deal = await c.sales.deals.findById(e.payload.dealId);
      if (!deal || deal.stageId !== stage.id) return;
      const dueAt = stageTaskDue(stage.taskDays ?? 0, new Date(), (d) => zonedDay(d), (local) => fromZonedTime(local));
      await c.clients.tasks.createSystem({ dealId: deal.id, title: stage.taskTitle, kind: "task", dueAt, assigneeId: deal.assigneeId, once: true, ifNoOpen: true });
    },
    "crm.tasks.stage_task",
  );

  // ─── клиентские push-уведомления в «MyBooks» (выключаются через notify.auto=off) ──
  registerClientPushSubscriptions(c.bus, {
    autoEnabled: async () => (await getSetting("notify.auto")) !== "off",
    clientLocale: async (userId) => (await c.identity.accounts.account(userId))?.locale ?? "ru",
    bookInfo: async (bookId) => {
      const b = await c.authoring.queries.book(bookId);
      return b ? { title: b.title, language: b.language } : null;
    },
    orderInfo: async (orderId) => {
      const o = await c.ordering.queries.orderDetails(orderId);
      return o ? { status: o.status, bookId: o.bookId, number: o.number, trackingNumber: o.trackingNumber } : null;
    },
    dealInfo: async (dealId) => {
      const d = await c.sales.deals.findById(dealId);
      return d ? { clientId: d.clientId, orderId: d.orderId } : null;
    },
    findClientByPhone: (phone) => c.sales.deals.findClientByPhone(phone),
    latestBookId: async (userId) => (await c.authoring.queries.userBooks(userId))[0]?.book.id ?? null,
    send: async (userId, payload) => {
      await (await notify()).pushToClient(userId, payload);
    },
  });

  // ─── мост Sauda ──────────────────────────────────────────────────────────
  // Триггеры БД (миграция 0132) пишут integrations.sauda.changed при включённом мосте; подписчик только ставит запись в
  // очередь отправки (без сети) — отправку делает планировщик с повторами до успеха.
  c.bus.subscribe<SaudaChanged>(SAUDA_CHANGED, (e) => c.integrations.sauda.outbound.onChanged(e), "integrations.sauda.outbound");
}

/**
 * Тарифы v2 (docs/features/tariffs-v2.md §1): книга упёрлась в лимит тарифа — в сделке клиента задача ответственному
 * «написать клиенту и предложить повышение». Одна на книгу, тариф и лимит: заметка в сделке с тем же текстом — признак,
 * что уже ставили (закрытая задача не вернётся при следующей правке); после повышения тарифа — снова, уже по новому.
 * Сделка — та, по которой выдано право на книгу, иначе открытая сделка клиента; нет сделки — ничего.
 */
export async function notePlanLimit(c: Container, input: { bookId: string; userId: string; plan: string; limit: LimitKind; used: number; max: number }) {
  const right = await c.authoring.entitlements.findByBook(input.bookId);
  const deal = (right?.dealId ? await c.sales.deals.findById(right.dealId) : null) ?? (await c.sales.deals.findOpen({ clientId: input.userId }));
  if (!deal) return false;
  const book = await c.authoring.queries.book(input.bookId);
  const what = input.limit === "pages" ? `страниц с содержанием ~${input.used} из ${input.max}` : `фото ${input.used} из ${input.max}`;
  const marker = `Книга «${book?.title || "без названия"}» упёрлась в лимит тарифа «${planName(input.plan)}» (${input.limit === "pages" ? "страницы" : "фото"})`;
  const fresh = await c.clients.notes.addSystemOnce({ dealId: deal.id, clientId: input.userId, text: marker });
  if (!fresh) return false;
  const title = `Клиент упёрся в лимит тарифа «${planName(input.plan)}»: ${what} — написать и предложить повышение`;
  const dueAt = await c.workspace.schedule.addWorkMinutes(c.clock.now(), 120);
  await c.clients.tasks.createSystem({ title, kind: "task", dueAt, dealId: deal.id, clientId: input.userId, assigneeId: deal.assigneeId, once: true });
  const { staffNotifier } = await import("@/modules/workspace");
  await staffNotifier.notifyOwnerOr(deal.assigneeId, "deals.view", { kind: "task", title, body: deal.title, link: `/admin/deals/${deal.id}` });
  return true;
}

/** После правки книги: страницы с содержанием сверх лимита тарифа — задача в CRM (фото проверяет загрузка). */
async function checkPageLimit(c: Container, bookId: string) {
  const book = await c.authoring.queries.book(bookId);
  if (!book?.plan || book.status !== "draft") return false;
  const e = bookEntitlements(book.plan);
  if (e.limits.pages === null) return false;
  const stats = await c.authoring.queries.stats(book);
  if (!limitsExceeded(e, { pages: stats.contentPages, photos: 0 }).includes("pages")) return false;
  return notePlanLimit(c, { bookId, userId: book.userId, plan: book.plan, limit: "pages", used: stats.contentPages, max: e.limits.pages });
}

/**
 * Тарифы v2: проход планировщика — право на книгу по сделкам, где деньги пришли не счётом из чата (вручную, «Новый
 * клиент» с предоплатой, Kaspi). Заметка в сделке; без тарифа в договорённости право не выдаётся (тариф ставит менеджер).
 */
export async function issueRightsForPaidDeals(c: Container) {
  const done = await c.authoring.tariffs.issueForPaidDeals(20);
  for (const r of done) {
    const deal = await c.sales.deals.findById(r.dealId);
    if (deal) await c.clients.notes.addSystemOnce({ dealId: deal.id, clientId: r.userId, text: `Оплата по сделке: выдано право на книгу, тариф «${planName(r.plan)}»${r.attached ? " (привязано к начатой книге клиента)" : " — клиент начнёт книгу в кабинете"}.` });
  }
  return done.length;
}
