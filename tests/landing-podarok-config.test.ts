import { describe, expect, it } from "vitest";
import { LandingService, landingUploadName, type LandingMediaStore } from "@/modules/marketing/application";
import { AD_CREATIVES } from "@/lib/content/ad-skidka";
import { LANDING_META_PIXEL_ID } from "@/shared/domain/landing";
import { badLandingMedia, dealLabel, isLandingMediaName, landingConfigFrom, landingMediaUrl, parseLandingConfig, PODAROK_DEFAULTS, podarokCopy, podarokMediaFiles, podarokWhatsappText } from "@/lib/content/podarok";

describe("настройки лендинга «Книга о тех, кого любишь»", () => {
  it("пусто или битое — значения по умолчанию (как было в коде сайта)", () => {
    expect(parseLandingConfig("")).toBe(PODAROK_DEFAULTS);
    expect(parseLandingConfig("{не json")).toBe(PODAROK_DEFAULTS);
    expect(PODAROK_DEFAULTS.pixelId).toBe(LANDING_META_PIXEL_ID);
    expect(PODAROK_DEFAULTS.creatives.map((c) => c.key)).toEqual(Object.keys(AD_CREATIVES));
    expect(PODAROK_DEFAULTS.copy.ru.titleAccent).toBe("любишь");
    expect(podarokMediaFiles(PODAROK_DEFAULTS.media)).toHaveLength(27);
    expect(badLandingMedia(PODAROK_DEFAULTS.media)).toEqual([]);
  });

  it("сохранённое — поверх по умолчанию: чужие ключи и не тот вид отбрасываются, списки заменяются целиком", () => {
    const c = landingConfigFrom({
      copy: { ru: { titleAccent: "любите", nav: [{ href: "#video", label: "Видео" }], badge: 5, лишнее: "x" } },
      discount: "10%",
      creatives: [{ key: " Zima ", ru: "Хочу зимнюю книгу" }, { key: "плохо!", ru: "x" }, { key: "  Мама   Дома ", ru: "Хочу книгу для мамы" }, { key: "pusto", ru: " " }],
      pixelId: "abc",
      media: { reactions: [{ src: "r-1.mp4", poster: "r-1.jpg" }], covers: [{ src: "c.jpg" }] },
      hack: "<script>",
    });
    expect(c.copy.ru.titleAccent).toBe("любите");
    expect(c.copy.ru.badge).toBe(PODAROK_DEFAULTS.copy.ru.badge);
    expect(c.copy.ru.nav).toEqual([{ href: "#video", label: "Видео" }]);
    expect(c.copy.ru.lead).toBe(PODAROK_DEFAULTS.copy.ru.lead);
    expect(c.copy.kk).toBeNull();
    expect(c.discount).toBe("10%");
    expect(c.creatives).toEqual([
      { key: "zima", ru: "Хочу зимнюю книгу", kk: "" },
      { key: "мама дома", ru: "Хочу книгу для мамы", kk: "" },
    ]);
    expect(c.pixelId).toBe("");
    expect(c.media.reactions).toEqual([{ src: "r-1.mp4", poster: "r-1.jpg", name: "", city: "" }]);
    // На первом экране нужны четыре обложки — меньше нельзя.
    expect(c.media.covers).toEqual(PODAROK_DEFAULTS.media.covers);
    expect("hack" in c).toBe(false);
  });

  it("казахский — свой, если задан; фраза WhatsApp — креатива на языке страницы или по умолчанию", () => {
    const c = landingConfigFrom({ copy: { kk: { titleAccent: "жақсы көретініңіз" } }, creatives: [{ key: "zima", ru: "Хочу", kk: "Қалаймын" }], defaultText: { ru: "Здравствуйте", kk: "Сәлеметсіз бе" } });
    expect(podarokCopy(c, "kk").titleAccent).toBe("жақсы көретініңіз");
    expect(podarokCopy(c, "kk").lead).toBe(PODAROK_DEFAULTS.copy.ru.lead);
    expect(podarokCopy(PODAROK_DEFAULTS, "kk")).toBe(PODAROK_DEFAULTS.copy.ru);
    expect(podarokWhatsappText(c, "ZIMA", "ru")).toBe("Хочу");
    expect(podarokWhatsappText(c, "zima", "kk")).toBe("Қалаймын");
    expect(podarokWhatsappText(c, "нет", "kk")).toBe("Сәлеметсіз бе");
    expect(podarokWhatsappText(PODAROK_DEFAULTS, "", "kk")).toBe(PODAROK_DEFAULTS.defaultText.ru);
    expect(podarokWhatsappText(PODAROK_DEFAULTS, "novyigod", "ru")).toBe(AD_CREATIVES.novyigod.ru);
    // Имя объявления Meta из utm_content — без учёта регистра и лишних пробелов.
    expect(podarokWhatsappText(PODAROK_DEFAULTS, " Мама  Дома ", "kk")).toBe("Здравствуйте, хочу книгу для мамы");
    expect(podarokWhatsappText(PODAROK_DEFAULTS, "ЕРНАР", "ru")).toBe("Здравствуйте, хочу заказать книгу");
    expect(podarokWhatsappText(PODAROK_DEFAULTS, "Смм сидя", "ru")).toBe("Здравствуйте, как заказать книгу?");
    expect(podarokWhatsappText(PODAROK_DEFAULTS, "Неизвестное", "ru")).toBe("Здравствуйте! Хочу заказать книгу");
  });

  it("реклама /kk?c=1…6 (ТЗ 22.12): ровно фраза из таблицы, на казахской странице — та же; c=7 и без c — по умолчанию", () => {
    const table: Record<string, string> = {
      "1": "Здравствуйте! Хочу книгу в подарок",
      "2": "Добрый день! Хочу узнать про книгу",
      "3": "Здравствуйте! Расскажите про книгу подробнее",
      "4": "Привет! Хочу подарок-книгу для близкого человека",
      "5": "Добрый вечер! Меня интересует книга в подарок",
      "6": "Здравствуйте! Хочу подарить такую книгу",
    };
    for (const [c, text] of Object.entries(table)) {
      expect(podarokWhatsappText(PODAROK_DEFAULTS, c, "kk")).toBe(text);
      expect(podarokWhatsappText(PODAROK_DEFAULTS, c, "ru")).toBe(text);
    }
    expect(podarokWhatsappText(PODAROK_DEFAULTS, "7", "kk")).toBe("Здравствуйте! Хочу заказать книгу");
    expect(podarokWhatsappText(PODAROK_DEFAULTS, "", "kk")).toBe("Здравствуйте! Хочу заказать книгу");
  });

  it("на настоящей турецкой главной нет подставленного русского текста акции", () => {
    const landing = podarokCopy(PODAROK_DEFAULTS, "tr");
    expect(landing.nav[0].href).toBe("#video");
    expect(landing.titleStart).toBe("Sevdiklerinizin");
    expect(landing.legal.privacy).toBe("Gizlilik politikası");
    expect(podarokWhatsappText(PODAROK_DEFAULTS, "novyigod", "tr")).toContain("Merhaba");
    expect(dealLabel(landing, "short", "%10")).toBe("%10 indirim");
  });
  it("кнопка со скидкой — по шаблону из текстов", () => {
    const ru = PODAROK_DEFAULTS.copy.ru;
    expect(dealLabel(ru, "long")).toBe(ru.ctaLong);
    expect(dealLabel(ru, "long", "10%")).toBe("Получить скидку 10% в WhatsApp");
    expect(dealLabel(ru, "short", "10%")).toBe("Скидка 10%");
  });

  it("файлы: имя в хранилище → адрес API с вечным кэшем; полный адрес — как есть", () => {
    expect(landingMediaUrl("https://api.mybooks.kz/", "hero.mp4")).toBe("https://api.mybooks.kz/api/v1/site/landing-media/hero.mp4");
    expect(landingMediaUrl("https://api.mybooks.kz", "/lp/podarok/hero.mp4")).toBe("/lp/podarok/hero.mp4");
    expect(isLandingMediaName("../etc/passwd")).toBe(false);
    expect(isLandingMediaName("Hero.mp4")).toBe(false);
    expect(badLandingMedia({ ...PODAROK_DEFAULTS.media, qr: "../x.jpg" })).toEqual(["../x.jpg"]);
  });
});

