import { beforeEach, describe, expect, it, vi } from "vitest";

// Страницы оплаты на сайте: блок оплаты есть и тогда, когда кассир Kaspi MyBooks выбит, а покупка платится счётом Sauda.
const kaspi = { available: vi.fn(), canPay: vi.fn(), current: vi.fn() };
vi.mock("server-only", () => ({}));
vi.mock("@/server/container", () => ({ container: () => ({ ordering: { kaspi } }) }));

const { invoiceView, kaspiPaymentProps } = await import("@/server/kaspi-view");
const { PaymentInvoice } = await import("@/modules/ordering");

describe("kaspiPaymentProps", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    kaspi.current.mockResolvedValue(null);
    kaspi.available.mockResolvedValue(false);
  });

  it.each(["order", "gift", "ai_pack", "media_pack"] as const)("%s: кассир MyBooks недоступен, оплата через Sauda включена — блок оплаты есть", async (kind) => {
    kaspi.canPay.mockResolvedValue(true);
    expect(await kaspiPaymentProps({ kind, id: "x1" }, "+77011234567")).toEqual({ initial: null, defaultPhone: "+77011234567" });
  });

  it("платить нечем — блока нет", async () => {
    kaspi.canPay.mockResolvedValue(false);
    expect(await kaspiPaymentProps({ kind: "order", id: "o1" }, "")).toBeNull();
  });
});

describe("invoiceView: счёт Sauda", () => {
  const NOW = new Date("2026-12-18T09:00:00Z");
  const invoice = (externalId: string, checkoutUrl: string, method: "qr" | "invoice" = "qr") =>
    PaymentInvoice.issue("i1", { provider: "kaspi", target: { kind: "order", id: "o1" }, method, externalId, phone: "+77011234567", amount: 45_000, checkoutUrl, qrToken: null, expiresAt: null }, NOW);

  it("клиенту — страница счёта Sauda; ссылки «в Kaspi» нет", async () => {
    const view = await invoiceView(invoice("ext:inv-1", "https://app.sauda.test/pay/token-1"));
    expect(view).toMatchObject({ payPage: "https://app.sauda.test/pay/token-1", link: null, qrSvg: null, status: "pending" });
  });

  it("страница не по https в браузер не уходит", async () => {
    expect((await invoiceView(invoice("ext:inv-1", "javascript:alert(1)"))).payPage).toBeNull();
  });

  it("счёт кассира MyBooks — как раньше: ссылка только в Kaspi, страницы Sauda нет", async () => {
    const view = await invoiceView(invoice("kaspi-op-1", "https://pay.kaspi.kz/pay/abc", "invoice"));
    expect(view).toMatchObject({ link: "https://pay.kaspi.kz/pay/abc", payPage: null });
  });
});
