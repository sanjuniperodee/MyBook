import { type Locale } from "@/i18n/config";
import { randomBytes } from "node:crypto";
import type { Clock, UnitOfWork } from "@/shared/application";
import { getPlan, giftsForPlan } from "@/config/site";
import type { AgreementGift } from "@/shared/domain/agreementGifts";
import { DiscountPolicy } from "@/shared/domain/discount";
import { agreementCopies, copiesListPrice } from "@/shared/domain/pricing";
import { DealInvoice, OrderingError, type DealInvoicePurpose, type DealInvoiceRepository } from "../domain";

/** Сделка глазами счёта (контекст «Продажи») — через порт, модули друг друга не импортируют. */
export interface InvoiceDeal {
  id: string;
  number: number;
  title: string;
  clientId: string | null;
  assigneeId: string | null;
  /** Цена книги по договорённости (сумма сделки). */
  amount: number;
  /** Сделка — одна из книг пакета (клиент оплачивает сразу несколько): сколько книг в пакете; null — обычная сделка. */
  batchSize?: number | null;
  /** Принято денег (платежи минус возвраты); у пакета — по всему пакету. */
  paid: number;
  orderId: string | null;
  /** Сделка закрыта (успех или отказ). */
  closed: boolean;
  /** Что сейчас бесплатно по договорённости сделки. */
  gifts?: AgreementGift[];
  /** Экземпляров одной книги в договорённости сделки (тираж). */
  copies?: number;
}

export interface InvoiceSales {
  deal(dealId: string): Promise<InvoiceDeal | null>;
  /** Договорённость в сделку: тариф и цена книги (журнал сделки — у продаж). */
  setAgreement(dealId: string, input: { plan: string; agreedTotal: number; /** Сколько книг: больше одной — сделка становится пакетом (по сделке на книгу). */ count: number; /** Экземпляров одной книги за agreedTotal (тираж). */ copies?: number; /** Что бесплатно по договорённости (упаковка, доставка). */ gifts: AgreementGift[]; actorId: string | null }): Promise<void>;
  /** Онлайн-платёж по счёту: идемпотентно по операции; null — эта операция уже записана. */
  acceptOnline(input: { dealId: string; clientId: string | null; amount: number; paidAt: Date; method: "kaspi" | "cloudpayments"; externalRef: string; invoiceId: string; note: string }): Promise<{ paymentId: string } | null>;
}

export interface IssueInvoiceInput {
  dealId: string;
  conversationId: string | null;
  /** Номер WhatsApp-чата (цифры), если счёт выставлен из WhatsApp. */
  phone: string | null;
  clientName: string;
  locale: Locale;
  channel: string;
  plan: string;
  /** Цена одной книги по договорённости. */
  agreedTotal: number;
  /** Сколько книг оплачивает счёт (по умолчанию одна). */
  count?: number;
  /** Экземпляров одной книги (тираж), которые покрывает agreedTotal; не указано (счёт бота) — одна. */
  copies?: number;
  /** Что по договорённости бесплатно (упаковка, доставка); не указано (счёт бота) — как уже записано в сделке. */
  gifts?: AgreementGift[];
  amount: number;
  purpose: DealInvoicePurpose;
  /** userId null — счёт выставил бот (режим «Продаёт»). */
  actor: { userId: string | null; label: string };
  /** Лимит скидки от прайса тарифа, %; null — без лимита (право prices.discount_unlimited). Сверх лимита — DiscountError. */
  maxDiscountPercent: number | null;
  /** Ключ формы: повторное нажатие (двойной клик, повтор запроса) возвращает уже выпущенный счёт. */
  issueKey?: string | null;
}

/** Сколько обрабатываем за проход планировщика. */
const BATCH = 50;

const newToken = () => randomBytes(32).toString("base64url");

/**
 * Счёт из чата: выпуск (один открытый на сделку, договорённость — в сделку), оплата по ссылке, подтверждение платёжной
 * системой или сотрудником, истечение. Деньги пишутся платежом сделки в той же транзакции, что и счёт: ключ
 * идемпотентности — операция платёжной системы, а не статус счёта (повторная оплата не теряется и не задваивается).
 */
