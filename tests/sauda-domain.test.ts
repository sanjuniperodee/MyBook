import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAPPING,
  fromTiyn,
  MemberMap,
  myBooksPayForm,
  myBooksStage,
  parseMapping,
  saudaOrderStatusCode,
  saudaPayForm,
  saudaStage,
  toTiyn,
} from "@/modules/integrations/sauda/domain/mapping";
import { EXTERNAL_PAY_PREFIX, externalPayId, isExternalPayRef, kaspiStatusOf, saudaAttemptMethod, saudaInvoiceOf } from "@/modules/integrations/sauda/domain/orderpay";
import { almatyDay, compareTotals, describe as describeDiscrepancies, fingerprint, paymentKey } from "@/modules/integrations/sauda/domain/reconcile";
import { SAUDA_SIGNATURE_WINDOW_SEC, signSauda, verifySauda } from "@/modules/integrations/sauda/domain/signature";
import { dataNumber, dataString, isEcho, isStaleVersion, parseWebhook, saudaWins } from "@/modules/integrations/sauda/domain/webhook";
import { EXTERNAL_PAY_PREFIX as ORDERING_PAY_PREFIX, kaspiOutcome } from "@/modules/ordering/domain/kaspi";

/**
 * Чистые функции моста Sauda: подпись доставок, сопоставления MyBooks ↔ Sauda, разбор вебхуков,
 * сверка «цифры сходятся» и оплата заказа счётом Sauda. Только вымышленные данные; время передаётся явно.
 */

const SECRET = "secret-000000000000000000000000000001";
const BODY = '{"id":"00000000-0000-4000-8000-000000000001","amount":150000}';
const TS = "1800000000"; // unix-секунды, 10 цифр
const NOW_MS = 1800000000000;

describe("подпись Sauda", () => {
  it("окно подписи — 300 секунд", () => {
    expect(SAUDA_SIGNATURE_WINDOW_SEC).toBe(300);
  });

  it("формат подписи — v1=<hex 64>", () => {
    expect(signSauda(SECRET, TS, BODY)).toMatch(/^v1=[0-9a-f]{64}$/);
  });

  it("верная подпись — ok", () => {
    expect(verifySauda(SECRET, TS, signSauda(SECRET, TS, BODY), BODY, NOW_MS)).toBe("ok");
  });

  it("чужой секрет — bad_signature", () => {
    const sig = signSauda(SECRET, TS, BODY);
    expect(verifySauda("secret-drugoi-000000000000000000000002", TS, sig, BODY, NOW_MS)).toBe("bad_signature");
  });

  it("изменённое тело — bad_signature", () => {
    const sig = signSauda(SECRET, TS, BODY);
    expect(verifySauda(SECRET, TS, sig, BODY.replace("150000", "160000"), NOW_MS)).toBe("bad_signature");
  });

  it("метка старше окна (now − 301 с) — stale", () => {
    const sig = signSauda(SECRET, TS, BODY);
    expect(verifySauda(SECRET, TS, sig, BODY, (1800000000 + 301) * 1000)).toBe("stale");
  });

  it("ровно граница окна (300 с) — ещё ok", () => {
    const sig = signSauda(SECRET, TS, BODY);
    expect(verifySauda(SECRET, TS, sig, BODY, (1800000000 + SAUDA_SIGNATURE_WINDOW_SEC) * 1000)).toBe("ok");
  });

  it("метка из будущего больше окна — stale", () => {
    const sig = signSauda(SECRET, TS, BODY);
    expect(verifySauda(SECRET, TS, sig, BODY, (1800000000 - 301) * 1000)).toBe("stale");
  });

  it("пустая подпись, метка или секрет — missing", () => {
    const sig = signSauda(SECRET, TS, BODY);
    expect(verifySauda("", TS, sig, BODY, NOW_MS)).toBe("missing");
    expect(verifySauda(SECRET, "", sig, BODY, NOW_MS)).toBe("missing");
    expect(verifySauda(SECRET, TS, "", BODY, NOW_MS)).toBe("missing");
    expect(verifySauda(SECRET, null, sig, BODY, NOW_MS)).toBe("missing");
    expect(verifySauda(SECRET, TS, undefined, BODY, NOW_MS)).toBe("missing");
  });

  it("подпись не формата v1=<hex 64> — bad_signature", () => {
    expect(verifySauda(SECRET, TS, "v1=" + "0".repeat(63), BODY, NOW_MS)).toBe("bad_signature");
    expect(verifySauda(SECRET, TS, "v1=zz", BODY, NOW_MS)).toBe("bad_signature");
  });

  it("неверная подпись со старой меткой — bad_signature, а не stale (окно не подсказываем)", () => {
    const sig = signSauda("secret-drugoi-000000000000000000000002", TS, BODY);
    expect(verifySauda(SECRET, TS, sig, BODY, (1800000000 + 301) * 1000)).toBe("bad_signature");
  });
});

