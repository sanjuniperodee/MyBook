import { beforeEach, describe, expect, it, vi } from "vitest";

// Страницы оплаты на сайте: блок оплаты есть и тогда, когда кассир Kaspi MyBooks выбит, а покупка платится счётом Sauda.
const kaspi = { available: vi.fn(), canPay: vi.fn(), current: vi.fn() };
vi.mock("server-only", () => ({}));
vi.mock("@/server/container", () => ({ container: () => ({ ordering: { kaspi } }) }));

const { kaspiPaymentProps } = await import("@/server/kaspi-view");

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
