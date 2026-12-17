import { describe, expect, it, vi } from "vitest";
import { orderStatusCode, STAGE_NAME_MAX, uniqueName } from "../scripts/sauda-export/map";
import { SaudaApi } from "../scripts/sauda-setup/api";
import {
  BRIDGE_DEAL_KEYS,
  convertVariables,
  dealCustomMapping,
  desiredFields,
  desiredPipelines,
  desiredProducts,
  desiredTemplates,
  languageOf,
  webhookEventTypes,
  withLiveOptions,
  type BundleDict,
  type Tariff,
} from "../scripts/sauda-setup/desired";
import { planFields, planOrderStatuses, planPipelines, planProducts } from "../scripts/sauda-setup/reconcile";
import { replacements } from "../scripts/sauda-setup/replacements";
import { scenarios } from "../scripts/sauda-setup/scenarios";
import { desiredOrderStatuses } from "../scripts/sauda-setup/desired";

// Вымышленные данные: никаких реальных имён, телефонов и сумм клиентов.
const bundle: BundleDict = {
  pipelines: [
    { id: "p1", name: "Продажи" },
    { id: "p2", name: "Оплаченные" },
  ],
  stages: [
    { id: "s1", pipelineId: "p1", name: "Новая заявка", type: "open" },
    { id: "s2", pipelineId: "p1", name: "Заказ оформлен", type: "won" },
    { id: "s3", pipelineId: "p1", name: "Отказ", type: "lost" },
    { id: "s4", pipelineId: "p2", name: "Оплачено", type: "open" },
    { id: "s5", pipelineId: "p2", name: "Заказ оформлен", type: "won" },
    { id: "s6", pipelineId: "p2", name: "Возврат", type: "lost" },
  ],
  fields: [
    { entity: "deal", key: "agreed_plan", labelRu: "Тариф", type: "select", options: [{ value: "basic", labelRu: "basic" }] },
    { entity: "deal", key: "tags", labelRu: "Теги", type: "multiselect", options: [{ value: "a", labelRu: "a" }, { value: "b", labelRu: "b" }] },
    { entity: "contact", key: "locale", labelRu: "Язык", type: "select", options: [{ value: "ru", labelRu: "Русский" }] },
  ],
};
const tariffs: Tariff[] = [
  { id: "basic", nameRu: "Базовый", nameKk: "Базалық", price: 10000, hidden: false },
  { id: "premium", nameRu: "Премиум", nameKk: "Премиум", price: 20000, hidden: false },
  { id: "legacy", nameRu: "Старый", nameKk: "Ескі", price: 5000, hidden: true },
];
const delivery = [{ id: "pickup", nameRu: "Самовывоз", nameKk: "Өзі алып кету" }];
const details = [
  { id: "s2", color: "#aabbcc", hint: null, taskTitle: null, taskDays: null, milestone: "order_created" },
  { id: "s5", color: "blue", hint: "подсказка", taskTitle: "Позвонить", taskDays: 2, milestone: "order_created" },
];

describe("общие с выгрузкой названия и статусы", () => {
  it("uniqueName держит предел Sauda и добавляет « (2)» без выхода за него", () => {
    const taken = new Set<string>();
    const long = "Этап ".repeat(20);
    const a = uniqueName(taken, long, STAGE_NAME_MAX);
    const b = uniqueName(taken, long, STAGE_NAME_MAX);
    expect([...a].length).toBeLessThanOrEqual(60);
    expect([...b].length).toBeLessThanOrEqual(60);
    expect(b.endsWith(" (2)")).toBe(true);
    expect(uniqueName(taken, "отказ", 60)).toBe("отказ");
    expect(uniqueName(taken, "ОТКАЗ", 60)).toBe("ОТКАЗ (2)");
  });
  it("коды статусов заказов — как у моста", () => {
    expect(orderStatusCode("pending_payment")).toBe("awaiting_payment");
    expect(orderStatusCode("delivered")).toBe("delivered");
    expect(orderStatusCode("something_new")).toBe("something_new");
  });
});