describe("сопоставление MyBooks ↔ Sauda", () => {
  it("деньги: тенге ↔ тиыны", () => {
    expect(toTiyn(1500)).toBe(150000);
    expect(fromTiyn(150000)).toBe(1500);
    expect(fromTiyn(toTiyn(1234))).toBe(1234);
  });

  it("parseMapping: пустое и мусорное — значения по умолчанию без исключения", () => {
    for (const raw of ["", "мусор", "{", "null", "[]", null, undefined]) {
      expect(parseMapping(raw)).toEqual(DEFAULT_MAPPING);
    }
  });

  it("parseMapping: этапы — saudaStage и myBooksStage в обе стороны, без пары — null", () => {
    const m = parseMapping('{"stages":{"00000000-0000-4000-8000-0000000000a1":"00000000-0000-4000-8000-0000000000b1","00000000-0000-4000-8000-0000000000a2":"00000000-0000-4000-8000-0000000000b2"}}');
    expect(saudaStage(m, "00000000-0000-4000-8000-0000000000a1")).toBe("00000000-0000-4000-8000-0000000000b1");
    expect(saudaStage(m, "00000000-0000-4000-8000-0000000000a9")).toBe(null);
    expect(myBooksStage(m, "00000000-0000-4000-8000-0000000000b2")).toBe("00000000-0000-4000-8000-0000000000a2");
    expect(myBooksStage(m, "00000000-0000-4000-8000-0000000000b9")).toBe(null);
  });

  it("MemberMap: сотрудник ↔ участник в обе стороны, неизвестные и null — null", () => {
    const mm = MemberMap.parse('{"00000000-0000-4000-8000-000000000001":"00000000-0000-4000-8000-000000000002"}');
    expect(mm.member("00000000-0000-4000-8000-000000000001")).toBe("00000000-0000-4000-8000-000000000002");
    expect(mm.user("00000000-0000-4000-8000-000000000002")).toBe("00000000-0000-4000-8000-000000000001");
    expect(mm.member("00000000-0000-4000-8000-000000000003")).toBe(null);
    expect(mm.user("00000000-0000-4000-8000-000000000003")).toBe(null);
    expect(mm.member(null)).toBe(null);
    expect(mm.user(undefined)).toBe(null);
    expect(MemberMap.parse(null).member("00000000-0000-4000-8000-000000000001")).toBe(null);
  });

  it("saudaPayForm: таблица payForms важнее способа, онлайн Kaspi без формы — kaspi_pay, иначе other", () => {
    const m = parseMapping("");
    expect(saudaPayForm(m, "Kaspi Gold", "kaspi")).toBe("kaspi_gold");
    expect(saudaPayForm(m, "Наличные", "kaspi")).toBe("cash"); // таблица важнее способа оплаты
    expect(saudaPayForm(m, null, "kaspi")).toBe("kaspi_pay");
    expect(saudaPayForm(m, "неизвестная форма", "kaspi")).toBe("kaspi_pay");
    expect(saudaPayForm(m, null, "cloudpayments")).toBe("card");
    expect(saudaPayForm(m, null, "cashdesk")).toBe("other");
  });

  it("saudaPayForm: свои формы из настройки применяются, неизвестные формы оплаты отбрасываются", () => {
    const m = parseMapping('{"payForms":{"Мой способ":"bank_transfer","Другой":"banana"}}');
    expect(m.payForms["Мой способ"]).toBe("bank_transfer");
    expect(m.payForms["Kaspi Gold"]).toBe("kaspi_gold"); // значения по умолчанию сохранены
    expect(saudaPayForm(m, "Мой способ", "nowhere")).toBe("bank_transfer");
    expect(saudaPayForm(m, "Другой", "kaspi")).toBe("kaspi_pay"); // "banana" не в списке форм — пара отброшена
    expect(saudaPayForm(m, "Другой", "nowhere")).toBe("other");
  });

  it("myBooksPayForm: обратная пара, нет пары или нет формы — null", () => {
    const m = parseMapping("");
    expect(myBooksPayForm(m, "kaspi_gold")).toBe("Kaspi Gold");
    expect(myBooksPayForm(m, "cash")).toBe("Наличные");
    expect(myBooksPayForm(m, "kaspi_pay")).toBe(null); // обратной пары в настройке нет
    expect(myBooksPayForm(m, null)).toBe(null);
  });

  it("saudaOrderStatusCode: статусы по умолчанию и переопределение настройкой", () => {
    expect(saudaOrderStatusCode(parseMapping(""), "pending_payment")).toBe("awaiting_payment");
    expect(saudaOrderStatusCode(parseMapping(""), "paid")).toBe("paid");
    const m = parseMapping('{"orderStatuses":{"paid":"оплачен"}}');
    expect(saudaOrderStatusCode(m, "paid")).toBe("оплачен");
    expect(saudaOrderStatusCode(m, "shipped")).toBe("shipped"); // не переопределён — значение по умолчанию
  });
});

