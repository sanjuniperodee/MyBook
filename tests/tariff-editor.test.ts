import { afterEach, describe, expect, it } from "vitest";
import { applyCatalog, getPlan, getPlans, getVisiblePlans, sanitizeOverrides, soldAddons } from "@/config/site";
import { calculatePrice } from "@/shared/domain/pricing";
import { bookEntitlements, kindAllowed } from "@/shared/domain/entitlements";
import { planBadge, planFeatureLines, planIntro, planName, planRows } from "@/i18n/plan-texts";
import { planLabel } from "@/modules/ordering/ui/labels";

// Тарифы из админки: созданные тарифы, состав каждого (что входит), тексты по языкам и порядок — данными, а не кодом.

afterEach(() => applyCatalog(null));

const custom = {
  id: "t-family",
  printed: true,
  price: 39900,
  extraCopyPrice: 15000,
  hidden: false,
  position: 15,
  includedCopies: 3,
  pages: 80,
  photos: 50,
  features: { kinds: ["gift", "blank"], aiWriter: true, personalManager: false, qr: true, ghostwriting: false, giftBox: false, digitalCopy: true, express: true },
  texts: { ru: { name: "Семейный", badge: "Новинка", intro: "Для большой семьи" }, kk: { name: "Отбасылық" } },
};

describe("созданный тариф", () => {
  it("попадает в каталог по порядку, с составом, лимитами, ценой и экземплярами в цене", () => {
    applyCatalog({ customPlans: [custom] } as never);
    expect(getPlans().map((p) => p.id).slice(0, 3)).toEqual(["standard", "t-family", "basic"]);
    expect(getVisiblePlans().map((p) => p.id)).toContain("t-family");
    const e = bookEntitlements("t-family");
    expect(e).toMatchObject({ legacy: false, limits: { pages: 80, photos: 50 }, aiWriter: true, personalManager: false, qr: true });
    expect(kindAllowed(e, "blank")).toBe(true);
    expect(kindAllowed(e, "autobiography")).toBe(false);
    expect(calculatePrice("t-family", 4, null).itemsAmount).toBe(39900 + 15000);
  });

  it("допы — по составу: коробки нет — продаётся упаковка; экспресс разрешён", () => {
    applyCatalog({ customPlans: [custom] } as never);
    expect(soldAddons("t-family").map((a) => a.id).sort()).toEqual(["express", "giftwrap"]);
    expect(soldAddons("premium").map((a) => a.id)).toEqual([]);
    expect(soldAddons("unknown")).toEqual([]);
  });

  it("тексты: своё на языке, иначе по-русски; CRM — по-русски", () => {
    applyCatalog({ customPlans: [custom] } as never);
    expect(planName("t-family", "kk")).toBe("Отбасылық");
    expect(planName("t-family", "en")).toBe("Семейный");
    expect(planBadge("t-family", "ru")).toBe("Новинка");
    expect(planIntro("t-family", "ru")).toEqual({ lead: "", text: "Для большой семьи" });
    expect(planLabel("t-family")).toBe("Семейный");
    expect(planFeatureLines("t-family", "ru")).toContain("+1 экземпляр книги в подарок");
  });

  it("без названия, с чужим или кривым кодом — отбрасывается; дубликаты кода — тоже", () => {
    const o = sanitizeOverrides({ customPlans: [{ ...custom, texts: {} }, { ...custom, id: "premium" }, { ...custom, id: "Bad Id" }, custom, custom] });
    expect(o.customPlans?.map((p) => p.id)).toEqual(["t-family"]);
  });
});

describe("заводской тариф: состав и тексты из админки", () => {
  it("функции и виды книг меняются по одной, остальное — заводское", () => {
    applyCatalog({ plans: { standard: { features: { aiWriter: true, kinds: ["gift", "autobiography", "blank"] }, texts: { ru: { name: "Старт" } }, featured: true } } });
    const e = bookEntitlements("standard");
    expect(e.aiWriter).toBe(true);
    expect(e.personalManager).toBe(false);
    expect(kindAllowed(e, "blank")).toBe(true);
    expect(planName("standard", "ru")).toBe("Старт");
    expect(planName("standard", "kk")).toBe("Стандарт");
    expect(getPlan("standard")?.featured).toBe(true);
  });

  it("у прежних тарифов состав не меняется — только цены, продажа, тексты и порядок", () => {
    const o = sanitizeOverrides({ plans: { hardcover: { features: { aiWriter: false }, includedCopies: 3, texts: { ru: { name: "Классика" } }, position: 5 } } });
    expect(o.plans?.hardcover).toEqual({ texts: { ru: { name: "Классика" } }, position: 5 });
  });

  it("ряды карточки витрины — по составу (коробка только у печатного)", () => {
    const rows = planRows(getPlan("premium")!, "ru");
    expect(rows.find((r) => r.label.startsWith("QR"))?.on).toBe(true);
    expect(rows.find((r) => r.label === "Персональный менеджер")?.on).toBe(true);
    applyCatalog({ plans: { premium: { features: { qr: false } } } });
    expect(planRows(getPlan("premium")!, "ru").find((r) => r.label.startsWith("QR"))?.on).toBe(false);
  });
});