describe("как должно быть", () => {
  it("поля пакета — как есть, у тарифа — названия и все тарифы; добавлены поля моста и трек", () => {
    const f = desiredFields(bundle, tariffs, delivery);
    const plan = f.find((x) => x.key === "agreed_plan")!;
    expect(plan.options).toEqual([
      { value: "basic", labelRu: "Базовый", labelKk: "Базалық" },
      { value: "premium", labelRu: "Премиум", labelKk: "Премиум" },
      { value: "legacy", labelRu: "Старый", labelKk: "Ескі" },
    ]);
    expect(f.find((x) => x.key === "tags")!.options!.map((o) => o.value)).toEqual(["a", "b"]);
    const keys = f.map((x) => `${x.entity}.${x.key}:${x.type}`);
    expect(keys).toContain("deal.price_per_book:money");
    expect(keys).toContain("deal.cabinet_url:url");
    expect(keys).toContain("order.recipient_name:text");
    expect(keys).toContain("order.delivery_method:select");
    expect(keys).toContain("order.track:text");
  });
  it("этапы: только hex-цвета, задача этапа со сроком в днях", () => {
    const [p1, p2] = desiredPipelines(bundle, details);
    expect(p1.stages.find((s) => s.ref === "s2")!.color).toBe("#aabbcc");
    const s5 = p2.stages.find((s) => s.ref === "s5")!;
    expect(s5.color).toBeNull();
    expect(s5).toMatchObject({ hint: "подсказка", taskTitle: "Позвонить", taskDueValue: 2, milestone: "order_created" });
  });
  it("товары — по артикулу, цена в тиынах, скрытый тариф неактивен", () => {
    const p = desiredProducts(tariffs);
    expect(p.map((x) => [x.sku, x.price, x.isActive])).toEqual([
      ["mybooks-basic", 1000000, true],
      ["mybooks-premium", 2000000, true],
      ["mybooks-legacy", 500000, false],
    ]);
  });
  it("вебхук: deal.* раскрывается по списку Sauda, отсутствующие события — в отчёт", () => {
    const r = webhookEventTypes(["deal.created", "deal.updated", "contact.updated", "payment.received"]);
    expect(r.types).toEqual(["contact.updated", "deal.created", "deal.updated", "payment.received"]);
    expect(r.missing).toContain("refund.succeeded");
  });
});

describe("шаблоны", () => {
  it("известные переменные остаются, остальные — видимой пометкой", () => {
    expect(convertVariables("{имя}, ваш {заказ}: {ссылка}")).toEqual({ text: "{имя}, ваш [заказ]: [ссылка]", replaced: ["заказ", "ссылка"] });
  });
  it("язык по казахским буквам", () => {
    expect(languageOf("Здравствуйте! Книга готова")).toBe("ru");
    expect(languageOf("Сәлеметсіз бе! Кітабыңыз дайын")).toBe("kk");
  });
  it("точные повторы пропускаются, одинаковые названия с разным текстом различаются, свои шаблоны — первыми", () => {
    const t = desiredTemplates([
      { title: "Цена", text: "Цена 1", shared: false },
      { title: "Цена", text: "Цена 1", shared: false },
      { title: "Цена", text: "Цена 2", shared: false },
      { title: "Привет", text: "{имя}, привет", shared: true },
    ]);
    expect(t.map((x) => x.name)).toEqual(["MyBooks: доступ в кабинет", "MyBooks: заказ отправлен", "Привет", "Цена", "Цена (2)"]);
    expect(t[1]!.versions.map((v) => v.language)).toEqual(["ru", "kk"]);
  });
});

