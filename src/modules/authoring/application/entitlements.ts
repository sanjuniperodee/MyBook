import type { Clock, UnitOfWork } from "@/shared/application";
import { getPlan } from "@/config/site";
import { bookKind } from "@/lib/content/kinds";
import { bookEntitlements, limitsExceeded, type BookUsage } from "@/shared/domain/entitlements";
import { entitlementKinds, isFree, type BookRepository, type Entitlement, type EntitlementRepository } from "../domain";

export type EntitlementResult<T = object> = ({ ok: true } & T) | { ok: false; message: string };

/** Сколько книга заняла (страницы с содержанием, фото) — для смены тарифа на меньший. */
export type UsageOf = (bookId: string) => Promise<BookUsage | null>;

/**
 * Права на книгу (тарифы v2, docs/features/tariffs-v2.md §2, §5): выдача по оплаченному счёту и менеджером, отзыв,
 * смена тарифа (повышение и понижение) и привязка права к уже начатому черновику. Ответы — для CRM (по-русски).
 */
export class EntitlementsService {
  constructor(
    private readonly entitlements: EntitlementRepository,
    private readonly books: BookRepository,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly usage: UsageOf,
  ) {}

  forDeal(dealId: string) {
    return this.entitlements.listForDeal(dealId);
  }
  forUser(userId: string) {
    return this.entitlements.listForUser(userId);
  }

  /**
   * Оплачен счёт сделки: у сделки должно быть столько прав, сколько книг в счёте (booksCount). Повторная оплата (остаток,
   * второй счёт) новых прав не выдаёт. Новое право сразу привязывается к черновику клиента без тарифа, если вид книги
   * входит в тариф (клиент начал книгу до оплаты) — иначе остаётся свободным, клиент начнёт книгу в мастере.
   */
  async issueForPaidInvoice(input: { dealId: string; invoiceId: string | null; userId: string; plan: string; booksCount: number }): Promise<{ issued: Entitlement[]; attached: { entitlementId: string; bookId: string }[] }> {
    if (!getPlan(input.plan)) return { issued: [], attached: [] };
    return this.uow.run(async () => {
      // Счёт и проход по оплатам могут прийти одновременно: по сделке — по одному, второй увидит выданное.
      await this.entitlements.lockDeal(input.dealId);
      const existing = (await this.entitlements.listForDeal(input.dealId)).filter((e) => !e.revokedAt);
      const need = Math.max(0, Math.max(1, input.booksCount) - existing.length);
      const issued: Entitlement[] = [];
      for (let i = 0; i < need; i++) {
        const e = await this.entitlements.issue({ userId: input.userId, plan: input.plan, source: input.invoiceId ? "invoice" : "payment", dealId: input.dealId, invoiceId: input.invoiceId, invoiceIndex: input.invoiceId ? existing.length + i : null, issuedBy: null, note: "" });
        if (e) issued.push(e);
      }
      const attached = await this.attachToDrafts(input.userId, issued);
      return { issued, attached };
    });
  }

  /**
   * Проход планировщика: сделки, по которым пришли деньги любым способом (вручную, «Новый клиент» с предоплатой, Kaspi),
   * а прав нет — право по тарифу договорённости. Тарифа в договорённости нет — пропуск: тариф ставит менеджер. Повтор безопасен: у сделки с правами ничего не выдаётся.
   */
  async issueForPaidDeals(limit = 20): Promise<{ dealId: string; userId: string; plan: string; issued: number; attached: number }[]> {
    const out: { dealId: string; userId: string; plan: string; issued: number; attached: number }[] = [];
    for (const d of await this.entitlements.paidDealsWithoutRights(limit)) {
      if (!d.plan || !getPlan(d.plan)) continue;
      const r = await this.issueForPaidInvoice({ dealId: d.dealId, invoiceId: null, userId: d.userId, plan: d.plan, booksCount: 1 });
      if (r.issued.length) out.push({ dealId: d.dealId, userId: d.userId, plan: d.plan, issued: r.issued.length, attached: r.attached.length });
    }
    return out;
  }

  /** Выдать права вручную (оплата мимо счёта, наличные, исключение): count штук на тарифе. */
  async issue(input: { userId: string; dealId: string | null; plan: string; count: number; staffId: string; note: string }): Promise<EntitlementResult<{ issued: Entitlement[]; attached: { entitlementId: string; bookId: string }[] }>> {
    const plan = getPlan(input.plan);
    if (!plan) return { ok: false, message: "Неизвестный тариф" };
    if (!Number.isInteger(input.count) || input.count < 1 || input.count > 20) return { ok: false, message: "Сколько книг — от 1 до 20" };
    return this.uow.run(async () => {
      const issued: Entitlement[] = [];
      for (let i = 0; i < input.count; i++) {
        const e = await this.entitlements.issue({ userId: input.userId, plan: plan.id, source: "manager", dealId: input.dealId, invoiceId: null, issuedBy: input.staffId, note: input.note.trim().slice(0, 500) });
        if (e) issued.push(e);
      }
      return { ok: true as const, issued, attached: await this.attachToDrafts(input.userId, issued) };
    });
  }

