import { afterEach, describe, expect, it } from "vitest";
import { applyCatalog, tariffsLaunched } from "@/config/site";
import { BookTransferService, BooksService, EntitlementsService, PhotosService } from "@/modules/authoring/application";
import { AuthoringError, checkReadiness, type BookStats } from "@/modules/authoring/domain";
import { bookPlanLock, legacyBookPlans } from "@/shared/domain/entitlements";
import { setup as setupOrdering } from "./doubles/ordering";
import { FakeUow, MemBooks, MemEntitlements, MemFiles, MemPhotos, ids, images, noChapters, noQuestions, now, owner, startBook, themes } from "./doubles/authoring";

const LAUNCH = { plans: { standard: { hidden: false }, basic: { hidden: false }, premium: { hidden: false } } };
afterEach(() => applyCatalog(null));

const wizard = { language: "ru" as const, authorName: "Алия", authorGender: "f" as const, recipientName: "Марат", recipientGender: "m" as const, title: "Наша книга" };

function setup(staff: readonly string[] = []) {
  const books = new MemBooks();
  const rights = new MemEntitlements();
  const uow = new FakeUow();
  const exempt = async (userId: string) => staff.includes(userId);
  const service = new BooksService(books, noQuestions, themes, { bookHasOrders: async () => false }, new MemFiles(), ids, uow, { now: () => now }, noChapters, undefined, { entitlements: rights, launched: tariffsLaunched, exempt });
  return { books, rights, uow, service };
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (err) {
    return AuthoringError.is(err) ? err.code : String(err);
  }
};

describe("тарифы v2: новая книга только по праву", () => {
  it("до запуска новых тарифов — как раньше: книга без права и без тарифа", async () => {
    const { service } = setup();
    expect(tariffsLaunched()).toBe(false);
    const book = await service.start("u1", { theme: "love", ...wizard });
    expect(book.plan).toBeNull();
  });

  it("после запуска: без права — noEntitlement; своя книга на Стандарте — kindNotInPlan", async () => {
    applyCatalog(LAUNCH);
    const { service, rights } = setup();
    expect(await code(service.start("u1", { theme: "love", ...wizard }))).toBe("noEntitlement");
    rights.give("u1", "standard");
    expect(await code(service.start("u1", { theme: "blank", ...wizard }))).toBe("kindNotInPlan");
    // Чужое право не подходит.
    rights.give("u2", "premium");
    expect(await code(service.start("u1", { theme: "blank", ...wizard }))).toBe("kindNotInPlan");
  });

  it("книга получает тариф права, право занято; второе — уже нет свободных", async () => {
    applyCatalog(LAUNCH);
    const { service, rights } = setup();
    const e = rights.give("u1", "basic");
    const book = await service.start("u1", { theme: "autobiography", ...wizard });
    expect(book.plan).toBe("basic");
    expect(rights.rows[0]).toMatchObject({ id: e.id, bookId: book.id, usedAt: now });
    expect(await code(service.start("u1", { theme: "love", ...wizard }))).toBe("noEntitlement");
  });

  it("Премиум: своя книга и книга по шаблону; можно выбрать, по какому праву", async () => {
    applyCatalog(LAUNCH);
    const { service, rights } = setup();
    rights.give("u1", "standard");
    const premium = rights.give("u1", "premium");
    const book = await service.start("u1", { theme: "love", ...wizard, entitlementId: premium.id });
    expect(book.plan).toBe("premium");
    expect(rights.rows.find((r) => r.plan === "standard")?.bookId).toBeNull();
  });

  it("сотрудник (тесты менеджеров): любая книга без права и без тарифа — без ограничений, свои права не тратит", async () => {
    applyCatalog(LAUNCH);
    const { service, rights } = setup(["staff1"]);
    rights.give("staff1", "standard");
    for (const theme of ["love", "blank", "autobiography"]) expect((await service.start("staff1", { theme, ...wizard })).plan).toBeNull();
    expect(rights.rows[0].bookId).toBeNull();
    expect(await code(service.start("u1", { theme: "love", ...wizard }))).toBe("noEntitlement");
  });

  it("legacy-право (перенос оплаченных сделок) — по-прежнему любая книга", async () => {
    applyCatalog(LAUNCH);
    const { service, rights } = setup();
    rights.give("u1", "hardcover", { source: "legacy" });
    expect((await service.start("u1", { theme: "blank", ...wizard })).plan).toBe("hardcover");
  });
});

