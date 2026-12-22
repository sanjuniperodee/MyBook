import { describe, expect, it } from "vitest";
import { LandingService } from "@/modules/marketing/application";
import { buildLandingReport, creativePhrase, isTestVisit, keptPhrase, landingPeriod, parseAdLabels, phraseCreative, rateLabel, visitAd, visitCreative, visitPlatform, withAdLabel, type LandingReportRow } from "@/modules/marketing/domain";
import { AD_CREATIVES } from "@/lib/content/ad-skidka";
import { PODAROK_DEFAULTS } from "@/lib/content/podarok";

const DEFAULT_TEXT = PODAROK_DEFAULTS.defaultText.ru;
import { landingReportText } from "@/i18n/crm-landing";

const TZ = "Asia/Almaty";
const at = (local: string) => new Date(`${local}+05:00`);

const row = (p: Partial<LandingReportRow> = {}): LandingReportRow => ({
  id: Math.random().toString(36).slice(2),
  utmSource: "ig",
  utmCampaign: "120252037883290026",
  utmContent: "120252037946190026",
  adId: "",
  creative: "",
  inApp: "instagram",
  createdAt: at("2026-11-28T12:00:00"),
  clickedAt: null,
  conversationId: null,
  match: null,
  contactName: "",
  phone: "",
  dealId: null,
  dealNumber: null,
  paid: false,
  firstMessage: "",
  firstMessageAt: null,
  ...p,
});

describe("отчёт «Лендинг»: период по дням CRM", () => {
  const now = at("2026-11-29T00:30:00"); // уже 29.11 в Алматы, ещё 28.11 по UTC
  it("сегодня, вчера и 7 дней — по Алматы", () => {
    expect(landingPeriod({ preset: "today", now, tz: TZ })).toMatchObject({ preset: "today", first: "2026-11-29", last: "2026-11-29", bad: false });
    const y = landingPeriod({ preset: "yesterday", now, tz: TZ });
    expect(y).toMatchObject({ first: "2026-11-28", last: "2026-11-28", days: ["2026-11-28"] });
    expect(y.from.toISOString()).toBe("2026-11-27T19:00:00.000Z");
    expect(y.to.toISOString()).toBe("2026-11-28T19:00:00.000Z");
    expect(landingPeriod({ preset: "7d", now, tz: TZ }).days).toHaveLength(7);
  });

  it("свои даты: не из будущего и не длиннее 90 дней; неверные — сегодня с предупреждением", () => {
    expect(landingPeriod({ preset: "custom", from: "2026-11-27", to: "2026-12-05", now, tz: TZ })).toMatchObject({ first: "2026-11-27", last: "2026-11-29", bad: false });
    expect(landingPeriod({ preset: "custom", from: "2026-11-28", to: "2026-11-27", now, tz: TZ })).toMatchObject({ preset: "today", bad: true });
    expect(landingPeriod({ preset: "custom", from: "2026-02-30", to: "2026-11-27", now, tz: TZ })).toMatchObject({ preset: "today", bad: true });
    expect(landingPeriod({ preset: "custom", from: "2026-01-01", to: "2026-11-27", now, tz: TZ })).toMatchObject({ preset: "today", bad: true });
    expect(landingPeriod({ preset: "что-то", now, tz: TZ })).toMatchObject({ preset: "today", bad: false });
  });
});

