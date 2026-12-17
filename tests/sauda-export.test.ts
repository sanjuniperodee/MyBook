// Выгрузка MyBooks → пакет импорта Sauda (scripts/sauda-export): сопоставления на вымышленных строках и проверка строк по
// JSON Schema формата. Без базы и сети.
import { describe, expect, it } from "vitest";
import {
  ContactBook,
  allocateRefunds,
  cleanEmail,
  clip,
  contactName,
  dayKey,
  dealHistory,
  mergeConversations,
  fieldKey,
  fieldTypeOf,
  fieldValue,
  kvLines,
  mediaSource,
  messageText,
  orderHistory,
  payFormOf,
  ref,
  tiyn,
  toE164,
  type BundleRecord,
} from "../scripts/sauda-export/map";
import { presignKey, presignRaw } from "../scripts/sauda-export/presign";
import { Report } from "../scripts/sauda-export/report";
import { BundleWriter, refsOf } from "../scripts/sauda-export/writer";
import { rowErrors } from "../scripts/sauda-export/validate";
import { describeAutomations } from "../scripts/sauda-export/automations";

const at = (s: string) => new Date(s);
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("телефоны, деньги, почта", () => {
  it("телефон в E.164 по правилам MyBooks", () => {
    expect(toE164("8 (701) 000-00-01")).toBe("+77010000001");
    expect(toE164("77010000001")).toBe("+77010000001");
    expect(toE164("7010000001")).toBe("+77010000001");
    expect(toE164("+998 90 000 00 01")).toBe("+998900000001");
    expect(toE164("ivan_login")).toBeNull();
    expect(toE164("12")).toBeNull();
    expect(toE164(null)).toBeNull();
  });

  it("тенге → тиыны целыми", () => {
    expect(tiyn(29000)).toBe(2_900_000);
    expect(tiyn("150")).toBe(15_000);
    expect(tiyn(null)).toBe(0);
  });

  it("почта: заглушка телефона и мусор не переносятся", () => {
    expect(cleanEmail("77010000001@phone.invalid")).toBeNull();
    expect(cleanEmail("Test.User@Example.KZ")).toBe("test.user@example.kz");
    expect(cleanEmail("не почта")).toBeNull();
  });

  it("строки режутся по длине, управляющие символы убираются", () => {
    expect(clip("  ")).toBeNull();
    expect(clip("a\u0001b")).toBe("ab");
    expect(clip("x".repeat(400))!.length).toBe(300);
    expect(contactName("", "+77010000001")).toBe("+77010000001");
    expect(contactName(null, null)).toBe("Без имени");
  });

  it("формы оплаты MyBooks → формы Sauda", () => {
    expect(payFormOf("Наличные", "manual")).toBe("cash");
    expect(payFormOf("Перевод", "manual")).toBe("bank_transfer");
    expect(payFormOf("Kaspi Gold", "manual")).toBe("card");
    expect(payFormOf("Kaspi Рассрочка", "kaspi")).toBe("other");
    expect(payFormOf("Kaspi Red", "manual")).toBe("other");
    expect(payFormOf(null, "kaspi")).toBe("card");
    expect(payFormOf(null, "cloudpayments")).toBe("card");
    expect(payFormOf(null, "manual")).toBe("other");
  });

  it("день — по поясу организации", () => {
    expect(dayKey(at("2026-12-16T19:30:00Z"), "+05:00")).toBe("2026-12-17");
    expect(dayKey(at("2026-12-16T18:59:59Z"), "+05:00")).toBe("2026-12-16");
    expect(() => dayKey(at("2026-12-16T00:00:00Z"), "5")).toThrow();
  });
});