describe("передача черновика книги другому клиенту (CRM)", () => {
  function transferSetup(hasOrders = false) {
    const { books, rights, uow, service } = setup(["staff1"]);
    const transfer = new BookTransferService(books, rights, { bookHasOrders: async () => hasOrders }, uow);
    return { books, rights, service, transfer };
  }

  it("сотрудник завёл книгу у себя — передаёт клиенту: меняется только владелец, содержимое на месте", async () => {
    applyCatalog(LAUNCH);
    const { books, service, transfer } = transferSetup();
    const book = await service.start("staff1", { theme: "love", ...wizard });
    expect(await transfer.transfer(book.id, "u7")).toEqual({ ok: true, fromUserId: "staff1" });
    const moved = await books.findById(book.id);
    expect(moved?.userId).toBe("u7");
    expect(moved?.title).toBe(book.title);
    expect(moved?.plan).toBeNull();
  });

  it("нельзя: тому же клиенту, заказанную, с заказами, с правом на книгу, несуществующую", async () => {
    applyCatalog(LAUNCH);
    const { books, rights, service, transfer } = transferSetup();
    const draft = await service.start("staff1", { theme: "love", ...wizard });
    expect(await transfer.transfer(draft.id, "staff1")).toMatchObject({ ok: false, message: expect.stringContaining("уже у этого клиента") });
    expect(await transfer.transfer("nope", "u7")).toMatchObject({ ok: false, message: "Книга не найдена" });
    // Право клиента привязано к книге — передавать нельзя (право и тариф — прежнего владельца).
    rights.give("u1", "basic");
    const paid = await service.start("u1", { theme: "love", ...wizard });
    expect(await transfer.transfer(paid.id, "u7")).toMatchObject({ ok: false, message: expect.stringContaining("право на книгу") });
    expect((await books.findById(paid.id))?.userId).toBe("u1");
    const withOrders = new BookTransferService(books, rights, { bookHasOrders: async () => true }, new FakeUow());
    books.rows.set(draft.id, draft);
    expect(await withOrders.transfer(draft.id, "u7")).toMatchObject({ ok: false, message: expect.stringContaining("заказы") });
    expect((await books.findById(draft.id))?.userId).toBe("staff1");
  });
});

describe("тарифы v2: фото по тарифу книги", () => {
  const file = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `${i}.jpg`, size: 5, bytes: async () => Buffer.from("image") }));

  it("Стандарт — до 20 фото: сверх — photosPlanLimit с лимитом и событие для CRM", async () => {
    const books = new MemBooks();
    await books.add(startBook({ plan: "standard" }));
    const photos = new MemPhotos();
    const uow = new FakeUow();
    const service = new PhotosService(books, photos, noQuestions, images, new MemFiles(), ids, uow);
    expect((await service.upload("b1", owner, file(20), 140)).created).toHaveLength(20);
    const err = await service.upload("b1", owner, file(1), 140).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "photosPlanLimit", params: [20] });
    expect(uow.published.filter((e) => e.type === "authoring.plan_limit_reached").map((e) => [e.type, e.payload])).toEqual([["authoring.plan_limit_reached", { bookId: "b1", userId: "u1", plan: "standard", limit: "photos", used: 21, max: 20 }]]);
  });

  it("книга без тарифа и прежний тариф — общий предел сайта", async () => {
    const books = new MemBooks();
    await books.add(startBook());
    const service = new PhotosService(books, new MemPhotos(), noQuestions, images, new MemFiles(), ids, new FakeUow());
    expect((await service.upload("b1", owner, file(25), 140)).created).toHaveLength(25);
  });
});