describe("вебхуки Sauda: разбор, эхо и конфликты", () => {
  const RAW = JSON.stringify({
    id: "00000000-0000-4000-8000-000000000001",
    type: "deal.updated",
    schemaVersion: 1,
    entityVersion: 7,
    occurredAt: "2026-12-16T20:00:00Z",
    actor: { kind: "member", id: "00000000-0000-4000-8000-000000000002" },
    data: { dealId: "00000000-0000-4000-8000-000000000003", amount: 150000 },
  });

  it("parseWebhook: валидное тело — id, type, occurredAt, actor, data", () => {
    const w = parseWebhook(RAW);
    expect(w).not.toBeNull();
    expect(w!.id).toBe("00000000-0000-4000-8000-000000000001");
    expect(w!.type).toBe("deal.updated");
    expect(w!.occurredAt).toEqual(new Date("2026-12-16T20:00:00Z"));
    expect(w!.entityVersion).toBe(7);
    expect(w!.actor).toEqual({ kind: "member", id: "00000000-0000-4000-8000-000000000002" });
    expect(w!.data).toMatchObject({ dealId: "00000000-0000-4000-8000-000000000003", amount: 150000 });
  });

  it("parseWebhook: битый JSON, нет id, нет data, неверная дата — null", () => {
    expect(parseWebhook("{битый")).toBe(null);
    expect(parseWebhook(JSON.stringify({ type: "deal.updated", occurredAt: "2026-12-16T20:00:00Z", data: {} }))).toBe(null);
    expect(parseWebhook(JSON.stringify({ id: "x", type: "deal.updated", occurredAt: "2026-12-16T20:00:00Z" }))).toBe(null);
    expect(parseWebhook(JSON.stringify({ id: "x", type: "deal.updated", occurredAt: "не-дата", data: {} }))).toBe(null);
  });

  it("parseWebhook: без actor — kind unknown, entityVersion не число — null", () => {
    const w = parseWebhook(JSON.stringify({ id: "x", type: "t", occurredAt: "2026-12-16T20:00:00Z", data: {} }));
    expect(w?.actor).toEqual({ kind: "unknown" });
    expect(w?.entityVersion).toBe(null);
  });

  it("isEcho: эхо только когда actor — api_key с id ключа моста", () => {
    const bridgeKey = "00000000-0000-4000-8000-000000000004";
    expect(isEcho({ actor: { kind: "api_key", id: bridgeKey } }, bridgeKey)).toBe(true);
    expect(isEcho({ actor: { kind: "api_key", id: "drugoi-kluch" } }, bridgeKey)).toBe(false);
    expect(isEcho({ actor: { kind: "member", id: bridgeKey } }, bridgeKey)).toBe(false);
    expect(isEcho({ actor: { kind: "api_key", id: bridgeKey } }, null)).toBe(false);
    expect(isEcho({ actor: { kind: "api_key" } }, bridgeKey)).toBe(false);
  });

  it("saudaWins: побеждает более поздняя правка, равенство и null — в пользу Sauda", () => {
    const ranee = new Date("2026-12-16T10:00:00Z");
    const pozdnee = new Date("2026-12-16T20:00:00Z");
    expect(saudaWins(pozdnee, ranee)).toBe(true); // Sauda позже
    expect(saudaWins(ranee, pozdnee)).toBe(false); // MyBooks позже
    expect(saudaWins(pozdnee, pozdnee)).toBe(true); // равное время
    expect(saudaWins(ranee, null)).toBe(true); // MyBooks не менялась
  });

  it("isStaleVersion: версия события не новее уже виденной", () => {
    expect(isStaleVersion(6, 5)).toBe(false);
    expect(isStaleVersion(5, 5)).toBe(true);
    expect(isStaleVersion(4, 5)).toBe(true);
    expect(isStaleVersion(null, 5)).toBe(false);
    expect(isStaleVersion(5, null)).toBe(false);
    expect(isStaleVersion(5, undefined)).toBe(false);
  });

  it("dataString и dataNumber: поле из data или null", () => {
    const w = parseWebhook(RAW)!;
    expect(dataString(w, "dealId")).toBe("00000000-0000-4000-8000-000000000003");
    expect(dataString(w, "amount")).toBe(null); // не строка
    expect(dataString(w, "neten")).toBe(null);
    expect(dataNumber(w, "amount")).toBe(150000);
    expect(dataNumber(w, "dealId")).toBe(null); // не число
  });
});

