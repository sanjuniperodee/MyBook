import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * WhatsApp магазина в «Маркетинге» — тот же номер, что в реквизитах на сайте (crm.whatsappNumber): правила как в «Сайт» →
 * «Реквизиты продавца». «8 701…» не превращается в wa.me/87011234567, менять может только руководитель, изменение — в журнал.
 */
const w = vi.hoisted(() => ({ stored: {} as Record<string, string>, audits: [] as unknown[][], perms: [] as string[] }));

vi.mock("@/server/access", () => ({
  assertStaff: async (perm: string) => (w.perms.push(perm), { user: { id: "boss", email: "boss@b.kz" } }),
  audit: async (_s: unknown, ...rest: unknown[]) => void w.audits.push(rest),
}));
vi.mock("@/modules/workspace", () => ({
  getSetting: async (k: string) => w.stored[k] ?? "",
  saveSettings: async (values: Record<string, string>) => void Object.assign(w.stored, values),
}));
vi.mock("@/server/container", () => ({ container: () => ({}) }));

const { saveAdLabelAction, saveWhatsappNumberAction } = await import("@/server/crm-actions/marketing");
const { crmMarketingSettings } = await import("@/modules/marketing/infrastructure/adapters");
const { admin } = await import("@/i18n/admin");

const form = (number: string) => {
  const f = new FormData();
  f.set("number", number);
  return f;
};

describe("WhatsApp магазина в «Маркетинге»", () => {
  beforeEach(() => {
    w.stored = {};
    w.audits = [];
    w.perms = [];
  });

  it("«8 701 123 45 67» сохраняется как 77011234567, по праву «Настройки», с записью в журнал", async () => {
    w.stored["crm.whatsappNumber"] = "77020000001";
    expect(await saveWhatsappNumberAction({}, form("8 701 123 45 67"))).toEqual({ ok: "Сохранено" });
    expect(w.perms).toEqual(["settings.manage"]);
    expect(w.stored["crm.whatsappNumber"]).toBe("77011234567");
    expect(w.audits).toEqual([["settings.update", "settings", "crm.whatsappNumber", { from: "77020000001", to: "77011234567" }]]);
  });

  it("заглушка и короткий номер не сохраняются; пустое поле — вернуть номер из реквизитов сайта", async () => {
    expect(await saveWhatsappNumberAction({}, form("+7 700 000 00 00"))).toEqual({ error: admin.sellerWhatsappInvalid });
    expect(await saveWhatsappNumberAction({}, form("12345"))).toEqual({ error: admin.sellerWhatsappInvalid });
    expect(w.stored).toEqual({});
    expect(await saveWhatsappNumberAction({}, form(""))).toEqual({ ok: "Сохранено" });
    expect(w.stored["crm.whatsappNumber"]).toBe("");
  });

  it("номер, сохранённый раньше как 87011234567, рекламные ссылки и /love читают как 77011234567", async () => {
    const settings = crmMarketingSettings({ get: async () => "87011234567", getMany: async () => ({}) as never });
    expect(await settings.whatsappNumber()).toBe("77011234567");
  });
});

describe("подпись объявления Meta в отчёте «Лендинг»", () => {
  beforeEach(() => {
    w.stored = {};
    w.audits = [];
    w.perms = [];
  });

  it("по праву «Промокоды и ссылки», в настройку marketing.adLabels и в журнал; пустое название снимает подпись", async () => {
    expect(await saveAdLabelAction({ adId: "120252037946190026", name: " Новый год " })).toEqual({ ok: true });
    expect(w.perms).toEqual(["promo.manage"]);
    expect(JSON.parse(w.stored["marketing.adLabels"])).toEqual({ "120252037946190026": "Новый год" });
    expect(w.audits[0]).toEqual(["settings.update", "settings", "marketing.adLabels", { adId: "120252037946190026", from: "", to: "Новый год" }]);
    expect(await saveAdLabelAction({ adId: "120252037946190026", name: "" })).toEqual({ ok: true });
    expect(JSON.parse(w.stored["marketing.adLabels"])).toEqual({});
  });

  it("неверный номер объявления и длинное название — ошибка, настройка не меняется", async () => {
    expect(await saveAdLabelAction({ adId: "id с пробелом", name: "x" })).toEqual({ ok: false, error: admin.adIdInvalid });
    expect(await saveAdLabelAction({ adId: "1", name: "x".repeat(81) })).toEqual({ ok: false, error: admin.adLabelTooLong(80) });
    expect(w.stored["marketing.adLabels"]).toBeUndefined();
  });
});

describe("настройки лендинга из CRM", () => {
  beforeEach(() => {
    w.stored = {};
    w.audits = [];
    w.perms = [];
  });

  it("по праву «Промокоды и ссылки»: приводится к виду по умолчанию и сохраняется в landing.podarok", async () => {
    const { saveLandingConfigAction, resetLandingConfigAction } = await import("@/server/crm-actions/marketing");
    expect(await saveLandingConfigAction({ discount: "10%", hack: 1 })).toEqual({ ok: true });
    expect(w.perms).toEqual(["promo.manage"]);
    const saved = JSON.parse(w.stored["landing.podarok"]);
    expect(saved.discount).toBe("10%");
    expect(saved.hack).toBeUndefined();
    expect(saved.copy.ru.titleAccent).toBe("любишь");
    expect(await resetLandingConfigAction()).toEqual({ ok: true });
    expect(w.stored["landing.podarok"]).toBe("");
  });

  it("файл не из хранилища и повтор креатива — ошибка, ничего не сохраняется", async () => {
    const { saveLandingConfigAction } = await import("@/server/crm-actions/marketing");
    expect(await saveLandingConfigAction({ media: { qr: "../../x.jpg" } })).toEqual({ ok: false, error: admin.landingMediaInvalid("../../x.jpg") });
    expect(await saveLandingConfigAction({ creatives: [{ key: "a", ru: "1" }, { key: "A", ru: "2" }] })).toEqual({ ok: false, error: admin.landingCreativeDuplicate });
    expect(w.stored["landing.podarok"]).toBeUndefined();
  });
});