describe("тарифы v2: права по оплате и менеджером", () => {
  function svc(usage: { pages: number; photos: number } = { pages: 10, photos: 5 }) {
    const books = new MemBooks();
    const rights = new MemEntitlements();
    const service = new EntitlementsService(rights, books, new FakeUow(), { now: () => now }, async () => usage);
    return { books, rights, service };
  }

  it("оплата счёта: по праву на каждую книгу счёта; остаток по той же сделке новых прав не даёт", async () => {
    const { rights, service } = svc();
    const first = await service.issueForPaidInvoice({ dealId: "d1", invoiceId: "i1", userId: "u1", plan: "basic", booksCount: 2 });
    expect(first.issued.map((e) => e.plan)).toEqual(["basic", "basic"]);
    const again = await service.issueForPaidInvoice({ dealId: "d1", invoiceId: "i2", userId: "u1", plan: "basic", booksCount: 2 });
    expect(again.issued).toEqual([]);
    expect(rights.rows).toHaveLength(2);
  });

  it("право сразу привязывается к черновику без тарифа, если вид книги входит в тариф", async () => {
    const { books, rights, service } = svc();
    await books.add(startBook());
    rights.drafts = [
      { id: "own", theme: "blank", userId: "u1" },
      { id: "b1", theme: "love", userId: "u1" },
    ];
    const r = await service.issueForPaidInvoice({ dealId: "d1", invoiceId: "i1", userId: "u1", plan: "standard", booksCount: 1 });
    expect(r.attached).toEqual([{ entitlementId: r.issued[0].id, bookId: "b1" }]);
    expect((await books.findById("b1"))?.plan).toBe("standard");
  });

  it("смена тарифа: понижение — только если книга укладывается; своя книга — только Премиум", async () => {
    const { books, rights, service } = svc({ pages: 55, photos: 30 });
    await books.add(startBook());
    const e = rights.give("u1", "basic", { bookId: "b1" });
    await books.setPlan("b1", "basic");
    const down = await service.changePlan(e.id, "standard");
    expect(down).toEqual({ ok: false, message: "Книга не уложится в тариф: страниц 55 из 40, фото 30 из 20" });
    expect(await service.changePlan(e.id, "premium")).toEqual({ ok: true, from: "basic", to: "premium" });
    expect((await books.findById("b1"))?.plan).toBe("premium");
    expect(rights.rows[0].plan).toBe("premium");
  });

  it("ручная выдача, отзыв свободного и привязка к черновику", async () => {
    const { books, rights, service } = svc();
    await books.add(startBook());
    const r = await service.issue({ userId: "u1", dealId: "d1", plan: "premium", count: 1, staffId: "s1", note: " наличные " });
    expect(r.ok && r.issued[0]).toMatchObject({ source: "manager", issuedBy: "s1", note: "наличные" });
    const id = r.ok ? r.issued[0].id : "";
    expect(await service.assignToBook(id, "b1")).toEqual({ ok: true });
    expect(await service.revoke(id)).toEqual({ ok: false, message: "По этому праву уже начата книга — отозвать нельзя" });
    const free = rights.give("u1", "standard");
    expect(await service.revoke(free.id)).toEqual({ ok: true });
    expect(await service.issue({ userId: "u1", dealId: null, plan: "nope", count: 1, staffId: "s1", note: "" })).toEqual({ ok: false, message: "Неизвестный тариф" });
  });
});

