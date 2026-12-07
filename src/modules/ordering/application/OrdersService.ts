import { bookPlanLock, legacyBookPlans } from "@/shared/domain/entitlements";
import type { Actor, Clock, UnitOfWork } from "@/shared/application";
import { NotFoundError } from "@/shared/domain";
import type { OrderStatus } from "@/shared/domain/orders";
import { staffLabel } from "@/shared/domain/staff";
import type { DeliveryId, PlanId } from "@/config/site";
import { formatPrice, getPlan } from "@/config/site";
import type { Locale } from "@/i18n/config";
import { planName } from "@/i18n/labels";
import { checkoutTerms, Order, OrderingError, type OrderContact, type OrderDelivery, type OrderRepository, type ProductionFacts, type PromoCodeRepository } from "../domain";
import type { AgreementGateway, BookGateway, LayoutSource, PaymentSettings, PeopleGateway, PrintFiles } from "./ports";
import type { OrderPaymentsService } from "./OrderPaymentsService";
import type { DealInvoiceLifecycle } from "./DealInvoiceLifecycle";

/** Источник книги не подключён — не знаем, какая она: печать заказов с согласованием закрыта. */
export const unknownLayout: LayoutSource = { current: async () => null };

export interface PlaceOrderCommand {
  userId: string;
  userPhone: string | null;
  locale: Locale;
  bookId: string;
  plan: PlanId;
  quantity: number;
  delivery: OrderDelivery & { method: DeliveryId | null };
  addons: string[];
  contact: OrderContact;
  promoCode?: string;
  customerComment?: string;
  giftNote?: string;
  desiredDate?: string;
  surprise?: boolean;
  /**
   * Что делать с договорённостью по ручной сделке (если она есть): agreed — договорённая цена и предоплата в зачёт (по умолчанию);
   * advance — обычная цена по каталогу, предоплата засчитывается как аванс (заказ «с нуля»: другой тариф, другая книга).
   */
  agreementMode?: "agreed" | "advance";
  /** Печатная версия к уже оплаченной электронной (заказ клиента): та оплата засчитывается, книга остаётся закрытой для правок. */
  upgradeFromOrderId?: string;
}

/** Можно ли дозаказать печатную книгу к оплаченной электронной и сколько уже оплачено (зачёт). */
export interface UpgradeOffer {
  orderId: string;
  number: number;
  bookId: string;
  /** Сколько клиент заплатил за электронную версию (₸), будет вычтено из печатной. */
  credit: number;
}

/** Заказ из готовых файлов клиента: сотрудник загружает PDF блока и обложки к сделке с договорённостью. */
export interface PlaceFromFilesCommand {
  userId: string;
  /** Пустая книга клиента под эти файлы (Authoring.startForFiles): название и формат — для заказа и техзадания. */
  bookId: string;
  title: string;
  format: string;
  /** Сделка договорённости: заказ оформляется только по ней (её тариф и цена). */
  dealId: string;
  contact: OrderContact;
  files: { block: Buffer; cover: Buffer };
}

export interface UpdateOrderCommand {
  orderId: string;
  status: OrderStatus;
  trackingNumber?: string;
  note?: string;
}

/**
 * Сценарии жизненного цикла заказа. Каждая команда — одна транзакция; события агрегата
 * (оплачен, отменён…) публикуются после фиксации, и на них реагируют письма, CRM, производство.
 */
export { bookPlanLock };