export class DealInvoicesService {
  constructor(
    private readonly invoices: DealInvoiceRepository,
    private readonly sales: InvoiceSales,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /** Выпуск счёта; repeated — тот же ключ формы уже выпустил счёт (сообщение клиенту повторно не отправлять). */
  async issue(input: IssueInvoiceInput): Promise<{ invoice: DealInvoice; repeated: boolean }> {
    const plan = getPlan(input.plan);
    if (!plan) throw new OrderingError("paymentRule", "Выберите тариф договорённости");
    if (!Number.isInteger(input.agreedTotal) || input.agreedTotal <= 0) throw new OrderingError("paymentRule", "Укажите цену книги по договорённости");
    // Заниженная цена — способ «левака»: скидка от прайса сверх лимита — только с правом без лимита (DiscountError).
    // Тираж одной книги: цена — за все экземпляры, сравнивается с прайсом тиража (первый по тарифу, остальные — допэкземпляры).
    // Счёт бота тираж не указывает — это цена одной книги.
    const copies = agreementCopies(input.copies ?? 1);
    DiscountPolicy.check({ listPrice: copiesListPrice(plan.id, copies), price: input.agreedTotal, maxPercent: input.maxDiscountPercent });
    return this.uow.run(async () => {
      await this.invoices.lockDeal(input.dealId);
      const repeated = input.issueKey ? await this.invoices.findByIssueKey(input.issueKey) : null;
      if (repeated) {
        if (repeated.dealId !== input.dealId) throw new OrderingError("paymentRule", "Форма счёта устарела — откройте её заново");
        return { invoice: repeated, repeated: true };
      }
      const deal = await this.sales.deal(input.dealId);
      if (!deal) throw new OrderingError("paymentRule", "Сделка не найдена");
      if (deal.orderId) throw new OrderingError("paymentRule", "По сделке уже оформлен заказ — оплата идёт в заказе");
      if (deal.closed) throw new OrderingError("paymentRule", "Сделка закрыта — верните её в работу, чтобы выставить счёт");

      // Пакет уже создан — счёт на весь пакет; иначе — столько книг, сколько указал менеджер.
      const books = deal.batchSize && deal.batchSize > 1 ? deal.batchSize : Math.max(1, Math.min(20, Math.floor(input.count ?? 1)));
      if (deal.batchSize && deal.batchSize > 1 && input.count && input.count !== deal.batchSize) throw new OrderingError("paymentRule", `По сделке уже пакет из ${deal.batchSize} книг — счёт выставляется на весь пакет`);
      const left = input.agreedTotal * books - deal.paid;
      if (left <= 0) throw new OrderingError("paymentRule", "По договорённости уже всё оплачено");
      if (!Number.isInteger(input.amount) || input.amount <= 0 || input.amount > left) throw new OrderingError("paymentRule", `Сумма счёта — от 1 до ${left.toLocaleString("ru-RU")} ₸ (остаток по договорённости)`);
      // Один открытый счёт на сделку: прежний закрываем (в транзакции, под блокировкой сделки).
      const prev = await this.invoices.openFor(deal.id);
      if (prev?.cancel(`выставлен новый счёт`)) {
        await this.invoices.save(prev);
        this.uow.track(prev);
      }
      // Бесплатное — только то, что есть у тарифа: у электронной книги нет ни упаковки, ни доставки.
      const gifts = giftsForPlan(plan.id, input.gifts ?? deal.gifts ?? []);
      await this.sales.setAgreement(deal.id, { plan: input.plan, agreedTotal: input.agreedTotal, count: books, copies, gifts, actorId: input.actor.userId });
      const { id, number } = await this.invoices.nextIdentity();
      const invoice = DealInvoice.issue(
        id,
        {
          number,
          token: newToken(),
          dealId: deal.id,
          conversationId: input.conversationId,
          phone: input.phone,
          clientName: input.clientName.trim().slice(0, 100),
          locale: input.locale,
          channel: input.channel,
          plan: input.plan,
          agreedTotal: input.agreedTotal,
          booksCount: books,
          copies,
          gifts,
          amount: input.amount,
          purpose: input.purpose,
          issuedById: input.actor.userId,
          issueKey: input.issueKey ?? null,
        },
        this.clock.now(),
      );
      await this.invoices.add(invoice);
      this.uow.track(invoice);
      return { invoice, repeated: false };
    });
  }

  byToken(token: string) {
    return this.invoices.findByToken(token);
  }

  byId(id: string) {
    return this.invoices.findById(id);
  }

  listFor(dealId: string) {
    return this.invoices.listFor(dealId);
  }

  async cancel(invoiceId: string, reason: string) {
    return this.uow.run(async () => {
      const invoice = await this.invoices.lockById(invoiceId);
      if (!invoice || !invoice.cancel(reason)) return null;
      await this.invoices.save(invoice);
      this.uow.track(invoice);
      return invoice;
    });
  }

  /** Открытые счета сделки закрываются: оформлен заказ, сделка закрыта, слита или отклонена. */
  async cancelOpenFor(dealId: string, reason: string) {
    const open = await this.invoices.openFor(dealId);
    return open ? this.cancel(open.id, reason) : null;
  }

  /** Клиент открыл ссылку на оплату (deals-12): отметка и событие — один раз на счёт. */
  async viewed(token: string) {
    return this.uow.run(async () => {
      const found = await this.invoices.findByToken(token);
      if (!found || found.snapshot().viewedAt || !found.isPayable(this.clock.now())) return false;
      const invoice = await this.invoices.lockById(found.id);
      if (!invoice?.markViewed(this.clock.now())) return false;
      await this.invoices.save(invoice);
      this.uow.track(invoice);
      return true;
    });
  }

  /** Клиент сообщил, что оплатил переводом: ответственному — проверить поступление. */
  async claim(token: string) {
    return this.uow.run(async () => {
      const found = await this.invoices.findByToken(token);
      const invoice = found && (await this.invoices.lockById(found.id));
      if (!invoice || !invoice.claim(this.clock.now())) return invoice;
      await this.invoices.save(invoice);
      this.uow.track(invoice);
      return invoice;
    });
  }

  /**
   * Оплата от платёжной системы (вебхук, сверка). Ключ — операция (method, ref):
   * счёт ждёт, сумма совпала, заказа нет → платёж в сделке, счёт оплачен; та же операция повторно → ничего;
   * другая операция по закрытому счёту, заказа нет → платёж записан, событие «повторная оплата — нужен возврат»;
   * по сделке уже заказ или её нет → деньги в сделку не пишутся (их не зачесть), событие «нужен возврат или зачёт».
   * Не бросает: иначе платёжная система будет повторять уведомление бесконечно.
   */
  async confirmOnline(input: { invoiceId: string; method: "kaspi" | "cloudpayments"; ref: string; amount: number }): Promise<"paid" | "duplicate" | "extra" | "mismatch" | "unknown"> {
    return this.uow.run(async () => {
      const invoice = await this.invoices.lockById(input.invoiceId);
      if (!invoice) return "unknown" as const;
      if (invoice.paidRef === input.ref) return "duplicate" as const;
      if (!invoice.matchesAmount(input.amount)) {
        // Сумма не та — деньги не засчитываем, но и не молчим: ответственному задача разобраться (возврат или доплата).
        invoice.extraMoney(input.method, input.ref, input.amount, false, "mismatch");
        this.uow.track(invoice);
        return "mismatch" as const;
      }
      const now = this.clock.now();
      const deal = await this.sales.deal(invoice.dealId);
      const note = `Счёт ${invoice.label}: ${input.method === "kaspi" ? "Kaspi" : "карта"}, операция ${input.ref}`;
      if (!deal || deal.orderId) {
        invoice.extraMoney(input.method, input.ref, input.amount, false, "order");
        await this.invoices.save(invoice);
        this.uow.track(invoice);
        return "extra" as const;
      }
      // Второй открытый счёт сделки блокируем до денег: порядок блокировок везде «счета → сделка» (иначе встречная блокировка
      // с ручным подтверждением того счёта).
      const found = await this.invoices.openFor(deal.id);
      const open = found && found.id !== invoice.id ? await this.invoices.lockById(found.id) : null;
      const payment = await this.sales.acceptOnline({ dealId: deal.id, clientId: deal.clientId, amount: input.amount, paidAt: now, method: input.method, externalRef: input.ref, invoiceId: invoice.id, note });
      if (!payment) return "duplicate" as const;
      const first = invoice.status === "pending_payment" || invoice.status === "expired" || invoice.status === "cancelled" ? invoice.markPaid(input.method, input.ref, now) : false;
      // Оплачен закрытый (отменённый, истёкший) счёт — деньги записаны и счёт оплачен; уже оплаченный повторно — «переплата».
      if (!first) invoice.extraMoney(input.method, input.ref, input.amount, true, "overpaid");
      // Оплатили прежний счёт, а открыт уже новый — новый закрываем, чтобы клиент не заплатил дважды.
      if (open?.cancel(`оплачен счёт ${invoice.label}`)) {
        await this.invoices.save(open);
        this.uow.track(open);
      }
      await this.invoices.save(invoice);
      this.uow.track(invoice);
      return first ? ("paid" as const) : ("extra" as const);
    });
  }

  /**
   * Сотрудник принял перевод по счёту (с чеком) — вызывается в транзакции приёма платежа, до записи денег:
   * счёт этой сделки и ждёт оплаты, иначе ошибка (деньги не записываются).
   */
  async markPaidManually(input: { invoiceId: string; dealId: string; paymentId: string | null }) {
    const invoice = await this.invoices.lockById(input.invoiceId);
    if (!invoice || invoice.dealId !== input.dealId) throw new OrderingError("paymentRule", "Счёт не найден");
    if (invoice.status === "paid") throw new OrderingError("paymentRule", "Счёт уже оплачен");
    // Перевод по прежнему (истёкшему, отменённому) счёту, а открыт уже новый — новый закрываем, как и при онлайн-оплате.
    const found = invoice.status !== "pending_payment" ? await this.invoices.openFor(invoice.dealId) : null;
    const open = found && found.id !== invoice.id ? await this.invoices.lockById(found.id) : null;
    invoice.markPaid("manual", input.paymentId ? `manual:${input.paymentId}` : null, this.clock.now());
    if (open?.cancel(`оплачен счёт ${invoice.label}`)) {
      await this.invoices.save(open);
      this.uow.track(open);
    }
    await this.invoices.save(invoice);
    this.uow.track(invoice);
    return invoice;
  }

  /** Проход планировщика: просроченные счета — «истёк». Возвращает истёкшие (для задачи менеджеру). */
  async expireOverdue(): Promise<DealInvoice[]> {
    const done: DealInvoice[] = [];
    for (const due of await this.invoices.overdue(this.clock.now(), BATCH)) {
      const expired = await this.uow.run(async () => {
        const invoice = await this.invoices.lockById(due.id);
        if (!invoice?.expire(this.clock.now())) return null;
        await this.invoices.save(invoice);
        this.uow.track(invoice);
        return invoice;
      });
      if (expired) done.push(expired);
    }
    return done;
  }

  accessDue() {
    return this.invoices.accessDue(BATCH);
  }

  /** Проход выдачи доступа берёт счёт (захват с таймаутом leaseMs); null — занят другим проходом или выдавать нечего. */
  async claimAccess(invoiceId: string, leaseMs: number): Promise<DealInvoice | null> {
    return this.uow.run(async () => {
      const invoice = await this.invoices.lockById(invoiceId);
      if (!invoice?.claimAccess(this.clock.now(), leaseMs)) return null;
      await this.invoices.save(invoice);
      return invoice;
    });
  }

  /** Итог выдачи доступа; false — захват уже не наш (менеджер попросил выдать заново), итог не записан. */
  async finishAccess(invoiceId: string, claimedAt: Date, status: Parameters<DealInvoice["finishAccess"]>[1], userId: string | null, messageId: string | null): Promise<boolean> {
    return this.uow.run(async () => {
      const invoice = await this.invoices.lockById(invoiceId);
      if (!invoice?.finishAccess(claimedAt, status, userId, messageId)) return false;
      await this.invoices.save(invoice);
      return true;
    });
  }

  /** Отправленные после since доступы — проверить доставку. */
  async accessSent(since: Date): Promise<DealInvoice[]> {
    return (await this.invoices.accessSentSince?.(since, BATCH)) ?? [];
  }

  async setAccess(invoiceId: string, status: Parameters<DealInvoice["setAccess"]>[0], userId?: string | null) {
    await this.uow.run(async () => {
      const invoice = await this.invoices.lockById(invoiceId);
      if (!invoice) return;
      invoice.setAccess(status, userId);
      await this.invoices.save(invoice);
    });
  }
}
