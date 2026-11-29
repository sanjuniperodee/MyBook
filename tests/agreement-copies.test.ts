import { describe, expect, it } from "vitest";
import { agreementCopies, calculatePrice, copiesListPrice, quoteCheckout } from "@/shared/domain/pricing";
import { getPlan, getVisiblePlans } from "@/config/site";
import { checkDealPrice, dealListPrice } from "@/modules/sales/domain/pricing";
import { DiscountError, DiscountPolicy } from "@/shared/domain/discount";
import { DealInvoicesService } from "@/modules/ordering/application/DealInvoicesService";
import { ClientOnboardingService, type OnboardingSales } from "@/modules/clients/application";
import { messagesFor } from "@/i18n/messages";
import { setup } from "./doubles/ordering";
import { setup as clientsSetup, head } from "./doubles/clients";
import { FakeInvoiceSales, MemDealInvoices } from "./doubles/kaspi";

/**
 * Договорённость на тираж: одна книга в N экземплярах за общую сумму (не путать с пакетом — N разными книгами). Сумма
 * покрывает до copies экземпляров, сверх — допэкземпляры по прайсу; скидка считается от прайса тиража.
 */
const hard = getPlan("hardcover")!;
const extra = hard.extraCopyPrice!;
const list10 = hard.price + 9 * extra;
// Как у сделки Д2046: 10 экз. за 140 000, внесено 42 000. Цена — 70% прайса тиража (скидка 30%), чтобы тест не зависел от каталога.
const total = Math.round(list10 * 0.7);
const tirage = { agreedTotal: total, prepaid: 42_000, plan: "hardcover" as const, copies: 10 };
const quote = (quantity: number, agreement: Parameters<typeof quoteCheckout>[0]["agreement"] = tirage, mode?: "agreed" | "advance") =>
  quoteCheckout({ plan: "hardcover", quantity, delivery: "pickup", discount: null, addons: [], agreement, mode });

describe("цена по договорённости на тираж", () => {
  it("прайс тиража: первый экземпляр по тарифу, остальные — допэкземпляры", () => {
    expect(copiesListPrice("hardcover", 1)).toBe(hard.price);
    expect(copiesListPrice("hardcover", 10)).toBe(list10);
    expect(copiesListPrice("digital", 10)).toBe(getPlan("digital")!.price);
    expect(copiesListPrice("nope", 10)).toBe(0);
    expect([agreementCopies(undefined), agreementCopies(0), agreementCopies(3.7), agreementCopies(500)]).toEqual([1, 1, 3, 20]);
  });

  it("10 экземпляров: к оплате — договорённость минус внесённое", () => {
    const q = quote(10);
    expect(q.price.itemsAmount).toBe(list10);
    expect(q.price.amount).toBe(total - 42_000);
    expect(q.agreedDiscount).toBe(list10 - total);
  });

  it("сверх тиража — допэкземпляры по прайсу сверху", () => {
    expect(quote(12).price.amount).toBe(total + 2 * extra - 42_000);
  });

  it("меньше экземпляров — договорённость цену не поднимает (как раньше)", () => {
    expect(quote(1).price.amount).toBe(Math.max(0, Math.min(hard.price, total) - 42_000));
    expect(quote(3).price.amount).toBe(Math.max(0, Math.min(copiesListPrice("hardcover", 3), total) - 42_000));
  });

  it("договорённость на одну книгу не меняется: экземпляры сверх первого — по прайсу", () => {
    const one = { agreedTotal: 30_000, prepaid: 10_000, plan: "hardcover" as const };
    expect(quote(3, one).price.amount).toBe(Math.min(hard.price, 30_000) + 2 * extra - 10_000);
    expect(quote(3, { ...one, copies: 1 }).price.amount).toBe(quote(3, one).price.amount);
    expect(calculatePrice("hardcover", 3, "pickup", null, [], one)).toEqual(calculatePrice("hardcover", 3, "pickup", null, [], { ...one, copies: 1 }));
  });

  it("«с нуля» (аванс) — обычная цена тиража, внесённое вычитается", () => {
    const q = quote(10, tirage, "advance");
    expect(q.price.amount).toBe(list10 - 42_000);
    expect(q.agreedDiscount).toBe(0);
  });

  it("сервер считает так же, как форма: заказ на 10 экз. по тиражу", async () => {
    const t = setup();
    t.setAgreement({ dealId: "d1", dealNumber: 2046, deadline: null, ...tirage });
    const order = await t.place({ plan: "hardcover", quantity: 10, delivery: { method: "pickup", city: null, address: null, postalCode: null } });
    expect(order.snapshot().price.amount).toBe(total - 42_000);
  });
});

describe("лимит скидки — от прайса тиража", () => {
  it("цена тиража сравнивается с прайсом N экземпляров, а не одной книги", () => {
    expect(dealListPrice("hardcover", "manual", 10)).toEqual({ listPrice: list10, planless: false });
    expect(checkDealPrice("hardcover", "manual", total, 40, 10)?.percent).toBe(30);
    // Та же цена за 10 экземпляров ниже прайса больше, чем на 40%: отказ.
    expect(() => checkDealPrice("hardcover", "manual", Math.round(list10 * 0.5), 40, 10)).toThrow(DiscountError);
    // Без тиража — прежнее правило.
    expect(dealListPrice("hardcover", "manual")).toEqual({ listPrice: hard.price, planless: false });
  });

  it("без тарифа — самый дорогой тираж", () => {
    const top = dealListPrice(null, "manual", 10);
    expect(top?.planless).toBe(true);
    expect(top?.listPrice).toBe(Math.max(...getVisiblePlans().map((p) => copiesListPrice(p.id, 10))));
  });
});

