import { describe, expect, it } from "vitest";
import { OrdersService } from "@/modules/ordering/application/OrdersService";
import { OrderingError } from "@/modules/ordering";
import { admin, clock, FakeUow, MemBooks, MemOrders, MemPromos } from "./doubles/ordering";

const spec = { format: "a5", pageCount: 114, spineMm: 4.3, coverWidthMm: 348.3, coverHeightMm: 247, generatedAt: "2026-12-07T00:00:00Z", fingerprint: "files:0123456789abcdef" };

function setup(plan: string | null = "premium", dealId = "deal-1") {
  const orders = new MemOrders();
  const books = new MemBooks();
  const imported: { orderId: string; number: number; title: string }[] = [];
  const printFiles = {
    prepare: async () => null,
    importClientFiles: async (job: { orderId: string; number: number; title: string }) => {
      imported.push({ orderId: job.orderId, number: job.number, title: job.title });
      return spec;
    },
  };
  const agreements = { agreementFor: async () => ({ dealId, dealNumber: 2688, agreedTotal: 49900, prepaid: 0, deadline: null, plan }) };
  const svc = new OrdersService(orders, new MemPromos(), books, { rememberPhoneIfMissing: async () => {}, activeStaff: async () => null }, printFiles, { provider: () => "manual", currency: () => "KZT" }, agreements, new FakeUow([orders, books]), clock(), undefined, undefined, books.layout);
  books.books.set("book-9", { userId: "user-1", status: "draft", blocking: "empty", plan: "premium" });
  const place = () =>
    svc.placeFromFiles({ userId: "user-1", bookId: "book-9", title: "Dilroz", format: "a5", dealId: "deal-1", contact: { name: "Миролим", phone: "+77783983798", email: "" }, files: { block: Buffer.from("b"), cover: Buffer.from("c") } }, admin);
  return { orders, books, imported, place };
}

describe("заказ из готовых файлов клиента", () => {
  it("следующий номер, цена договорённости, файлы — в заказ, макет согласован, книга закрыта", async () => {
    const t = setup();
    const order = await t.place();
    const s = order.snapshot();
    expect(order.number).toBe(101);
    expect(t.imported).toEqual([{ orderId: order.id, number: 101, title: "Dilroz" }]);
    expect(s.plan).toBe("premium");
    expect(s.price.amount).toBe(49900);
    expect(s.status).toBe("pending_payment");
    expect(s.printSpec).toEqual(spec);
    expect(s.layoutApproval).toMatchObject({ required: true, fingerprint: spec.fingerprint });
    expect(s.layoutApproval.approvedAt).not.toBeNull();
    expect(t.books.books.get("book-9")!.status).toBe("ordered");
    expect(t.orders.history.some((h) => h.note.includes("Заказ из готовых файлов клиента"))).toBe(true);
  });

  it("только по сделке с печатным тарифом договорённости", async () => {
    await expect(setup(null).place()).rejects.toThrow(OrderingError);
    await expect(setup("digital").place()).rejects.toThrow(/без печати/);
    await expect(setup("premium", "deal-other").place()).rejects.toThrow(/другая открытая сделка/);
  });
});