describe("тарифы v2: заказ", () => {
  const stats = (s: Partial<BookStats> = {}): BookStats => ({ answered: 20, total: 20, photos: 10, words: 5000, estimatedPages: 60, printedPages: 60, contentPages: 30, emptyChapters: 0, ...s });
  const book = (plan: string | null) => ({ id: "b", theme: "love", coverTemplate: "linen", coverPhotoId: null, coverPhotoExtra: [], authorName: "Алия", format: "a5", plan });
  const errors = (plan: string | null, s: Partial<BookStats> = {}) => checkReadiness(book(plan), stats(s), []).filter((i) => i.level === "error").map((i) => i.text);

  it("сверх лимита страниц с содержанием или фото — заказ закрыт, текст с «свяжитесь с менеджером»", () => {
    expect(errors("standard")).toEqual([]);
    const [pages, photos] = errors("standard", { contentPages: 41, photos: 21 });
    expect(pages).toContain("около 41 страниц с содержанием, а в тарифе «Стандарт» — до 40");
    expect(photos).toContain("21 фото, а в тарифе «Стандарт» — до 20");
    expect(errors("premium", { contentPages: 900 })).toEqual([]);
    expect(errors("hardcover", { contentPages: 900, photos: 140 })).toEqual([]);
  });

  it("книга без тарифа: до запуска — как раньше, после — заказ закрыт", () => {
    expect(errors(null)).toEqual([]);
    applyCatalog(LAUNCH);
    expect(errors(null)).toEqual(["У книги нет тарифа — свяжитесь с менеджером, чтобы оформить заказ."]);
  });

  it("книга на прежнем тарифе: после запуска заказ — только по прежним тарифам, даже снятым с продажи", () => {
    applyCatalog({ plans: { ...LAUNCH.plans, hardcover: { hidden: true }, digital: { hidden: true } } });
    expect(legacyBookPlans("hardcover")).toEqual(["digital", "hardcover"]);
    expect(legacyBookPlans("standard")).toBeNull();
    expect(legacyBookPlans(null)).toBeNull();
  });

  it("новый тариф книги закрепляет тариф заказа, прежний — нет", () => {
    expect(bookPlanLock("premium")).toBe("premium");
    expect(bookPlanLock("hardcover")).toBeNull();
    expect(bookPlanLock(null)).toBeNull();
  });
});

describe("тарифы v2: заказ после запуска", () => {
  it("оплатил по старым условиям (книга на «Твёрдой обложке»), договорённости в сделке нет: заказ — только на прежнем тарифе", async () => {
    applyCatalog({ plans: { ...LAUNCH.plans, hardcover: { hidden: true }, digital: { hidden: true } } });
    const s = setupOrdering();
    s.books.books.get("book-1")!.plan = "hardcover";
    await expect(s.place({ plan: "standard" })).rejects.toMatchObject({ code: "planUnavailable" });
    const o = await s.place({ plan: "hardcover" });
    expect(o.snapshot()).toMatchObject({ plan: "hardcover", price: { itemsAmount: 30000 } });
  });

  it("книга на новом тарифе: заказ на нём, что бы ни прислала форма", async () => {
    applyCatalog(LAUNCH);
    const s = setupOrdering();
    s.books.books.get("book-1")!.plan = "basic";
    const o = await s.place({ plan: "hardcover" });
    expect(o.snapshot()).toMatchObject({ plan: "basic", price: { itemsAmount: 34900 } });
  });
});

describe("тарифы v2: право по любой оплате сделки", () => {
  it("деньги пришли не счётом (вручную, «Новый клиент» с предоплатой) — право по тарифу договорённости; без тарифа — нет; повтор — ничего", async () => {
    const books = new MemBooks();
    const rights = new MemEntitlements();
    const service = new EntitlementsService(rights, books, new FakeUow(), { now: () => now }, async () => null);
    rights.paid = [
      { dealId: "d1", userId: "u1", plan: "basic" },
      { dealId: "d2", userId: "u2", plan: null },
    ];
    expect(await service.issueForPaidDeals()).toEqual([{ dealId: "d1", userId: "u1", plan: "basic", issued: 1, attached: 0 }]);
    expect(rights.rows).toEqual([expect.objectContaining({ dealId: "d1", userId: "u1", plan: "basic", invoiceId: null, source: "payment" })]);
    expect(await service.issueForPaidDeals()).toEqual([]);
  });
});