describe("заведение клиента с тиражом", () => {
  function harness() {
    const t = clientsSetup();
    const log: string[] = [];
    t.mem.clients.rows.set("new-client", { id: "new-client", name: "Жанна", email: "", phone: "77011234567", managerId: null, source: null, customFields: {} });
    const sales: OnboardingSales = {
      stages: async () => [{ id: "st-work", kind: "open", name: "Взяли в работу" }],
      createDeal: async (d) => (log.push(`deal ${d.amount}`), { id: "deal-9", number: 9 }),
      setAgreedPlan: async () => {},
      setAgreedGifts: async () => {},
      setAgreedCopies: async (id, copies) => void log.push(`copies ${id} ${copies}`),
      setBatch: async () => void log.push("batch"),
      tagDeal: async () => {},
      addPayment: async (p) => (log.push(`pay ${p.amount}`), { id: "pay-1" }),
      linkClient: async () => {},
      absorbRequests: async () => [],
      linkRequests: async () => {},
    };
    const service = new ClientOnboardingService({ provisionClient: async () => ({ id: "new-client", login: "77011234567" }) }, sales, t.clients, t.notes, t.tasks);
    const onboard = (agreed: number, copies: number, maxDiscountPercent: number | null = 40) =>
      service.onboard({ name: "Жанна", phone: "+7 701 123 45 67", email: "", locale: "ru", password: "secret123", city: "", recipient: "Маме", channel: "instagram", assigneeId: "m1", deal: { agreed, copies, prepaid: 42_000, deadline: "", stageId: "", comment: "", plan: "hardcover", planLabel: "твёрдая обложка", maxDiscountPercent } }, head);
    return { t, log, onboard };
  }

  it("одна сделка на весь тираж: сумма, экземпляры, предоплата, заметка", async () => {
    const h = harness();
    await h.onboard(total, 10);
    expect(h.log).toEqual([`deal ${total}`, "copies deal-9 10", "pay 42000"]);
    const [note] = [...h.t.mem.notes.rows.values()];
    expect(note.text).toContain("за тираж 10 экз. одной книги");
  });

  it("цена тиража в пределах лимита — можно, ниже лимита — отказ без аккаунта", async () => {
    await expect(harness().onboard(total, 10)).resolves.toMatchObject({ deal: { number: 9 } });
    // Цена за 10 экз. ниже прайса тиража больше лимита — отказ, аккаунт не заводится.
    const h = harness();
    await expect(h.onboard(Math.round(list10 * 0.5), 10)).rejects.toBeInstanceOf(DiscountError);
    expect(h.log).toEqual([]);
  });

  it("без тиража экземпляры не пишутся (copies = 1 у обычной сделки)", async () => {
    const h = harness();
    await h.onboard(hard.price, 1);
    expect(h.log.some((l) => l.startsWith("copies"))).toBe(false);
  });
});

describe("счёт на тираж", () => {
  function invoiceSetup() {
    const base = setup();
    const sales = new FakeInvoiceSales();
    sales.addDeal("deal-1");
    const invoices = new DealInvoicesService(new MemDealInvoices(), sales, base.uow, base.c);
    const issue = (agreedTotal: number, copies?: number) =>
      invoices.issue({ dealId: "deal-1", conversationId: null, phone: null, clientName: "Жанна", locale: "ru", channel: "whatsapp", plan: "hardcover", agreedTotal, ...(copies ? { copies } : {}), amount: 42_000, purpose: "prepayment", actor: { userId: "staff-1", label: "staff" }, maxDiscountPercent: 40 });
    return { sales, issue };
  }

  it("тираж — в сделку и в счёт; скидка от прайса тиража", async () => {
    const t = invoiceSetup();
    const { invoice } = await t.issue(total, 10);
    expect(invoice.snapshot().copies).toBe(10);
    expect(t.sales.agreements).toEqual([{ dealId: "deal-1", count: 1, agreedTotal: total, copies: 10 }]);
  });

  it("та же цена без тиража — сверх лимита (цена одной книги)", async () => {
    await expect(invoiceSetup().issue(Math.round(hard.price * 0.5))).rejects.toBeInstanceOf(DiscountError);
    expect(DiscountPolicy.percent(list10, total)).toBe(30);
  });

  it("сообщение клиенту называет тираж", () => {
    const msg = messagesFor("ru").pay.message({ name: "Жанна", label: "P-1", plan: "Твёрдая обложка", copies: 10, purpose: "предоплата", amount: "42 000 ₸", link: "l", until: "u", kaspiPhone: null, kaspiOrg: null });
    expect(msg).toContain("персональная книга, тираж 10 экз. (Твёрдая обложка)");
    expect(messagesFor("ru").pay.purposeLine("Твёрдая обложка", "предоплата", 1, 10)).toBe("Персональная книга, тираж 10 экз.: Твёрдая обложка, предоплата");
    expect(messagesFor("kk").pay.message({ name: "", label: "P-1", plan: "x", copies: 10, purpose: "y", amount: "1", link: "l", until: "u", kaspiPhone: null, kaspiOrg: null })).toContain("10 дана");
  });
});