describe("отчёт «Лендинг»: креатив, площадка, фраза", () => {
  it("креатив — свой столбец, у старых — кампания из ?c=, номер кампании Meta до 29.11 — неизвестен", () => {
    expect(visitCreative(row({ creative: "novyigod" }))).toBe("novyigod");
    expect(visitCreative(row({ utmCampaign: "Nurtik" }))).toBe("nurtik");
    expect(visitCreative(row({ createdAt: at("2026-11-28T23:00:00") }))).toBe("?");
    expect(visitCreative(row({ createdAt: at("2026-11-29T10:00:00") }))).toBe("");
    expect(visitCreative(row({ utmCampaign: "" }))).toBe("");
    // До 29.11 с рекламы Meta: креатив узнаём по отправленной фразе.
    expect(visitCreative(row({ createdAt: at("2026-11-28T23:00:00"), firstMessage: AD_CREATIVES.novyigod.ru }))).toBe("novyigod");
    expect(visitCreative(row({ createdAt: at("2026-11-28T23:00:00"), firstMessage: "Саламатсыз ба" }))).toBe("?");
  });

  it("креатив по фразе: самая длинная подходящая; фраза по умолчанию — без креатива; своё — null", () => {
    expect(phraseCreative(`${AD_CREATIVES.nurtik.ru}`)).toBe("nurtik");
    expect(phraseCreative(DEFAULT_TEXT)).toBe("");
    expect(phraseCreative("Здравствуйте, можно ваш прайс?")).toBeNull();
    expect(phraseCreative("")).toBeNull();
    // Фразы, которые отличаются только знаками и регистром, — по точной фразе; поправил знак — по сходству.
    expect(phraseCreative("Добрый день! Хочу узнать про книгу")).toBe("2");
    expect(phraseCreative("Добрый день, хочу узнать про книгу")).toBe("смм стоя");
    expect(phraseCreative("Здравствуйте, хочу заказать книгу")).toBe("ернар");
    expect(phraseCreative("Здравствуйте! Хочу книгу в подарок")).toBe("1");
    expect(phraseCreative("здравствуйте хочу подарить такую книгу")).toBe("6");
    // Креативы и фраза по умолчанию — из настроек лендинга в CRM.
    const phrases = { creatives: { zima: "Хочу зимнюю книгу" }, defaultText: "Привет!" };
    expect(phraseCreative("Хочу зимнюю книгу маме", phrases)).toBe("zima");
    expect(phraseCreative("Привет! Сколько стоит?", phrases)).toBe("");
    expect(creativePhrase("zima", phrases)).toBe("Хочу зимнюю книгу");
    expect(creativePhrase("нет-такого", phrases)).toBe("Привет!");
  });

  it("объявление — utm_content или ad_id; незаполненный шаблон Meta — не объявление", () => {
    expect(visitAd(row({ utmContent: "", adId: "123456789" }))).toBe("123456789");
    expect(visitAd(row({ utmContent: "{{ad.id}" }))).toBe("");
  });

  it("площадка — utm_source Meta, без меток — приложение или прямой заход", () => {
    expect(visitPlatform(row({ utmSource: "AN" }))).toBe("an");
    expect(visitPlatform(row({ utmSource: "", inApp: "instagram" }))).toBe("app:instagram");
    expect(visitPlatform(row({ utmSource: "", inApp: "" }))).toBe("direct");
    // Подписи есть у всех площадок Meta.
    for (const k of ["ig", "fb", "an", "wa", "th", "app:instagram", "direct"]) expect(landingReportText("ru").platforms[k]).toBeTruthy();
  });

  it("клиент отправил готовую фразу или своё", () => {
    expect(keptPhrase(`${AD_CREATIVES.novyigod.ru}`, AD_CREATIVES.novyigod.ru)).toBe(true);
    expect(keptPhrase("здравствуйте хочу книгу в подарок на новый год!!", AD_CREATIVES.novyigod.ru)).toBe(true);
    expect(keptPhrase(DEFAULT_TEXT, null)).toBe(true);
    expect(keptPhrase("Здравствуйте, можно ваш прайс?", AD_CREATIVES.novyigod.ru)).toBe(false);
    expect(keptPhrase("", AD_CREATIVES.novyigod.ru)).toBe(false);
  });

  it("тестовый заход — по кампании или креативу (креатив хранится и при метках Meta)", () => {
    expect(isTestVisit({ utmCampaign: "lp-check3" })).toBe(true);
    expect(isTestVisit({ utmCampaign: "120252037883290026", creative: "test-1" })).toBe(true);
    expect(isTestVisit({ utmCampaign: "120252037883290026", creative: "novyigod" })).toBe(false);
  });

  it("доля — с одним знаком через запятую", () => {
    expect(rateLabel(8, 15)).toBe("53,3%");
    expect(rateLabel(0, 0)).toBe("—");
  });
});