describe("возвраты к платежам", () => {
  const pays = [
    { id: "p1", amount: 10000, paidAt: at("2026-11-01T10:00:00Z") },
    { id: "p2", amount: 5000, paidAt: at("2026-11-05T10:00:00Z") },
  ];

  it("берётся последний платёж не позже возврата", () => {
    const r = allocateRefunds(pays, [{ id: "r1", amount: 3000, at: at("2026-11-06T00:00:00Z") }]);
    expect(r.parts).toEqual([{ id: "r1", refundId: "r1", paymentId: "p2", amount: 3000 }]);
    expect(r.unallocated).toEqual([]);
  });

  it("большой возврат делится на части, остаток — в отчёт", () => {
    const r = allocateRefunds(pays, [{ id: "r1", amount: 17000, at: at("2026-11-06T00:00:00Z") }]);
    expect(r.parts).toEqual([
      { id: "r1", refundId: "r1", paymentId: "p2", amount: 5000 },
      { id: "r1#2", refundId: "r1", paymentId: "p1", amount: 10000 },
    ]);
    expect(r.unallocated).toEqual([{ refundId: "r1", amount: 2000 }]);
  });

  it("два возврата не превышают остаток платежа", () => {
    const r = allocateRefunds(pays.slice(0, 1), [
      { id: "a", amount: 6000, at: at("2026-11-02T00:00:00Z") },
      { id: "b", amount: 6000, at: at("2026-11-03T00:00:00Z") },
    ]);
    expect(r.parts.map((p) => p.amount)).toEqual([6000, 4000]);
    expect(r.unallocated).toEqual([{ refundId: "b", amount: 2000 }]);
  });

  it("отчёт вычитает возврат в день исходной оплаты, как Sauda", () => {
    const rep = new Report("+05:00");
    rep.payment(at("2026-11-01T10:00:00Z"), 10000, "Kaspi Gold", "card");
    rep.payment(at("2026-11-02T10:00:00Z"), 2000, null, "other");
    rep.refund(at("2026-11-01T10:00:00Z"), 3000);
    rep.revenue("2026-11-01", 10000);
    const j = rep.toJSON(new Map(), [], []);
    expect(j.money.map((d) => [d.day, d.saudaExpected, d.mybooksRevenue])).toEqual([
      ["2026-11-01", 7000, 10000],
      ["2026-11-02", 2000, 0],
    ]);
    expect(j.money[0].byForm).toEqual({ "Kaspi Gold": 10000 });
    expect(j.money[1].byForm).toEqual({ "без формы": 2000 });
  });
});

describe("истории этапов и статусов", () => {
  const created = at("2026-10-01T00:00:00Z");

  it("без переходов — нет истории (формат возьмёт текущий этап)", () => {
    expect(dealHistory(created, [], "s1", created)).toBeUndefined();
  });

  it("начальный этап на момент создания, повторы схлопываются, текущий — в конце", () => {
    const h = dealHistory(
      created,
      [
        { fromStageId: "s1", toStageId: "s2", at: at("2026-10-02T00:00:00Z") },
        { fromStageId: "s2", toStageId: "s2", at: at("2026-10-03T00:00:00Z") },
        { fromStageId: "s2", toStageId: "s3", at: at("2026-10-04T00:00:00Z") },
      ],
      "s4",
      at("2026-10-05T00:00:00Z"),
    );
    expect(h?.map((x) => [x.stage.id, x.at])).toEqual([
      ["s1", "2026-10-01T00:00:00.000Z"],
      ["s2", "2026-10-02T00:00:00.000Z"],
      ["s3", "2026-10-04T00:00:00.000Z"],
      ["s4", "2026-10-05T00:00:00.000Z"],
    ]);
  });

  it("время не идёт назад и строго растёт (Sauda отклоняет равное)", () => {
    const h = dealHistory(created, [{ fromStageId: null, toStageId: "s2", at: at("2026-10-03T00:00:00Z") }], "s3", at("2026-10-02T00:00:00Z"))!;
    expect(h.map((x) => x.at)).toEqual(["2026-10-03T00:00:00.000Z", "2026-10-03T00:00:00.001Z"]);
  });

  it("статусы заказа: комментарии без статуса пропускаются, текущий — в конце", () => {
    const h = orderHistory(
      created,
      [
        { status: "pending_payment", at: at("2026-10-01T00:00:00Z") },
        { status: null, at: at("2026-10-01T01:00:00Z") },
        { status: "paid", at: at("2026-10-02T00:00:00Z") },
      ],
      "in_production",
      at("2026-10-03T00:00:00Z"),
    );
    expect(h?.map((x) => x.status)).toEqual(["pending_payment", "paid", "in_production"]);
    expect(orderHistory(created, [{ status: null, at: created }], "paid", created)).toBeUndefined();
  });
});