describe("сверка «цифры сходятся»", () => {
  it("compareTotals: одинаковые суммы — расхождений нет", () => {
    const t = {
      payments: { "2026-12-16|kaspi_pay": 150000, "2026-12-16|cash": 30000 },
      deals: { "sd-new": 4, "sd-paid": 2 },
      orders: { paid: { count: 2, total: 180000 } },
    };
    expect(compareTotals(t, { ...t })).toEqual([]);
  });

  it("compareTotals: разница суммы платежа за день и форму — одна запись payments", () => {
    const out = compareTotals(
      { payments: { "2026-12-16|kaspi_pay": 150000 }, deals: {}, orders: {} },
      { payments: { "2026-12-16|kaspi_pay": 140000 }, deals: {}, orders: {} },
    );
    expect(out).toEqual([{ kind: "payments", key: "2026-12-16|kaspi_pay", mybooks: 150000, sauda: 140000 }]);
  });

  it("compareTotals: сделки по этапу и заказы по статусу — по одной записи", () => {
    const deals = compareTotals(
      { payments: {}, deals: { "sd-new": 3 }, orders: {} },
      { payments: {}, deals: { "sd-new": 2 }, orders: {} },
    );
    expect(deals).toEqual([{ kind: "deals", key: "sd-new", mybooks: 3, sauda: 2 }]);
    const orders = compareTotals(
      { payments: {}, deals: {}, orders: { paid: { count: 2, total: 180000 } } },
      { payments: {}, deals: {}, orders: { paid: { count: 2, total: 170000 } } },
    );
    expect(orders).toEqual([{ kind: "orders", key: "paid|total", mybooks: 180000, sauda: 170000 }]); // число совпало — записи о числе нет
  });

  it("compareTotals: ключ только с одной стороны — отсутствующий считается нулём", () => {
    const out = compareTotals(
      { payments: { "2026-12-16|cash": 30000 }, deals: {}, orders: {} },
      { payments: {}, deals: {}, orders: {} },
    );
    expect(out).toEqual([{ kind: "payments", key: "2026-12-16|cash", mybooks: 30000, sauda: 0 }]);
    const back = compareTotals(
      { payments: {}, deals: {}, orders: {} },
      { payments: {}, deals: { "sd-new": 1 }, orders: { paid: { count: 1, total: 90000 } } },
    );
    expect(back).toEqual([
      { kind: "deals", key: "sd-new", mybooks: 0, sauda: 1 },
      { kind: "orders", key: "paid|count", mybooks: 0, sauda: 1 },
      { kind: "orders", key: "paid|total", mybooks: 0, sauda: 90000 },
    ]);
  });

  it("almatyDay и paymentKey: день платежа по Алматы (UTC+5)", () => {
    expect(almatyDay(new Date("2026-12-16T20:00:00Z"))).toBe("2026-12-17"); // 20:00 UTC = 01:00 следующего дня в Алматы
    expect(almatyDay(new Date("2026-12-16T18:59:59Z"))).toBe("2026-12-16");
    expect(paymentKey(new Date("2026-12-16T20:00:00Z"), "kaspi_pay")).toBe("2026-12-17|kaspi_pay");
  });

  it("fingerprint: стабилен для одной картины, пуст — для пустого списка, меняется при изменении", () => {
    const list = [
      { kind: "payments" as const, key: "2026-12-16|kaspi_pay", mybooks: 150000, sauda: 140000 },
      { kind: "deals" as const, key: "sd-new", mybooks: 3, sauda: 2 },
    ];
    expect(fingerprint(list)).toBe(fingerprint([...list]));
    expect(fingerprint(list)).toBe("payments:2026-12-16|kaspi_pay:150000:140000;deals:sd-new:3:2");
    expect(fingerprint([])).toBe("");
    expect(fingerprint([{ ...list[0], sauda: 130000 }])).not.toBe(fingerprint(list));
  });

  it("describe: счётчик «Расхождений с Sauda: N», не длиннее limit строк и отметка усечения", () => {
    const list = Array.from({ length: 7 }, (_, i) => ({ kind: "payments" as const, key: `2026-12-1${i}|cash`, mybooks: i * 100, sauda: 0 }));
    const text = describeDiscrepancies(list, 5);
    expect(text.startsWith("Расхождений с Sauda: 7.")).toBe(true);
    expect(text.split("платежи").length - 1).toBe(5); // показано не больше limit строк
    expect(text).toContain("; …");
    expect(describeDiscrepancies(list)).toBe(text); // limit по умолчанию — 5
    expect(describeDiscrepancies([{ kind: "deals", key: "sd-new", mybooks: 1, sauda: 0 }])).toBe("Расхождений с Sauda: 1. сделки sd-new: MyBooks 1, Sauda 0");
    expect(describeDiscrepancies([{ kind: "orders", key: "paid|count", mybooks: 1, sauda: 0 }])).toBe("Расхождений с Sauda: 1. заказы paid|count: MyBooks 1, Sauda 0");
    const empty = describeDiscrepancies([]);
    expect(empty).toContain("Расхождений с Sauda: 0");
    expect(empty).not.toContain("; …");
  });
});