describe("сравнение — повторный запуск ничего не дублирует", () => {
  const want = desiredPipelines(bundle, details);
  it("пустая организация — всё создать; после создания — всё «уже есть»", () => {
    expect(planPipelines(want, []).map((p) => p.action)).toEqual(["create", "create"]);
    const after = want.map((p, i) => ({ id: `P${i}`, name: p.name.toUpperCase(), stages: p.stages.map((s, j) => ({ id: `S${i}${j}`, name: s.name, kind: s.kind })) }));
    const again = planPipelines(want, after);
    expect(again.every((p) => p.action === "exists" && p.stages.every((s) => s.action === "exists"))).toBe(true);
  });
  it("недостающий этап — дописать; другой вид этапа и дубли названий — конфликт", () => {
    const now = [{ id: "P0", name: "Продажи", stages: [{ id: "x", name: "Новая заявка", kind: "won" }, { id: "y", name: "Отказ", kind: "lost" }] }];
    const [p] = planPipelines(want.slice(0, 1), now);
    expect(p!.stages.map((s) => s.action)).toEqual(["conflict", "create", "exists"]);
    const dup = planPipelines(want.slice(0, 1), [...now, { id: "P1", name: "продажи", stages: [] }]);
    expect(dup[0]!.action).toBe("conflict");
  });
  it("воронку без «успеха» или «отказа» Sauda не создаст — конфликт заранее", () => {
    const [p] = planPipelines([{ ref: "p", name: "Без итога", stages: [{ ref: "s", name: "Один", kind: "open", color: null, hint: null, taskTitle: null, taskDueValue: null, milestone: null }] }], []);
    expect(p!.action).toBe("conflict");
  });
  it("поля: создать / есть / дописать варианты / конфликт типа", () => {
    const want = desiredFields(bundle, tariffs, delivery);
    const now = [
      { id: "f1", version: 3, entity: "deal", key: "agreed_plan", type: "select", options: [{ value: "basic", labelRu: "Свой" }] },
      { id: "f2", version: 1, entity: "deal", key: "tags", type: "text" },
      { id: "f3", version: 1, entity: "contact", key: "locale", type: "select", options: [{ value: "ru", labelRu: "Русский" }] },
    ];
    const plan = planFields(want, now);
    const by = (k: string) => plan.find((p) => p.desired.key === k)!;
    expect(by("agreed_plan").action).toBe("add_options");
    expect(by("agreed_plan").addOptions!.map((o) => o.value)).toEqual(["premium", "legacy"]);
    expect(by("tags").action).toBe("conflict");
    expect(by("locale").action).toBe("exists");
    expect(by("cabinet_url").action).toBe("create");
  });
  it("статусы: по коду, вид должен совпасть", () => {
    const plan = planOrderStatuses(desiredOrderStatuses(), [
      { id: "1", code: "cancelled", name: "Отменён", kind: "cancelled" },
      { id: "2", code: "paid", name: "Оплачен", kind: "done" },
    ]);
    expect(plan.map((p) => `${p.desired.code}:${p.action}`)).toEqual([
      "awaiting_payment:create",
      "paid:conflict",
      "in_production:create",
      "shipped:create",
      "delivered:create",
      "cancelled:exists",
    ]);
  });
  it("товар-тариф с другой ценой — обновить только цену", () => {
    const plan = planProducts(desiredProducts(tariffs.slice(0, 1)), [{ id: "x", version: 2, sku: "mybooks-basic", name: "Базовый", price: 900000, isActive: true }]);
    expect(plan[0]).toMatchObject({ action: "update", patch: { price: 1000000 } });
  });
});

describe("сценарии-черновики", () => {
  const list = scenarios({ cabinetTagId: "TAG", pipelineIds: ["P1", "P2"], orderCreatedStages: [{ pipelineId: "P1", stageId: "S1" }, { pipelineId: "P2", stageId: "S2" }], trackTemplateId: "T1" });
  it("четыре сценария, у каждого ровно один триггер, рёбра — между узлами графа и по существующим выходам", () => {
    expect(list.map((s) => s.key)).toEqual(["paid_cabinet", "order_created", "order_track", "manual_cabinet"]);
    for (const s of list) {
      expect(s.graph.nodes.filter((n) => n.type.startsWith("trigger.")).length).toBe(1);
      const ids = new Set(s.graph.nodes.map((n) => n.id));
      expect(ids.size).toBe(s.graph.nodes.length);
      for (const e of s.graph.edges) {
        expect(ids.has(e.from) && ids.has(e.to)).toBe(true);
        const from = s.graph.nodes.find((n) => n.id === e.from)!;
        const ports = from.type !== "condition" ? ["out"] : from.params.mode === "boolean" ? ["yes", "no"] : [...(from.params.cases as { port: string }[]).map((c) => c.port), "else"];
        expect(ports).toContain(e.port);
      }
    }
  });
  it("кабинет — тегом для моста, без call_webhook (Sauda не пускает его в черновик)", () => {
    for (const s of list.filter((x) => x.key.endsWith("cabinet"))) {
      expect(s.graph.nodes.some((n) => n.type === "call_webhook")).toBe(false);
      expect(s.graph.nodes.find((n) => n.type === "add_tag")!.params).toEqual({ tagId: "TAG" });
      expect(s.graph.nodes.find((n) => n.type === "create_task")!.params).toMatchObject({ due: { amount: 2, unit: "days", mode: "work" } });
    }
  });
  it("первая оплата — веха deposit по сделке и условие на воронки MyBooks", () => {
    const s = list[0]!;
    expect(s.graph.nodes[0]!.params).toMatchObject({ milestone: "deposit", target: "deal" });
    expect(JSON.stringify(s.graph.nodes[1]!.params)).toContain('"pipelineIds":["P1","P2"]');
  });
});

