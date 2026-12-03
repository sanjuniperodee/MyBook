import { afterEach, describe, expect, it } from "vitest";
import { applyCatalog, getPlan, getPlans, getVisiblePlans, sanitizeOverrides, soldAddons } from "@/config/site";
import { calculatePrice, copiesListPrice, includedCopies, orderQuantity } from "@/shared/domain/pricing";
import { bookEntitlements, canAddPhoto, kindAllowed, limitsExceeded } from "@/shared/domain/entitlements";
import { messagesFor } from "@/i18n/messages";
import { locales } from "@/i18n/config";

afterEach(() => applyCatalog(null));

describe("тарифы v2: каталог", () => {
  it("новые тарифы заведены скрытыми: витрина до запуска прежняя", () => {
    expect(getVisiblePlans().map((p) => p.id)).toEqual(["digital", "hardcover"]);
    expect(getPlans().map((p) => p.id)).toEqual(["digital", "hardcover", "standard", "basic", "premium"]);
  });

  it("цены, предоплата, рассрочка и лимиты — как в макете", () => {
    expect(getPlan("standard")).toMatchObject({ price: 30900, prepayment: 10000, installmentMonthly: 3000, extraCopyPrice: 19000, includedCopies: 1, limits: { pages: 40, photos: 20 } });
    expect(getPlan("basic")).toMatchObject({ price: 34900, prepayment: 10000, installmentMonthly: 3420, extraCopyPrice: 19000, featured: true, limits: { pages: 120, photos: 60 } });
    expect(getPlan("premium")).toMatchObject({ price: 49900, compareAtPrice: 59900, prepayment: 20000, installmentMonthly: 4920, extraCopyPrice: 19000, includedCopies: 2, limits: { pages: null, photos: 140 } });
  });

  it("запуск: владелец открывает новые тарифы и скрывает прежние", () => {
    applyCatalog({ plans: { standard: { hidden: false }, basic: { hidden: false }, premium: { hidden: false }, hardcover: { hidden: true }, digital: { hidden: true } } });
    expect(getVisiblePlans().map((p) => p.id)).toEqual(["standard", "basic", "premium"]);
    // Прежние тарифы читаются: старые заказы и книги.
    expect(getPlan("hardcover")).toMatchObject({ price: 30000, legacy: true });
  });

  it("владелец меняет лимиты, предоплату, рассрочку и зачёркнутую цену; 0 страниц — без лимита, 0 зачёркнутой — нет её", () => {
    applyCatalog({ plans: { standard: { pages: 50, photos: 30, prepayment: 12000, installmentMonthly: 3100 }, basic: { pages: 0 }, premium: { compareAtPrice: 0 } } });
    expect(getPlan("standard")).toMatchObject({ prepayment: 12000, installmentMonthly: 3100, limits: { pages: 50, photos: 30 } });
    expect(getPlan("basic")?.limits.pages).toBeNull();
    expect(getPlan("premium")?.compareAtPrice).toBeUndefined();
  });

  it("лимиты и предоплата прежних тарифов из админки не меняются; мусор отбрасывается", () => {
    const o = sanitizeOverrides({ plans: { hardcover: { pages: 10, photos: 5, prepayment: 1 }, standard: { photos: 0, pages: -1, prepayment: "x" } } });
    expect(o.plans?.hardcover).toBeUndefined();
    expect(o.plans?.standard).toBeUndefined();
  });

  it("подарочная коробка входит в новые тарифы: платного допа «упаковка» у них нет", () => {
    for (const id of ["standard", "basic", "premium"] as const) expect(soldAddons(id).some((a) => a.id === "giftwrap")).toBe(false);
    expect(soldAddons("hardcover").some((a) => a.id === "giftwrap")).toBe(true);
  });

  it("у каждого тарифа есть название на всех языках", () => {
    for (const locale of locales) for (const p of getPlans()) expect(messagesFor(locale).common.plans[p.id].name, `${locale}/${p.id}`).toBeTruthy();
  });
});