describe("файлы лендинга в хранилище", () => {
  const store = () => {
    const files = new Map<string, Buffer>();
    const s: LandingMediaStore = {
      exists: async (n) => files.has(n),
      put: async (n, d) => void files.set(n, d),
      open: async () => null,
      key: (n) => `landing/${n}`,
    };
    return { files, service: new LandingService({ record: async () => {}, byCode: async () => null, freeClicks: async () => [], claim: async () => false }, { now: () => new Date() }, () => "Asia/Almaty", undefined, undefined, undefined, s) };
  };

  it("загрузка: тип и размер проверяются, имя — из имени файла и отпечатка", async () => {
    const { files, service } = store();
    const hash = () => "abcdef0123456789";
    expect(await service.uploadMedia({ name: "Реакция мамы 2.MP4", mime: "video/mp4", data: Buffer.from("x") }, hash)).toEqual({ name: "2-abcdef0123.mp4" });
    expect(await service.uploadMedia({ name: "Mom Reaction.jpg", mime: "image/jpeg", data: Buffer.from("x") }, hash)).toEqual({ name: "mom-reaction-abcdef0123.jpg" });
    expect(await service.uploadMedia({ name: "a.gif", mime: "image/gif", data: Buffer.from("x") }, hash)).toEqual({ error: "type" });
    expect(await service.uploadMedia({ name: "a.jpg", mime: "image/jpeg", data: Buffer.alloc(4 * 1024 * 1024) }, hash)).toEqual({ error: "size" });
    expect([...files.keys()]).toEqual(["2-abcdef0123.mp4", "mom-reaction-abcdef0123.jpg"]);
    expect(landingUploadName("", "jpg", "1234567890ab")).toBe("file-1234567890.jpg");
    expect(service.mediaFile("../secret.jpg")).toBeNull();
    expect(service.mediaFile("hero.mp4")?.key).toBe("landing/hero.mp4");
  });

  it("перенос файлов по умолчанию: кладёт недостающие, повтор ничего не делает, сбой — в отчёт", async () => {
    const { files, service } = store();
    files.set("hero-v2.mp4", Buffer.from("old"));
    const first = await service.seedMedia(async (n) => (n === "live-v2.mp4" ? null : Buffer.from(n)));
    expect(first.copied).toHaveLength(25);
    expect(first.failed).toEqual(["live-v2.mp4"]);
    expect(files.get("hero-v2.mp4")?.toString()).toBe("old");
    const again = await service.seedMedia(async (n) => Buffer.from(n));
    expect(again).toEqual({ copied: ["live-v2.mp4"], failed: [] });
  });
});