  /**
   * Право сразу на конкретную книгу (заказ из готовых файлов: книгу завёл сотрудник): выдаётся вручную по сделке и
   * занимается этой книгой — оплата счёта сделки потом второе право не выдаст.
   */
  async issueForBook(input: { userId: string; dealId: string; plan: string; bookId: string; staffId: string; note: string }): Promise<EntitlementResult<{ entitlementId: string }>> {
    const plan = getPlan(input.plan);
    if (!plan) return { ok: false, message: "Неизвестный тариф" };
    return this.uow.run(async () => {
      if (await this.entitlements.findByBook(input.bookId)) return { ok: false, message: "К книге уже привязано право" };
      const e = await this.entitlements.issue({ userId: input.userId, plan: plan.id, source: "manager", dealId: input.dealId, invoiceId: null, issuedBy: input.staffId, note: input.note.trim().slice(0, 500) });
      if (!e) return { ok: false, message: "Право не выдано" };
      await this.entitlements.attach(e.id, input.bookId, this.clock.now());
      return { ok: true as const, entitlementId: e.id };
    });
  }

  /** Отозвать неиспользованное право (выдано по ошибке, возврат денег). */
  async revoke(id: string): Promise<EntitlementResult> {
    return this.uow.run(async () => {
      const e = await this.entitlements.findById(id, { lock: true });
      if (!e) return { ok: false, message: "Право не найдено" };
      if (e.revokedAt) return { ok: true };
      if (e.bookId) return { ok: false, message: "По этому праву уже начата книга — отозвать нельзя" };
      await this.entitlements.revoke(id, this.clock.now());
      return { ok: true };
    });
  }

  /**
   * Сменить тариф права и его книги. Вид книги должен входить в новый тариф; при понижении книга должна уложиться в его
   * лимиты (страницы с содержанием, фото) — иначе отказ с цифрами. Оплату разницы менеджер принимает обычным счётом.
   */
  async changePlan(id: string, planId: string): Promise<EntitlementResult<{ from: string; to: string }>> {
    const plan = getPlan(planId);
    if (!plan) return { ok: false, message: "Неизвестный тариф" };
    return this.uow.run(async () => {
      const e = await this.entitlements.findById(id, { lock: true });
      if (!e || e.revokedAt) return { ok: false, message: "Право не найдено" };
      const from = e.plan;
      if (from === plan.id) return { ok: true as const, from, to: plan.id };
      if (e.bookId) {
        const book = await this.books.findById(e.bookId, { lock: true });
        if (book) {
          if (book.status !== "draft") return { ok: false, message: "Книга уже заказана — тариф заказа меняется в его «Условиях»" };
          if (!plan.features.kinds.includes(bookKind(book.theme))) return { ok: false, message: `Своя книга не входит в тариф «${plan.id}»: её можно вести только на тарифе с «своей книгой»` };
          const usage = await this.usage(book.id);
          const over = usage ? limitsExceeded(bookEntitlements(plan.id), usage) : [];
          if (usage && over.length) {
            const parts = over.map((l) => (l === "pages" ? `страниц ${usage.pages} из ${plan.limits.pages}` : `фото ${usage.photos} из ${plan.limits.photos}`));
            return { ok: false, message: `Книга не уложится в тариф: ${parts.join(", ")}` };
          }
          await this.books.setPlan(book.id, plan.id);
        }
      }
      await this.entitlements.setPlan(e.id, plan.id);
      return { ok: true as const, from, to: plan.id };
    });
  }

  /** Привязать свободное право к уже начатому черновику клиента без тарифа (книга получает тариф права). */
  async assignToBook(id: string, bookId: string): Promise<EntitlementResult> {
    return this.uow.run(async () => {
      const e = await this.entitlements.findById(id, { lock: true });
      if (!e || !isFree(e)) return { ok: false, message: "Право уже использовано или отозвано" };
      const book = await this.books.findById(bookId, { lock: true });
      if (!book || book.userId !== e.userId) return { ok: false, message: "Книга не найдена у этого клиента" };
      if (book.plan) return { ok: false, message: "У книги уже есть тариф" };
      if (!entitlementKinds(e).includes(book.kind)) return { ok: false, message: "Своя книга не входит в тариф этого права" };
      if (await this.entitlements.findByBook(book.id)) return { ok: false, message: "К книге уже привязано право" };
      await this.entitlements.attach(e.id, book.id, this.clock.now());
      await this.books.setPlan(book.id, e.plan);
      return { ok: true };
    });
  }

  private async attachToDrafts(userId: string, issued: readonly Entitlement[]) {
    const attached: { entitlementId: string; bookId: string }[] = [];
    if (!issued.length) return attached;
    const drafts = await this.entitlements.draftsWithoutPlan(userId);
    const free = [...issued];
    for (const d of drafts) {
      const i = free.findIndex((e) => entitlementKinds(e).includes(bookKind(d.theme)));
      if (i < 0) continue;
      const [e] = free.splice(i, 1);
      await this.entitlements.attach(e.id, d.id, this.clock.now());
      await this.books.setPlan(d.id, e.plan);
      attached.push({ entitlementId: e.id, bookId: d.id });
    }
    return attached;
  }
}