describe("оплата заказа счётом Sauda", () => {
  it("префикс externalId моста совпадает с префиксом контекста «Заказы»", () => {
    expect(EXTERNAL_PAY_PREFIX).toBe(ORDERING_PAY_PREFIX);
    expect(EXTERNAL_PAY_PREFIX).toBe("ext:");
  });

  it("externalPayId и isExternalPayRef: ссылка моста начинается с префикса и узнаваема", () => {
    const ref = externalPayId("00000000-0000-4000-8000-000000000001");
    expect(ref.startsWith(EXTERNAL_PAY_PREFIX)).toBe(true);
    expect(isExternalPayRef(ref)).toBe(true);
    expect(isExternalPayRef("kaspi-123")).toBe(false);
    expect(isExternalPayRef(null)).toBe(false);
    expect(isExternalPayRef(undefined)).toBe(false);
  });

  it("saudaInvoiceOf: id счёта Sauda из externalId, чужой или пустой — null", () => {
    expect(saudaInvoiceOf(externalPayId("00000000-0000-4000-8000-000000000001"))).toBe("00000000-0000-4000-8000-000000000001");
    expect(saudaInvoiceOf("kaspi-123")).toBe(null);
    expect(saudaInvoiceOf("ext:")).toBe(null);
  });

  it("saudaAttemptMethod: счёт — по номеру телефона, QR — QR", () => {
    expect(saudaAttemptMethod("invoice")).toBe("kaspi_phone");
    expect(saudaAttemptMethod("qr")).toBe("kaspi_qr");
  });

  it("kaspiStatusOf: известные статусы — в словарь Kaspi, остальное — pending", () => {
    expect(kaspiStatusOf("paid")).toBe("paid");
    expect(kaspiStatusOf("cancelled")).toBe("cancelled");
    expect(kaspiStatusOf("expired")).toBe("expired");
    expect(kaspiStatusOf("failed")).toBe("failed");
    expect(kaspiStatusOf("open")).toBe("pending");
    expect(kaspiStatusOf("created")).toBe("pending");
    expect(kaspiStatusOf("neizvestnyi-status")).toBe("pending");
  });

  it("kaspiStatusOf совместим с kaspiOutcome из контекста «Заказы»", () => {
    expect(kaspiOutcome(kaspiStatusOf("paid"))).toBe("paid");
    expect(kaspiOutcome(kaspiStatusOf("open"))).toBe("pending");
    expect(kaspiOutcome(kaspiStatusOf("cancelled"))).toBe("cancelled");
    expect(kaspiOutcome(kaspiStatusOf("expired"))).toBe("expired");
    expect(kaspiOutcome(kaspiStatusOf("failed"))).toBe("failed");
  });
});