describe("отчёт «Лендинг»: сводка", () => {
  // 28.11: заходы (часть с нажатием), две заявки — по времени и по коду, одна оплачена; тест сотрудника не считается.
  const rows = [
    row({ creative: "novyigod", clickedAt: at("2026-11-28T10:01:00"), conversationId: "c1", match: "time", contactName: "Айжан", phone: "77079291801", dealId: "d1", dealNumber: 1979, paid: true, firstMessage: "Сколько стоит?", firstMessageAt: at("2026-11-28T10:04:00") }),
    row({ utmCampaign: "nurtik", utmSource: "", utmContent: "", inApp: "", clickedAt: at("2026-11-28T11:00:00"), conversationId: "c2", match: "code", firstMessage: AD_CREATIVES.nurtik.ru, firstMessageAt: at("2026-11-28T11:02:00") }),
    row({ clickedAt: at("2026-11-28T12:00:00") }),
    row({ utmContent: "120252037946210026" }),
    row({ createdAt: at("2026-11-27T23:59:00") }),
    row({ utmCampaign: "lp-check6", clickedAt: at("2026-11-28T13:00:00"), conversationId: "c3" }),
  ];
  const r = buildLandingReport(rows, { days: ["2026-11-27", "2026-11-28"] }, TZ, { "120252037946190026": "Новый год" });

  it("итоги и дни — по дню захода в Алматы, без тестов", () => {
    expect(r.totals).toEqual({ visits: 5, clicks: 3, leads: 2, paid: 1 });
    expect(r.days).toEqual([
      { day: "2026-11-28", visits: 4, clicks: 3, leads: 2, paid: 1 },
      { day: "2026-11-27", visits: 1, clicks: 0, leads: 0, paid: 0 },
    ]);
  });

  it("креатив с фразой WhatsApp, объявление с подписью, площадка", () => {
    expect(r.creatives.find((c) => c.key === "novyigod")).toMatchObject({ leads: 1, phrase: AD_CREATIVES.novyigod.ru, known: true });
    expect(r.creatives.find((c) => c.key === "nurtik")).toMatchObject({ leads: 1, phrase: AD_CREATIVES.nurtik.ru });
    expect(r.creatives.find((c) => c.key === "?")).toMatchObject({ visits: 3, phrase: null });
    expect(r.ads[0]).toMatchObject({ key: "120252037946190026", label: "Новый год", campaign: "120252037883290026", visits: 3, clicks: 2, leads: 1, paid: 1 });
    expect(r.ads.find((a) => a.key === "120252037946210026")).toMatchObject({ label: "", visits: 1 });
    expect(r.platforms.map((p) => p.key)).toEqual(["ig", "direct"]);
  });

  it("список заявок — свежие сверху, со сделкой, фразой и тем, как связали", () => {
    expect(r.leads.map((l) => [l.name || "—", l.match, l.keptPhrase, l.dealNumber])).toEqual([
      ["—", "code", true, null],
      ["Айжан", "time", false, 1979],
    ]);
    expect(r.leads[1]).toMatchObject({ phone: "77079291801", paid: true, ad: "120252037946190026", campaign: "120252037883290026", platform: "ig", at: at("2026-11-28T10:04:00").toISOString() });
  });
});

describe("подписи объявлений Meta", () => {
  it("JSON из настроек: мусор — пусто; пустое название снимает подпись", () => {
    expect(parseAdLabels("не json")).toEqual({});
    expect(parseAdLabels("[1]")).toEqual({});
    const one = withAdLabel({}, "120252037946190026", "  Новый год ");
    expect(one).toEqual({ "120252037946190026": "Новый год" });
    expect(withAdLabel(one, "120252037946190026", " ")).toEqual({});
  });
});

describe("LandingService.report", () => {
  it("период магазина, подписи и строки источника", async () => {
    const calls: [Date, Date][] = [];
    const service = new LandingService(
      { record: async () => {}, byCode: async () => null, freeClicks: async () => [], claim: async () => false },
      { now: () => at("2026-11-29T09:00:00") },
      () => TZ,
      { rows: async (from, to) => (calls.push([from, to]), [row({ clickedAt: at("2026-11-28T10:00:00") })]) },
      async () => ({ x: "y" }),
    );
    const r = await service.report({ preset: "yesterday" });
    expect(calls[0].map((d) => d.toISOString())).toEqual(["2026-11-27T19:00:00.000Z", "2026-11-28T19:00:00.000Z"]);
    expect(r).toMatchObject({ period: { preset: "yesterday", first: "2026-11-28", last: "2026-11-28", bad: false }, labels: { x: "y" }, totals: { visits: 1, clicks: 1, leads: 0, paid: 0 } });
  });
});