describe("клиент API", () => {
  it("пробный режим: запись не уходит в сеть", async () => {
    const fetch = vi.fn();
    const api = new SaudaApi({ baseUrl: "https://sauda.example.test/api/v1", session: "s", orgId: "o", dryRun: true, fetch });
    await expect(api.post("/pipelines", {})).rejects.toThrow(/пробный режим/);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("сессия и организация — заголовками, версия — If-Match, ошибка — с кодом Sauda", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ error: { code: "field.key_taken" } }), { status: 409 }));
    const api = new SaudaApi({ baseUrl: "https://sauda.example.test/api/v1/", session: "abc", orgId: "org-1", origin: "https://app.example.test", fetch });
    await expect(api.patch("/custom-fields/1", { options: [] }, 7)).rejects.toMatchObject({ status: 409, code: "field.key_taken" });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://sauda.example.test/api/v1/custom-fields/1");
    expect(init.headers).toMatchObject({ cookie: "sauda_session=abc", "x-org": "org-1", "if-match": "7", origin: "https://app.example.test" });
  });
  it("список — по страницам до конца", async () => {
    const pages = [{ items: [1, 2], nextCursor: "c" }, { items: [3], nextCursor: null }];
    const fetch = vi.fn(async () => new Response(JSON.stringify(pages.shift())));
    const api = new SaudaApi({ baseUrl: "https://sauda.example.test/api/v1", session: "s", orgId: "o", fetch });
    expect(await api.list("/products")).toEqual([1, 2, 3]);
    expect((fetch.mock.calls[1] as unknown as [string])[0]).toContain("cursor=c");
  });
});

describe("замены правил MyBooks", () => {
  it("карточки досок остаются в MyBooks, остальное — блоками Sauda", () => {
    const r = replacements([
      { trigger: "order.paid", actions: [{ type: "create_card" }], active: true },
      { trigger: "call.missed", actions: [{ type: "create_task" }], active: true },
    ]);
    expect(r[0]!.sauda).toContain("остаётся в MyBooks");
    expect(r[1]!.sauda).toContain("trigger.call_missed");
  });
});

describe("mapping.dealCustom", () => {
  it("переносит свои поля сделки как есть, без служебных полей моста", () => {
    const fields = [
      { entity: "deal" as const, key: "event_date", labelRu: "Дата", type: "date" as const },
      { entity: "deal" as const, key: "agreed_plan", labelRu: "Тариф", type: "select" as const },
      { entity: "order" as const, key: "city", labelRu: "Город", type: "text" as const },
      { entity: "deal" as const, key: "seller", labelRu: "Кто продал", type: "member" as const, service: true },
    ];
    expect(dealCustomMapping({ fields }, BRIDGE_DEAL_KEYS)).toEqual({ event_date: "event_date" });
  });
  it("поле разовой ссылки входа создаётся рядом с кабинетом", () => {
    const keys = desiredFields({ fields: [], pipelines: [], stages: [] } as never, [], []).map((f) => `${f.entity}.${f.key}`);
    expect(keys).toContain("deal.cabinet_url");
    expect(keys).toContain("deal.cabinet_access_link");
  });
});

describe("варианты списков из нынешних crm_fields", () => {
  it("дописывает вариант, появившийся в MyBooks после выгрузки, не трогая прежние", () => {
    const fields = [{ entity: "deal" as const, key: "format", labelRu: "Формат", type: "select" as const, options: [{ value: "А", labelRu: "А" }] }];
    const out = withLiveOptions(fields, [{ entity: "deal", key: "format", options: ["А", "Б", " "] }]);
    expect(out[0].options?.map((o) => o.value)).toEqual(["А", "Б"]);
    expect(withLiveOptions(fields, [{ entity: "deal", key: "format", options: ["А"] }])[0]).toBe(fields[0]);
  });
});
