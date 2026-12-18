import { beforeEach, describe, expect, it, vi } from "vitest";

// Страница заказа на сайте: блок оплаты есть и тогда, когда кассир Kaspi MyBooks выбит, а заказ платится счётом Sauda.
const kaspi = { available: vi.fn(), availableForOrders: vi.fn(), current: vi.fn() };
vi.mock("server-only", () => ({}));
vi.mock("@/server/container", () => ({ container: () => ({ ordering: { kaspi } }) }));

const { kaspiPaymentProps } = await import("@/server/kaspi-view");

describe("kaspiPaymentProps", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    kaspi.current.mockResolvedValue(null);
  });

  it("заказ: кассир MyBooks недоступен, оплата через Sauda включена — блок оплаты есть", async () => {
    kaspi.available.mockResolvedValue(false);
    kaspi.availableForOrders.mockResolvedValue(true);
    expect(await kaspiPaymentProps({ kind: "order", id: "o1" }, "+77011234567")).toEqual({ initial: null, defaultPhone: "+77011234567" });
  });

  it("заказ: платить нечем — блока нет", async () => {
    kaspi.available.mockResolvedValue(false);
    kaspi.availableForOrders.mockResolvedValue(false);
    expect(await kaspiPaymentProps({ kind: "order", id: "o1" }, "")).toBeNull();
  });

  it("сертификат платится только через Kaspi MyBooks — Sauda его не выручает", async () => {
    kaspi.available.mockResolvedValue(false);
    kaspi.availableForOrders.mockResolvedValue(true);
    expect(await kaspiPaymentProps({ kind: "gift", id: "g1" }, "")).toBeNull();
    expect(kaspi.availableForOrders).not.toHaveBeenCalled();
  });
});