describe("сообщения и вложения", () => {
  const base = { type: "text", text: "", transcript: null, deletedAt: null };

  it("текст, расшифровка голосового, метка вместо файла", () => {
    expect(messageText({ ...base, text: "Здравствуйте" }, false)).toBe("Здравствуйте");
    expect(messageText({ ...base, type: "audio", transcript: "добрый день" }, true)).toBe("[голосовое] добрый день");
    expect(messageText({ ...base, type: "image" }, false)).toBe("[фото] (файл не перенесён)");
    expect(messageText({ ...base, type: "image" }, true)).toBeUndefined();
    expect(messageText({ ...base, type: "vcard" }, false)).toBe("[контакт]");
    expect(messageText({ ...base, text: "секрет", deletedAt: new Date() }, false)).toBe("[сообщение удалено]");
  });

  it("источник файла: бакет, шлюз, чужое", () => {
    expect(mediaSource(`store:bot-media/${U(1)}.jpg`)).toEqual({ kind: "store", key: `bot-media/${U(1)}.jpg` });
    expect(mediaSource("store:../etc/passwd")).toEqual({ kind: "none" });
    expect(mediaSource("/api/admin/whatsapp/media?path=statics%2Fmedia%2F1-abc.oga&phone=1")).toEqual({ kind: "gowa", path: "statics/media/1-abc.oga" });
    expect(mediaSource("gone:x")).toEqual({ kind: "none" });
    expect(mediaSource("http://example.com/a.jpg")).toEqual({ kind: "none" });
  });
});

describe("свои поля", () => {
  it("типы и ключи", () => {
    expect(fieldTypeOf("checkbox")).toBe("bool");
    expect(fieldTypeOf("select")).toBe("select");
    expect(fieldTypeOf("что-то")).toBe("text");
    expect(fieldKey("event_date")).toBe("event_date");
    expect(fieldKey("pay-form")).toBe("pay_form");
    expect(fieldKey("1abc")).toBeNull();
  });

  it("значения под тип, пустое отбрасывается", () => {
    expect(fieldValue("number", "3,5")).toBe(3.5);
    expect(fieldValue("number", "abc")).toBeUndefined();
    expect(fieldValue("date", "2026-12-31")).toBe("2026-12-31");
    expect(fieldValue("date", "31.12.2026")).toBeUndefined();
    expect(fieldValue("bool", "true")).toBe(true);
    expect(fieldValue("multiselect", ["a", "a", "", "b"])).toEqual(["a", "b"]);
    expect(fieldValue("text", "")).toBeUndefined();
    expect(kvLines({ utm_source: "ig", empty: "", ref: "x" })).toBe("ref: x\nutm_source: ig");
    expect(kvLines(null)).toBeUndefined();
  });
});

describe("книга контактов", () => {
  it("номер сделки без аккаунта находит клиента, новый номер — новый контакт с id записи", () => {
    const b = new ContactBook();
    b.addClient({ id: "client-1", name: "Клиент", phone: "+77010000001", email: null, ownerId: null, createdAt: at("2026-10-01T00:00:00Z"), custom: {} });
    expect(b.resolve("deal", "deal-1", { name: null, phone: "8 701 000 00 01", ownerId: null, createdAt: at("2026-10-02T00:00:00Z") })).toBe("client-1");
    expect(b.resolve("deal", "deal-2", { name: "Новый", phone: "87010000002", ownerId: "m1", createdAt: at("2026-10-02T00:00:00Z") })).toBe("deal-2");
    expect(b.resolve("conversation", "conv-1", { name: null, phone: "77010000002", ownerId: null, createdAt: at("2026-10-03T00:00:00Z") })).toBe("deal-2");
    expect(b.resolve("deal", "deal-3", { name: null, phone: null, ownerId: null, createdAt: at("2026-10-03T00:00:00Z") })).toBe("deal-3");
    expect(b.contacts.get("deal-2")).toMatchObject({ phone: "+77010000002", ownerId: "m1", origin: "deal" });
    expect(b.contacts.size).toBe(3);
  });
});

describe("части пакета", () => {
  const member: BundleRecord = { kind: "member", externalRef: ref("m1"), email: "staff@example.kz" };
  const contact = (n: number): BundleRecord => ({ kind: "contact", externalRef: ref(`c${n}`), createdAt: "2026-10-01T00:00:00Z", name: `Контакт ${n}`, owner: ref("m1") });

  it("ссылка на незаписанную строку — ошибка выгрузки", () => {
    const w = new BundleWriter(null);
    expect(() => w.write(contact(1))).toThrow(/незаписанный member/);
    w.write(member);
    w.write(contact(1));
    expect(() => w.write(contact(1))).toThrow(/Повтор/);
  });

  it("режет по числу строк и по размеру", () => {
    const w = new BundleWriter(null, { lines: 3, bytes: 10_000_000 });
    w.write(member);
    for (let i = 1; i <= 5; i++) w.write(contact(i));
    w.flush();
    expect(w.parts.map((p) => p.lines)).toEqual([3, 3]);
    const small = new BundleWriter(null, { lines: 100, bytes: 300 });
    small.write(member);
    for (let i = 1; i <= 3; i++) small.write(contact(i));
    small.flush();
    expect(small.parts.length).toBeGreaterThan(1);
    expect(small.parts.every((p) => p.bytes <= 300)).toBe(true);
  });

  it("ссылки строки: этап, история, свои поля, цель заметки", () => {
    const deal: BundleRecord = {
      kind: "deal",
      externalRef: ref("d1"),
      stage: ref("s2"),
      contact: ref("c1"),
      history: [{ stage: ref("s1"), at: "2026-10-01T00:00:00Z" }],
      custom: [{ field: ref("deal.seller"), value: ref("m1") }],
    };
    expect(refsOf(deal).map(([k, r]) => `${k}:${r.id}`).sort()).toEqual(["contact:c1", "field:deal.seller", "member:m1", "stage:s1", "stage:s2"]);
    expect(refsOf({ kind: "note", externalRef: ref("n1"), target: "deal", record: ref("d1") }).map(([k]) => k)).toEqual(["deal"]);
  });
});