describe("тарифы v2: цена", () => {
  it("Премиум: два экземпляра в цене, второй в подарок; третий — по цене допэкземпляра", () => {
    expect(includedCopies(getPlan("premium")!)).toBe(2);
    expect(orderQuantity(getPlan("premium")!, 1)).toBe(2);
    expect(calculatePrice("premium", 1, null).itemsAmount).toBe(49900);
    expect(calculatePrice("premium", 2, null).itemsAmount).toBe(49900);
    expect(calculatePrice("premium", 3, null).itemsAmount).toBe(49900 + 19000);
    expect(copiesListPrice("premium", 3)).toBe(49900 + 19000);
  });

  it("Стандарт и Базовый: допэкземпляр 19 000; прежний hardcover — как раньше", () => {
    expect(calculatePrice("standard", 2, null).itemsAmount).toBe(30900 + 19000);
    expect(calculatePrice("basic", 1, null).itemsAmount).toBe(34900);
    expect(calculatePrice("hardcover", 2, null).itemsAmount).toBe(30000 + 17900);
    expect(orderQuantity(getPlan("digital")!, 5)).toBe(1);
  });

  it("договорённость на Премиум: цена книги покрывает оба экземпляра", () => {
    const p = calculatePrice("premium", 2, null, null, [], { agreedTotal: 45000, prepaid: 20000 });
    expect(p).toMatchObject({ itemsAmount: 49900, discountAmount: 4900, prepaidAmount: 20000, amount: 25000 });
  });
});

describe("тарифы v2: что тариф даёт книге", () => {
  it("Стандарт: только по шаблону, 40 страниц, 20 фото, без ИИ-помощника по тексту, без личного менеджера и QR", () => {
    const e = bookEntitlements("standard");
    expect(e).toMatchObject({ plan: "standard", legacy: false, limits: { pages: 40, photos: 20 }, aiWriter: false, personalManager: false, qr: false, ghostwriting: false });
    expect(kindAllowed(e, "gift")).toBe(true);
    expect(kindAllowed(e, "autobiography")).toBe(true);
    expect(kindAllowed(e, "blank")).toBe(false);
  });

  it("Базовый: по шаблону, 120 страниц, 60 фото, ИИ-помощник и личный менеджер", () => {
    const e = bookEntitlements("basic");
    expect(e).toMatchObject({ limits: { pages: 120, photos: 60 }, aiWriter: true, personalManager: true, qr: false });
    expect(kindAllowed(e, "blank")).toBe(false);
  });

  it("Премиум: своя книга и по шаблону, без лимита страниц, QR, редактор пишет за клиента", () => {
    const e = bookEntitlements("premium");
    expect(e).toMatchObject({ limits: { pages: null, photos: 140 }, qr: true, ghostwriting: true });
    expect(kindAllowed(e, "blank")).toBe(true);
    expect(kindAllowed(e, "gift")).toBe(true);
  });

  it("прежний тариф, книга без тарифа и неизвестный тариф — без ограничений, как было", () => {
    for (const plan of ["hardcover", "digital", null, "nope"]) {
      const e = bookEntitlements(plan);
      expect(e.legacy).toBe(true);
      expect(e.limits.pages).toBeNull();
      expect(kindAllowed(e, "blank")).toBe(true);
      expect(e.aiWriter && e.qr).toBe(true);
    }
    expect(bookEntitlements(null).plan).toBeNull();
    expect(bookEntitlements("nope").plan).toBeNull();
  });

  it("лимит превышен только сверх лимита; фото — не больше тарифа и общего предела сайта", () => {
    const e = bookEntitlements("standard");
    expect(limitsExceeded(e, { pages: 40, photos: 20 })).toEqual([]);
    expect(limitsExceeded(e, { pages: 41, photos: 21 })).toEqual(["pages", "photos"]);
    expect(limitsExceeded(bookEntitlements("premium"), { pages: 900, photos: 10 })).toEqual([]);
    expect(canAddPhoto(e, 19)).toBe(true);
    expect(canAddPhoto(e, 20)).toBe(false);
    expect(canAddPhoto(bookEntitlements("premium"), 50, 50)).toBe(false);
  });

  it("лимиты из админки доходят до книги", () => {
    applyCatalog({ plans: { standard: { pages: 60, photos: 25 } } });
    expect(bookEntitlements("standard").limits).toEqual({ pages: 60, photos: 25 });
  });
});

describe("тарифы v2: калькулятор на сайте", () => {
  it("Премиум: два экземпляра в цене, третий — по цене допэкземпляра; у Стандарта — как раньше", async () => {
    const { calcPrice } = await import("@/lib/tools/price");
    const premium = { id: "premium", price: 49900, extraCopyPrice: 19000, printed: true, includedCopies: 2 };
    expect(calcPrice(premium, 1, [], [])).toMatchObject({ copies: 2, extraCopies: 0, total: 49900 });
    expect(calcPrice(premium, 3, [], [])).toMatchObject({ copies: 3, extraCopies: 19000, total: 68900 });
    expect(calcPrice({ id: "standard", price: 30900, extraCopyPrice: 19000, printed: true }, 2, [], [])).toMatchObject({ total: 49900 });
  });
});