export class OrdersService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly promos: PromoCodeRepository,
    private readonly books: BookGateway,
    private readonly people: PeopleGateway,
    private readonly printFiles: Pick<PrintFiles, "prepare" | "importClientFiles">,
    private readonly payments: PaymentSettings,
    private readonly agreements: AgreementGateway,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    /** Журнал денег заказа: онлайн-оплаты записываются туда (по операции) — он и подтверждает заказ. */
    private readonly money?: Pick<OrderPaymentsService, "recordOnline">,
    /** Счета из чата по сделке договорённости: заказ закрывает открытый счёт в своей транзакции. */
    private readonly dealInvoices?: Pick<DealInvoiceLifecycle, "closeForOrder" | "lockForOrder">,
    /** Книга сейчас — для согласования макета и проверки перед печатью. */
    private readonly layout: LayoutSource = unknownLayout,
  ) {}

  /** Книга заказа сейчас: отпечаток печати и открыта ли для правок (для проверки согласования макета). */
  currentLayout(bookId: string) {
    return this.layout.current(bookId);
  }

  /** Договорённая цена и предоплата клиента по ручной сделке (для страницы оформления и расчёта заказа). */
  agreementFor(userId: string) {
    return this.agreements.agreementFor(userId);
  }

  /**
   * Предложение «заказать печатную книгу»: у клиента оплаченный заказ электронной версии (его заказ, не отменён), по этой книге нет других
   * живых заказов — значит, печатный ещё не заказан. Оплата электронной версии засчитывается в печатную.
   */
  async upgradeOffer(orderId: string, userId: string): Promise<UpgradeOffer | null> {
    const digital = await this.orders.findOwned(orderId, userId);
    if (!digital || digital.isPrinted || digital.status !== "paid") return null;
    if (await this.orders.hasOtherActiveOrders(digital.bookId, digital.id)) return null;
    const price = digital.snapshot().price;
    return { orderId: digital.id, number: digital.number, bookId: digital.bookId, credit: price.amount + (price.prepaidAmount ?? 0) };
  }

  async place(cmd: PlaceOrderCommand): Promise<Order> {
    const book = await this.books.checkoutInfo(cmd.bookId, cmd.userId, cmd.locale);
    if (!book) throw new OrderingError("bookNotFound");
    const upgrade = cmd.upgradeFromOrderId ? await this.upgradeOffer(cmd.upgradeFromOrderId, cmd.userId) : null;
    if (cmd.upgradeFromOrderId && (!upgrade || upgrade.bookId !== cmd.bookId || !getPlan(cmd.plan)?.printed)) throw new OrderingError("upgradeUnavailable");
    if (book.status !== "draft" && !upgrade) throw new OrderingError("alreadyOrdered");
    if (book.blockingIssue) throw new OrderingError("notReady", book.blockingIssue);
    // Книга открыта для правок по живому заказу (менеджер нажал «Открыть для правок»): статус книги «черновик», но заказ у неё
    // уже есть — второй заказ той же книги не оформляется (иначе у клиента новый «ждёт оплаты» поверх оплаченного).
    if (!upgrade && (await this.orders.hasOtherActiveOrders(cmd.bookId))) throw new OrderingError("alreadyOrdered");

    const now = this.clock.now();
    const promo = cmd.promoCode ? await this.promos.findByCode(cmd.promoCode) : null;
    if (cmd.promoCode && !promo) throw new OrderingError("notFound");
    promo?.assertUsable(now, promo && { userId: cmd.userId, hasPaidOrders: promo.firstOrderOnly && (await this.orders.hasPaidOrders(cmd.userId)) });

    // Дозаказ печатной версии к электронной — договорённость менеджера не ищем; тариф и цену определяет checkoutTerms (как форма).
    const seen = upgrade ? null : await this.agreements.agreementFor(cmd.userId);
    const build = (found: typeof seen, identity: { id: string; number: number }) => {
      // По договорённости тариф фиксирован (даже если форму подменили); «с нуля» — клиент выбирает любой.
      // Тарифы v2: у книги новый тариф (по праву на книгу) — заказ только на нём, что бы ни прислала форма; цена по
      // договорённости сделки при этом действует (её сумма — за книгу этого тарифа).
      const bookPlan = bookPlanLock(book.plan);
      const terms = checkoutTerms({ plan: bookPlan ?? cmd.plan, agreement: found && { agreedTotal: found.agreedTotal, prepaid: found.prepaid, plan: bookPlan ?? (found.plan as PlanId | null), gifts: found.gifts, copies: found.copies }, mode: cmd.agreementMode, upgradeCredit: upgrade?.credit });
      const { agreement } = terms;
      const plan = bookPlan ?? terms.plan;
      const lockedPlan = bookPlan ?? terms.lockedPlan;
      // Скрытый тариф продаётся только по договорённости (deals-d17): клиент выбрал его, а его скрыли, пока оформлял, —
      // ошибка, а не молчаливая подмена другим тарифом за другие деньги.
      // Книга на прежнем тарифе — только прежние тарифы (и снятые с продажи): условия, на которых клиент платил.
      const legacy = legacyBookPlans(book.plan);
      if (legacy && !legacy.includes(plan)) throw new OrderingError("planUnavailable");
      if (getPlan(plan)?.hidden && plan !== lockedPlan && !legacy) throw new OrderingError("planUnavailable");
      return Order.place(
        {
          ...identity,
          agreement,
          agreementDealId: found?.dealId ?? null,
          credit: upgrade ? { orderNumber: upgrade.number, amount: upgrade.credit } : null,
          userId: cmd.userId,
          bookId: cmd.bookId,
          plan,
          quantity: cmd.quantity,
          delivery: cmd.delivery,
          addons: cmd.addons,
          contact: cmd.contact,
          promo,
          currency: this.payments.currency(),
          paymentProvider: this.payments.provider(),
          customerComment: cmd.customerComment,
          giftNote: cmd.giftNote,
          desiredDate: cmd.desiredDate,
          surprise: cmd.surprise,
          estimatedPages: book.estimatedPages,
          formatMoney: formatPrice,
        },
        now,
      );
    };

    let found = seen;
    const order = await this.uow.run(async () => {
      if (seen && this.dealInvoices) {
        // Счета из чата — первыми (порядок блокировок: счета → … → сделки): счёт сделки договорённости блокируется,
        // а договорённость перечитывается после блокировки — оплата, успевшая прийти по счёту, попадёт в предоплату.
        await this.dealInvoices.lockForOrder(seen.dealId);
        found = await this.agreements.agreementFor(cmd.userId);
        if (found && found.dealId !== seen.dealId) await this.dealInvoices.lockForOrder(found.dealId);
      }
      // Все проверки — до номера заказа: номер из последовательности не возвращается и при откате, отказ после него
      // оставлял дыру в нумерации (15.12: №252–255 ушли на неудачные попытки, «заказ пропал»). Пробная сборка проверяет
      // тариф, цену и промокод; затем промокод и книга блокируются, и только потом берётся номер.
      build(found, { id: "", number: 0 });
      if (promo && !(await this.promos.tryReserve(promo.id, now))) throw new OrderingError("promoGone");
      // Дозаказ печатной версии: книга уже закрыта электронным заказом — блокировать нечего.
      if (!(upgrade && book.status === "ordered") && !(await this.books.lockForOrder(cmd.bookId))) throw new OrderingError("alreadyOrdered");
      const identity = await this.orders.nextIdentity();
      const order = build(found, identity);
      // Открытый счёт сделки договорённости закрывается заказом («оформлен заказ №N») — блокировка уже взята выше.
      if (seen && this.dealInvoices) {
        await this.dealInvoices.closeForOrder(seen.dealId, identity.number);
        if (found && found.dealId !== seen.dealId) await this.dealInvoices.closeForOrder(found.dealId, identity.number);
      }
      await this.orders.add(order);
      // Заказ — к сделке договорённости сразу: новый счёт по ней не выставить, оплата старого — «нужен возврат или зачёт».
      if (found && this.agreements.attachOrder) await this.agreements.attachOrder(found.dealId, order.id);
      if (!cmd.userPhone) await this.people.rememberPhoneIfMissing(cmd.userId, cmd.contact.phone);
      this.uow.track(order);
      return order;
    });

    // Заказ полностью оплачен промокодом, сертификатом или предоплатой по договорённости — сразу передаём в работу.
    if (order.isFree) await this.confirmPayment({ orderId: order.id, paymentId: promo?.code ?? (found ? `prepaid:${found.dealNumber}` : null) }, { label: found && !promo ? "prepaid" : "promo" });
    return order;
  }

  /**
   * Заказ из готовых файлов клиента (книга свёрстана не у нас): тариф, цена и предоплата — по договорённости сделки, как
   * у заказа с сайта; файлы проверяются и ложатся в файлы заказа до оформления (не подошли — ClientFilesError, заказа
   * нет), макет считается согласованным — это и есть присланные файлы. Номер — следующий по порядку. Доставку менеджер
   * указывает потом в карточке заказа.
   */
  async placeFromFiles(cmd: PlaceFromFilesCommand, actor: Actor): Promise<Order> {
    if (!this.printFiles.importClientFiles) throw new OrderingError("notReady", "Загрузка готовых файлов не подключена");
    const seen = await this.agreements.agreementFor(cmd.userId);
    if (!seen || seen.dealId !== cmd.dealId) throw new OrderingError("notReady", "У клиента другая открытая сделка с договорённостью — оформите заказ из неё");
    const plan = getPlan(seen.plan ?? "");
    if (!plan) throw new OrderingError("notReady", "В сделке не выбран тариф договорённости");
    if (!plan.printed) throw new OrderingError("notReady", "Тариф сделки — без печати: готовые файлы печатать не по чему");
    if (await this.orders.hasOtherActiveOrders(cmd.bookId)) throw new OrderingError("alreadyOrdered");
    const identity = await this.orders.nextIdentity();
    const quantity = Math.max(1, seen.copies ?? 1);
    const spec = await this.printFiles.importClientFiles({ orderId: identity.id, bookId: cmd.bookId, number: identity.number, plan: plan.id, quantity, title: cmd.title, format: cmd.format, planName: planName(plan.id) }, cmd.files);
    const now = this.clock.now();
    const order = await this.uow.run(async () => {
      let found = seen;
      if (this.dealInvoices) {
        await this.dealInvoices.closeForOrder(seen.dealId, identity.number);
        found = (await this.agreements.agreementFor(cmd.userId)) ?? seen;
      }
      const terms = checkoutTerms({ plan: plan.id, agreement: { agreedTotal: found.agreedTotal, prepaid: found.prepaid, plan: plan.id, gifts: found.gifts, copies: found.copies }, mode: "agreed" });
      const order = Order.place(
        {
          ...identity,
          agreement: terms.agreement,
          agreementDealId: found.dealId,
          credit: null,
          userId: cmd.userId,
          bookId: cmd.bookId,
          plan: plan.id,
          quantity,
          delivery: { method: null, city: null, address: null, postalCode: null },
          addons: [],
          contact: cmd.contact,
          promo: null,
          currency: this.payments.currency(),
          paymentProvider: this.payments.provider(),
          estimatedPages: spec.pageCount,
          formatMoney: formatPrice,
        },
        now,
      );
      order.recordPrintSpec(spec);
      order.acceptClientFiles(spec.fingerprint!, spec.pageCount, actor.label, now);
      if (!(await this.books.lockForOrder(cmd.bookId))) throw new OrderingError("alreadyOrdered");
      await this.orders.add(order);
      if (this.agreements.attachOrder) await this.agreements.attachOrder(found.dealId, order.id);
      this.uow.track(order);
      return order;
    });
    if (order.isFree) await this.confirmPayment({ orderId: order.id, paymentId: `prepaid:${seen.dealNumber}` }, { label: "prepaid" });
    return order;
  }

  /** Оплата подтверждена (платёжная система или сотрудник). Повтор безопасен. */
  async confirmPayment(cmd: { orderId: string; paymentId: string | null }, actor: Actor): Promise<Order> {
    return this.mutate(cmd.orderId, (order, now) => order.markPaid(cmd.paymentId, actor.label, now));
  }

  /**
   * Деньги от платёжной системы (Kaspi, CloudPayments) — одно правило: деньги записываются в журнал заказа по операции.
   * Заказ ждёт оплаты — оплачен; та же операция повторно — ничего; другой платёж по оплаченному или отменённому
   * заказу — заказ не трогаем, «переплата»: сотруднику заметка и задача «нужен возврат» (B13).
   */
  async acceptProviderPayment(cmd: { orderId: string; paymentId: string | null; provider: string; operationId: string; amount: number }, actor: Actor): Promise<"paid" | "duplicate" | "refundNeeded" | null> {
    // Всё — под блокировкой заказа, как upgradeToPrinted: две оплаты одного заказа в одну секунду идут по очереди, и вторая
    // видит заказ уже оплаченным («нужен возврат»), а не «ждёт оплаты» из чтения до блокировки.
    return this.uow.run(async () => {
      const order = await this.orders.lockById(cmd.orderId);
      if (!order) return null;
      if (cmd.paymentId && order.paymentId === cmd.paymentId) return "duplicate" as const;
      if (this.money) {
        const method = cmd.provider.toLowerCase() === "kaspi" ? "kaspi" : "cloudpayments";
        // Вложенная транзакция — та же: журнал денег заказа и сам заказ пишутся вместе.
        const r = await this.money.recordOnline({ orderId: order.id, amount: cmd.amount, method, externalRef: cmd.operationId, paymentId: cmd.paymentId, paidAt: this.clock.now() }, actor);
        if (r.status === "notFound") return null;
        if (r.status === "duplicate") return "duplicate" as const;
        return r.overpaid > 0 ? ("refundNeeded" as const) : ("paid" as const);
      }
      const now = this.clock.now();
      const paid = order.status === "pending_payment";
      if (paid) order.markPaid(cmd.paymentId, actor.label, now);
      else order.addNote(`${cmd.provider}: повторная оплата ${formatPrice(cmd.amount)} (операция ${cmd.operationId}), заказ уже «${order.status}» — нужен возврат`, actor.label, now);
      await this.orders.save(order);
      this.uow.track(order);
      return paid ? ("paid" as const) : ("refundNeeded" as const);
    });
  }

  async changeStatus(cmd: { orderId: string; to: OrderStatus; note?: string }, actor: Actor): Promise<Order> {
    return this.mutate(cmd.orderId, async (order, now) => {
      const current = cmd.to === "in_production" ? await this.layout.current(order.bookId) : null;
      const r = order.changeStatus(cmd.to, actor.label, cmd.note ?? "", now, current);
      if (r.cancelled) await this.afterCancel(order, r.releasePromo);
    });
  }

  /** «Книга готова» (напечатана, ждёт отправки) — или снять отметку. */
  async markPrinted(orderId: string, ready: boolean, actor: Actor): Promise<Order> {
    return this.mutate(orderId, (order, now) => order.markPrinted(ready, actor.label, now));
  }

  /** Факты для этапа производства (productionStage): статус, согласование, книга открыта для правок, «книга готова». */
  async productionFacts(orderId: string): Promise<ProductionFacts> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new OrderingError("orderNotFound");
    const a = order.layoutApproval;
    return { status: order.status, layoutRequired: a.required, layoutApprovedAt: a.approvedAt, bookEditing: (await this.layout.current(order.bookId))?.bookOpen ?? false, printedAt: order.printedAt };
  }

  /** Форма заказа в CRM: трек-номер, статус и комментарий одним действием. */
  async update(cmd: UpdateOrderCommand, actor: Actor): Promise<Order> {
    return this.mutate(cmd.orderId, async (order, now) => {
      if (cmd.trackingNumber !== undefined) order.setTrackingNumber(cmd.trackingNumber, actor.label);
      const current = cmd.status === "in_production" ? await this.layout.current(order.bookId) : null;
      const r = order.changeStatus(cmd.status, actor.label, cmd.note ?? "", now, current);
      if (r.cancelled) await this.afterCancel(order, r.releasePromo);
    });
  }

  async cancelByCustomer(orderId: string, userId: string): Promise<void> {
    await this.uow.run(async () => {
      const order = await this.orders.findOwned(orderId, userId);
      if (!order) throw new NotFoundError("order", orderId);
      if (order.status !== "pending_payment") return;
      const { releasePromo } = order.cancelByCustomer(this.clock.now());
      await this.afterCancel(order, releasePromo);
      await this.orders.save(order);
      this.uow.track(order);
    });
  }

  async claimPayment(orderId: string, userId: string): Promise<void> {
    await this.uow.run(async () => {
      const order = await this.orders.findOwned(orderId, userId);
      if (!order) throw new NotFoundError("order", orderId);
      if (!order.claimPayment(this.clock.now())) return;
      await this.orders.save(order);
      this.uow.track(order);
    });
  }

  async recordPaymentFailure(orderId: string, reason: string, actor: Actor) {
    return this.mutate(orderId, (order, now) => order.recordPaymentFailure(reason, actor.label, now));
  }

  async addNote(orderId: string, note: string, actor: Actor) {
    return this.mutate(orderId, (order, now) => order.addNote(note, actor.label, now));
  }

  async saveAdminNote(orderId: string, note: string) {
    return this.mutate(orderId, (order) => order.setAdminNote(note));
  }

  async assign(orderId: string, assigneeId: string | null, actor: Actor) {
    const staff = assigneeId ? await this.people.activeStaff(assigneeId) : null;
    if (assigneeId && !staff) throw new OrderingError("staffNotFound", "Ответственным может быть только сотрудник CRM");
    return this.mutate(orderId, (order, now) => order.assign(assigneeId, staff ? staffLabel(staff) : "", actor.label, now));
  }

  async updateDetails(cmd: { orderId: string; contact: OrderContact; delivery: OrderDelivery; desiredDate: string | null; giftNote: string | null }, actor: Actor) {
    return this.mutate(cmd.orderId, (order, now) => order.updateDetails(cmd.contact, cmd.delivery, { desiredDate: cmd.desiredDate, giftNote: cmd.giftNote }, actor.label, now));
  }

  /**
   * Менеджер меняет тариф и договорённую цену книги неоплаченного заказа (null — по прайсу тарифа). Промокод заказа остаётся
   * в силе. Оплаченного — только руководитель (settled: право проверяет веб-слой) и только цену, с причиной (Order.changeTerms).
   * Под блокировкой заказа: одновременная оплата не потеряется.
   */
  async changeTerms(cmd: { orderId: string; plan: PlanId; agreedTotal: number | null; settled?: { reason: string } | null }, actor: Actor) {
    return this.uow.run(async () => {
      const order = await this.orders.lockById(cmd.orderId);
      if (!order) throw new OrderingError("orderNotFound");
      const code = order.promoCode;
      const promo = code ? await this.promos.findByCode(code) : null;
      const result = order.changeTerms({ plan: cmd.plan, agreedTotal: cmd.agreedTotal, discount: promo?.discount ?? null, planName: (id) => planName(id), settled: cmd.settled ?? null }, actor.label, this.clock.now());
      await this.orders.save(order);
      this.uow.track(order);
      return { order, ...result };
    });
  }

  /**
   * «Перевести в печатную»: оплаченную электронную версию — в печатный тариф (по умолчанию твёрдая обложка). Цена — по прайсу,
   * полученные деньги засчитываются (Order.upgradeToPrinted). Под блокировкой заказа: одновременная оплата не потеряется.
   */
  async upgradeToPrinted(cmd: { orderId: string; plan: PlanId }, actor: Actor) {
    return this.uow.run(async () => {
      const order = await this.orders.lockById(cmd.orderId);
      if (!order) throw new OrderingError("orderNotFound");
      const code = order.promoCode;
      const promo = code ? await this.promos.findByCode(code) : null;
      const result = order.upgradeToPrinted({ plan: cmd.plan, discount: promo?.discount ?? null, planName: (id) => planName(id) }, actor.label, this.clock.now());
      await this.orders.save(order);
      this.uow.track(order);
      return { order, ...result };
    });
  }

  /**
   * Открыть книгу для правок (или закрыть обратно). Открыли — согласие клиента с макетом сброшено: печатные файлы закрыты
   * сразу, а после правок клиент согласует книгу заново, даже если ничего не поменял. По отменённому заказу книгу только
   * открывают: закрытая без живого заказа, она не даёт клиенту оформить новый («уже оформлен заказ»).
   */
  async toggleBookEditing(orderId: string, actor: Actor) {
    return this.mutate(orderId, async (order, now) => {
      if (order.status === "cancelled" && (await this.books.isOpenForEdits(order.bookId)))
        throw new OrderingError("cancelledBookLock");
      const next = await this.books.toggleEditing(order.bookId);
      order.addNote(next === "draft" ? "Книга открыта для правок" : "Книга снова закрыта для правок", actor.label, now);
      if (next === "draft") order.revokeLayoutApproval(actor.label, now);
    });
  }

  /**
   * Покупатель согласовал итоговый макет своего заказа: запоминается отпечаток книги, какой она сейчас. Только свой заказ;
   * книга открыта для правок — отказ (сначала закончить правки). Под блокировкой заказа.
   */
  async approveLayout(orderId: string, userId: string): Promise<Order> {
    return this.uow.run(async () => {
      const found = await this.orders.findOwned(orderId, userId);
      if (!found) throw new OrderingError("orderNotFound");
      const order = (await this.orders.lockById(orderId))!;
      const current = await this.layout.current(order.bookId);
      if (!current) throw new OrderingError("layoutNotApproved");
      order.approveLayout(current, this.clock.now());
      await this.orders.save(order);
      this.uow.track(order);
      return order;
    });
  }

  async regeneratePrintFiles(orderId: string, actor: Actor) {
    const current = await this.orders.findById(orderId);
    if (!current) throw new OrderingError("orderNotFound");
    const spec = await this.printFiles.prepare({ orderId, bookId: current.bookId, number: current.number }, { force: true });
    return this.mutate(orderId, (order, now) => {
      if (spec) order.recordPrintSpec(spec);
      order.addNote("Файлы для печати сгенерированы", actor.label, now);
    });
  }

  /** Сохранить параметры печати, посчитанные производством. */
  async recordPrintSpec(orderId: string, spec: NonNullable<Awaited<ReturnType<PrintFiles["prepare"]>>>) {
    return this.mutate(orderId, (order) => order.recordPrintSpec(spec));
  }

  async findByNumber(number: number) {
    return this.orders.findByNumber(number);
  }

  // ─── внутреннее ──────────────────────────────────────────────────────────

  private async mutate(orderId: string, change: (order: Order, now: Date) => unknown): Promise<Order> {
    return this.uow.run(async () => {
      const order = await this.orders.findById(orderId);
      if (!order) throw new OrderingError("orderNotFound");
      await change(order, this.clock.now());
      await this.orders.save(order);
      this.uow.track(order);
      return order;
    });
  }

  /** Отмена в той же транзакции: вернуть промокод, открыть книгу, если других живых заказов нет. */
  private async afterCancel(order: Order, releasePromo: boolean) {
    if (releasePromo && order.promoCode) await this.promos.release(order.promoCode);
    if (!(await this.orders.hasOtherActiveOrders(order.bookId, order.id))) await this.books.unlock(order.bookId);
  }
}