describe("подписанная ссылка S3", () => {
  it("совпадает с примером AWS (SigV4, подпись в query)", () => {
    const url = presignRaw({
      host: "examplebucket.s3.amazonaws.com",
      path: "/test.txt",
      region: "us-east-1",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      now: at("2013-05-24T00:00:00Z"),
      expiresSec: 86400,
    });
    expect(url).toContain("X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
  });

  it("path-style с префиксом проекта, срок не больше 7 суток, только HTTPS", () => {
    const cfg = { endpoint: "https://s3.example.kz", region: "us-east-1", bucket: "b", accessKeyId: "k", secretAccessKey: "s", prefix: "proj/" };
    const url = new URL(presignKey(cfg, "receipts/a/b.pdf", at("2026-12-17T00:00:00Z"), 30 * 24 * 3600));
    expect(url.pathname).toBe("/b/proj/receipts/a/b.pdf");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("604800");
    expect(() => presignKey({ ...cfg, endpoint: "http://s3.example.kz" }, "x", new Date(), 60)).toThrow(/HTTPS/);
  });
});

describe("строки пакета по JSON Schema формата", () => {
  const t = "2026-10-01T08:00:00.000Z";
  const rows: BundleRecord[] = [
    { kind: "member", externalRef: ref(U(1)), email: "staff@example.kz" },
    { kind: "field", externalRef: ref("deal.agreed_gifts"), createdAt: t, entity: "deal", key: "agreed_gifts", labelRu: "Бесплатно", type: "multiselect", options: [{ value: "giftwrap", labelRu: "Упаковка" }] },
    { kind: "pipeline", externalRef: ref(U(2)), createdAt: t, name: "Продажи" },
    { kind: "stage", externalRef: ref(U(3)), createdAt: t, name: "Новая", pipeline: ref(U(2)), type: "open" },
    { kind: "contact", externalRef: ref(U(4)), createdAt: t, name: "Клиент", phone: toE164("87010000001")!, owner: ref(U(1)), custom: [{ field: ref("contact.tags"), value: ["vip"] }] },
    {
      kind: "deal",
      externalRef: ref(U(5)),
      createdAt: t,
      contact: ref(U(4)),
      title: "Книга",
      amount: tiyn(29000),
      number: 12,
      stage: ref(U(3)),
      history: dealHistory(new Date(t), [{ fromStageId: null, toStageId: U(3), at: new Date(t) }], U(3), new Date(t)),
      custom: [{ field: ref("deal.agreed_gifts"), value: ["giftwrap"] }],
    },
    { kind: "note", externalRef: ref(U(6)), createdAt: t, target: "deal", record: ref(U(5)), text: "[система] этап" },
    { kind: "task", externalRef: ref(U(7)), createdAt: t, title: "Перезвонить", assignee: ref(U(1)), deal: ref(U(5)), dueAt: t },
    { kind: "conversation", externalRef: ref(U(8)), createdAt: t, contact: ref(U(4)), phone: "+77010000001", channelPhone: "+77010000009" },
    { kind: "message", externalRef: ref(U(9)), createdAt: t, conversation: ref(U(8)), direction: "in", text: messageText({ type: "image", text: "", transcript: null, deletedAt: null }, false) },
    { kind: "message", externalRef: ref(U(10)), createdAt: t, conversation: ref(U(8)), direction: "out", attachments: [{ url: "https://s3.example.kz/b/x.jpg?X-Amz-Signature=1" }] },
    { kind: "call", externalRef: ref(U(11)), createdAt: t, conversation: ref(U(8)), direction: "in", durationSec: 0 },
    { kind: "order", externalRef: ref(U(12)), createdAt: t, contact: ref(U(4)), deal: ref(U(5)), number: 7, total: tiyn(29000), status: "paid", history: orderHistory(new Date(t), [{ status: "pending_payment", at: new Date(t) }], "paid", new Date(t)) },
    { kind: "payment", externalRef: ref(U(13)), createdAt: t, amount: tiyn(10000), target: "deal", record: ref(U(5)), paidAt: t, payForm: payFormOf("Kaspi Gold", "manual") },
    { kind: "refund", externalRef: ref(`${U(14)}#2`), createdAt: t, amount: tiyn(1000), payment: ref(U(13)), reason: "Возврат" },
  ];

  it("сопоставленные строки проходят схему", () => {
    for (const r of rows) expect([r.kind, rowErrors(r)]).toEqual([r.kind, []]);
  });

  it("схема отвергает то, что выгрузка обязана исправлять сама", () => {
    const deal = rows.find((r) => r.kind === "deal")!;
    expect(rowErrors({ ...deal, amount: 290.5 })).not.toEqual([]);
    expect(rowErrors({ ...deal, createdAt: "2026-10-01" })).not.toEqual([]);
    expect(rowErrors({ ...deal, extra: 1 })).not.toEqual([]);
    expect(rowErrors({ ...rows.find((r) => r.kind === "contact")!, phone: "87010000001" })).not.toEqual([]);
    expect(rowErrors({ ...rows.find((r) => r.kind === "payment")!, payForm: "Kaspi Gold" })).not.toEqual([]);
    expect(rowErrors({ ...rows.find((r) => r.kind === "payment")!, amount: 0 })).not.toEqual([]);
  });
});

describe("список автоматизаций", () => {
  it("событие, условия и действия названиями", () => {
    const md = describeAutomations(
      [
        {
          id: "a1",
          name: "Напомнить о макете",
          trigger: "deal.stage_changed",
          conditions: { stageId: "s1", hours: "work" },
          actions: [{ type: "create_task", title: "Позвонить", dueMinutes: 60, userId: "u1" }, { type: "send_message", text: "Здравствуйте, {имя}!" }],
          active: false,
          runs: 3,
          lastRunAt: at("2026-11-01T00:00:00Z"),
        },
      ],
      { stages: new Map([["s1", "Макет"]]), users: new Map([["u1", "Менеджер"]]), boards: new Map(), columns: new Map() },
    );
    expect(md).toContain("## Напомнить о макете (выключено)");
    expect(md).toContain("Сделка перешла на этап");
    expect(md).toContain("этап — «Макет»; только в рабочее время");
    expect(md).toContain("Поставить задачу: «Позвонить», сотрудник — Менеджер, срок через 60 мин");
    expect(md).toContain("> Здравствуйте, {имя}!");
  });
});

describe("dealHistory: одна воронка", () => {
  const at = (m: number) => new Date(Date.UTC(2026, 0, 1, 0, m));
  const pipe = (id: string) => (id.startsWith("sale") ? "sales" : "paid");
  it("отбрасывает переходы до переноса в воронку текущего этапа", () => {
    const h = dealHistory(at(0), [
      { fromStageId: "sale-1", toStageId: "sale-2", at: at(1) },
      { fromStageId: "sale-2", toStageId: "paid-1", at: at(2) },
      { fromStageId: "paid-1", toStageId: "paid-2", at: at(3) },
    ], "paid-2", at(3), pipe);
    expect(h?.map((x) => x.stage.id)).toEqual(["paid-1", "paid-2"]);
  });
  it("время шагов строго растёт", () => {
    const h = dealHistory(at(0), [
      { fromStageId: "sale-1", toStageId: "sale-2", at: at(1) },
      { fromStageId: "sale-2", toStageId: "sale-3", at: at(1) },
    ], "sale-3", at(1), pipe)!;
    expect(Date.parse(h[2].at)).toBeGreaterThan(Date.parse(h[1].at));
  });
});

describe("mergeConversations: один диалог на номер", () => {
  it("сливает диалоги одного номера в самый ранний, разные номера не трогает", () => {
    const d = (m: number) => new Date(Date.UTC(2026, 0, 1, 0, m));
    const groups = mergeConversations([
      { id: "b", phone: "+77010000001", createdAt: d(5) },
      { id: "a", phone: "+7 701 000 00 01", createdAt: d(1) },
      { id: "c", phone: "+77010000002", createdAt: d(2) },
    ]);
    expect([...groups.keys()]).toEqual(["a", "c"]);
    expect(groups.get("a")!.map((x) => x.id)).toEqual(["a", "b"]);
  });
});
