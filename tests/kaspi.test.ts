import { errorMessageFor } from "@/i18n/domain-errors";
import { messagesFor } from "@/i18n/messages";
import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { consoleLogger } from "@/shared/application";
import { kaspiOutcome, kaspiPhone, parseKaspiHistory, parseKaspiPayment, parseKaspiWebhook, PaymentInvoice } from "@/modules/ordering/domain";
import { GiftsService } from "@/modules/ordering/application/GiftsService";
import { KaspiPaymentsService } from "@/modules/ordering/application/KaspiPaymentsService";
import { KaspiSetupService } from "@/modules/ordering/application/KaspiSetupService";
import type { ExternalOrderPay, ExternalSale, KaspiConfigStore, KaspiSession } from "@/modules/ordering/application/ports";
import { KaspiPosClient, verifyKaspiSignature } from "@/modules/ordering/infrastructure/payments/KaspiPosClient";
import { FakeUow, MemGifts, MemPromos, setup } from "./doubles/ordering";
import { FakeKaspi, MemInvoices } from "./doubles/kaspi";

// ─── протокол kaspi-pos ────────────────────────────────────────────────────

describe("Kaspi: протокол", () => {
  it("статусы Kaspi → итог платежа", () => {
    expect(kaspiOutcome("Processed")).toBe("paid");
    expect(kaspiOutcome("RemotePaymentCanceled")).toBe("cancelled");
    expect(kaspiOutcome("CancelledByUser")).toBe("cancelled");
    expect(kaspiOutcome("RemotePaymentRejected")).toBe("failed");
    expect(kaspiOutcome("QrTokenDiscarded")).toBe("expired");
    expect(kaspiOutcome("Expired")).toBe("expired");
    expect(kaspiOutcome("RemotePaymentCreated")).toBe("pending");
    expect(kaspiOutcome("Wait")).toBe("pending");
    expect(kaspiOutcome(null)).toBe("pending");
  });

  it("номер для счёта — только казахстанский мобильный", () => {
    expect(kaspiPhone("+7 701 123 45 67")).toBe("77011234567");
    expect(kaspiPhone("87011234567")).toBe("77011234567");
    expect(kaspiPhone("7011234567")).toBe("77011234567");
    expect(kaspiPhone("+7 727 123 45 67")).toBeNull(); // городской Алматы
    expect(kaspiPhone("+7 916 123 45 67")).toBeNull(); // российский
    expect(kaspiPhone("")).toBeNull();
  });

  it("ответ о счёте: идентификатор, статус, сумма, ссылка; дата без зоны — время Алматы", () => {
    const invoice = parseKaspiPayment({ StatusCode: 0, Data: { Id: 123456, Status: "RemotePaymentCreated", Amount: 15000, ReceiptUrl: "https://kaspi.kz/r/1" } });
    expect(invoice).toMatchObject({ externalId: "123456", status: "RemotePaymentCreated", amount: 15000, checkoutUrl: "https://kaspi.kz/r/1", qrToken: null, expiresAt: null });
    const qr = parseKaspiPayment({ StatusCode: 0, Data: { QrOperationId: 789012, QrToken: "https://pay.kaspi.kz/pay/abc", ExpireDate: "2026-10-13T12:05:00", Amount: "500" } });
    expect(qr).toMatchObject({ externalId: "789012", amount: 500, qrToken: "https://pay.kaspi.kz/pay/abc", checkoutUrl: "https://pay.kaspi.kz/pay/abc" });
    expect(qr!.expiresAt!.toISOString()).toBe("2026-10-13T07:05:00.000Z");
    // Ответ статуса без идентификатора — берём известный нам номер.
    expect(parseKaspiPayment({ Data: { Status: "Processed" } }, "42")).toMatchObject({ externalId: "42", status: "Processed" });
    expect(parseKaspiPayment({ data: {} })).toBeNull();
  });

  it("вебхук: только события kaspi-pos с номером платежа", () => {
    expect(parseKaspiWebhook({ event: "payment.success", paymentId: "123", type: "qr", status: "Processed", amount: 5000 })).toEqual({ event: "payment.success", externalId: "123", method: "qr", status: "Processed", amount: 5000 });
    expect(parseKaspiWebhook({ event: "payment.failed", paymentId: 9, type: "invoice", status: "RemotePaymentCanceled" })).toMatchObject({ externalId: "9", method: "invoice", amount: null });
    expect(parseKaspiWebhook({ event: "order.created", paymentId: "1" })).toBeNull();
    expect(parseKaspiWebhook({ event: "payment.success" })).toBeNull();
  });

  it("подпись вебхука: sha256=<hex HMAC>, сравнение без утечки по времени", () => {
    const body = JSON.stringify({ event: "payment.success", paymentId: "1" });
    const sig = `sha256=${createHmac("sha256", "s3cret").update(body).digest("hex")}`;
    expect(verifyKaspiSignature(body, sig, "s3cret")).toBe(true);
    expect(verifyKaspiSignature(body, sig, "other")).toBe(false);
    expect(verifyKaspiSignature(`${body} `, sig, "s3cret")).toBe(false);
    expect(verifyKaspiSignature(body, null, "s3cret")).toBe(false);
    expect(verifyKaspiSignature(body, sig, "")).toBe(false);
  });
});

describe("Kaspi: счёт", () => {
  const issue = (expiresAt: Date | null = null) =>
    PaymentInvoice.issue("i1", { provider: "kaspi", target: { kind: "order", id: "o1" }, method: "qr", externalId: "e1", phone: null, amount: 10000, checkoutUrl: null, qrToken: "q", expiresAt }, new Date("2026-10-13T10:00:00Z"));

  it("оплата окончательна, отказ после оплаты ничего не меняет", () => {
    const inv = issue();
    expect(inv.apply("pending", "Wait", new Date())).toBe(false);
    expect(inv.apply("paid", "Processed", new Date())).toBe(true);
    expect(inv.apply("failed", "Error", new Date())).toBe(false);
    expect(inv.apply("paid", "Processed", new Date())).toBe(false);
    expect(inv.status).toBe("paid");
  });

  it("позднее подтверждение перекрывает истечение", () => {
    const inv = issue();
    inv.expire(new Date());
    expect(inv.status).toBe("expired");
    expect(inv.apply("paid", "Processed", new Date())).toBe(true);
    expect(inv.status).toBe("paid");
  });

  it("счёт открыт до срока плюс три минуты на позднее подтверждение", () => {
    const inv = issue(new Date("2026-10-13T10:05:00Z"));
    expect(inv.isOpen(new Date("2026-10-13T10:07:59Z"))).toBe(true);
    expect(inv.isOpen(new Date("2026-10-13T10:08:01Z"))).toBe(false);
    expect(inv.matchesAmount(null)).toBe(true);
    expect(inv.matchesAmount(10000)).toBe(true);
    expect(inv.matchesAmount(9999)).toBe(false);
  });
});

// ─── сценарии с фейками ─────────────────────────────────────────────────────

/** Покупки пакетов ИИ-дизайнера в памяти: подтверждение начисляет запросы один раз. */
function memPacks() {
  const rows = new Map<string, { id: string; userId: string; number: number; amount: number; requests: number; status: "pending_payment" | "paid" | "cancelled"; paymentId: string | null }>();
  const credits = new Map<string, number>();
  return {
    rows,
    credits,
    add: (id: string, userId: string, amount: number, requests: number) => void rows.set(id, { id, userId, number: rows.size + 1, amount, requests, status: "pending_payment", paymentId: null }),
    find: async (id: string) => rows.get(id) ?? null,
    confirm: async (id: string, paymentId: string) => {
      const r = rows.get(id);
      if (!r || r.status !== "pending_payment") return false;
      r.status = "paid";
      r.paymentId = paymentId;
      credits.set(r.userId, (credits.get(r.userId) ?? 0) + r.requests);
      return true;
    },
  };
}

function kaspiSetup(external: ExternalOrderPay | null = null) {
  const base = setup();
  const packs = memPacks();
  const media = memPacks();
  const invoices = new MemInvoices();
  const promos = new MemPromos();
  const gifts = new MemGifts();
  const uow = new FakeUow([base.orders, promos, invoices, gifts]);
  const giftsService = new GiftsService(gifts, promos, { giftCode: () => "GIFT-KASPI-0001", giftToken: () => "g".repeat(24) }, { provider: () => "manual", currency: () => "KZT" }, uow, base.c, () => "2026-10-01");
  const kaspi = new FakeKaspi();
  let enabled = true;
  const logger = { ...consoleLogger("test"), warn: () => {}, error: () => {} };
  const svc = new KaspiPaymentsService(invoices, base.orders, gifts, base.svc, giftsService, kaspi, async () => enabled, uow, base.c, logger, null, packs, media, undefined, external);
  // kaspiUow — события сервиса Kaspi и сертификатов; события заказов — в uow из setup().
  return { ...base, kaspiUow: uow, invoices, kaspi, svc, giftsService, gifts, promos, packs, media, setEnabled: (v: boolean) => void (enabled = v) };
}

describe("Kaspi: оплата заказа", () => {
  it("счёт по номеру → вебхук «оплачено» подтверждает заказ, повтор безопасен", async () => {
    const t = kaspiSetup();
    const order = await t.place();
    const inv = await t.svc.payOrder(order.id, "user-1", { method: "invoice", phone: "+7 701 000 00 00" });
    expect(t.kaspi.created).toEqual([{ method: "invoice", phone: "77010000000", amount: order.amount, comment: `MyBooks №${order.number}` }]);
    expect(await t.svc.onWebhook({ event: "payment.success", externalId: inv.externalId, method: "invoice", status: "Processed", amount: order.amount }, true)).toBe("ok");
    expect((await t.orders.findById(order.id))!.status).toBe("paid");
    expect((await t.orders.findById(order.id))!.snapshot().paymentId).toBe(`kaspi:${inv.externalId}`);
    await t.svc.onWebhook({ event: "payment.success", externalId: inv.externalId, method: "invoice", status: "Processed", amount: order.amount }, true);
    expect(t.uow.types().filter((x) => x === "ordering.order_paid")).toHaveLength(1);
    expect(await t.svc.onWebhook({ event: "payment.success", externalId: "чужой", method: "qr", status: "Processed", amount: 1 }, true)).toBe("unknown");
  });

  it("уведомление без подписи — только повод спросить Kaspi: статус берётся из ответа Kaspi, не из тела", async () => {
    const t = kaspiSetup();
    const order = await t.place();
    const inv = await t.svc.payOrder(order.id, "user-1", { method: "qr" });
    const forged = { event: "payment.success", externalId: inv.externalId, method: "qr", status: "Processed", amount: order.amount } as const;
    t.c.set("2026-10-01T10:00:05Z");
    expect(await t.svc.onWebhook(forged, false)).toBe("ok");
    expect((await t.orders.findById(order.id))!.status).toBe("pending_payment");
    // Kaspi подтвердил оплату: следующее уведомление (не раньше чем через секунду после прошлой сверки) её проводит.
    t.kaspi.statuses.set(inv.externalId, { status: "Processed", amount: order.amount });
    await t.svc.onWebhook(forged, false);
    expect((await t.orders.findById(order.id))!.status).toBe("pending_payment");
    t.c.set("2026-10-01T10:00:07Z");
    await t.svc.onWebhook(forged, false);
    expect((await t.orders.findById(order.id))!.status).toBe("paid");
  });

  it("повторное нажатие отдаёт тот же счёт; другой способ отменяет прежний счёт в Kaspi", async () => {
    const t = kaspiSetup();
    const order = await t.place();
    const a = await t.svc.payOrder(order.id, "user-1", { method: "invoice", phone: "87010000000" });
    const b = await t.svc.payOrder(order.id, "user-1", { method: "invoice", phone: "+77010000000" });
    expect(b.id).toBe(a.id);
    const qr = await t.svc.payOrder(order.id, "user-1", { method: "qr" });
    expect(qr.id).not.toBe(a.id);
    expect(t.kaspi.cancelled).toEqual([a.externalId]);
    expect((await t.invoices.findById(a.id))!.status).toBe("cancelled");
  });

  it("чужой заказ, оплаченный заказ, неверный номер и выключенный Kaspi — отказ", async () => {
    const t = kaspiSetup();
    const order = await t.place();
    await expect(t.svc.payOrder(order.id, "user-2", { method: "qr" })).rejects.toMatchObject({ code: "orderNotFound" });
    await expect(t.svc.payOrder(order.id, "user-1", { method: "invoice", phone: "+7 727 000 00 00" })).rejects.toMatchObject({ code: "phoneInvalid" });
    t.setEnabled(false);
    await expect(t.svc.payOrder(order.id, "user-1", { method: "qr" })).rejects.toMatchObject({ code: "kaspiNotConnected" });
    t.setEnabled(true);
    await t.svc.payOrder(order.id, "user-1", { method: "qr" });
    await t.svc.reconcile(60_000);
    t.kaspi.statuses.set([...t.invoices.rows.values()][0].externalId, { status: "Processed" });
    await t.svc.reconcile(60_000);
    await expect(t.svc.payOrder(order.id, "user-1", { method: "qr" })).rejects.toMatchObject({ code: "notPayable" });
  });

  it("сумма в уведомлении не совпала — заказ не подтверждается, счёт помечен", async () => {
    const t = kaspiSetup();
    const order = await t.place();
    const inv = await t.svc.payOrder(order.id, "user-1", { method: "qr" });
    await t.svc.onWebhook({ event: "payment.success", externalId: inv.externalId, method: "qr", status: "Processed", amount: 1 }, true);
    expect((await t.orders.findById(order.id))!.status).toBe("pending_payment");
    expect((await t.invoices.findById(inv.id))!.snapshot()).toMatchObject({ status: "failed", providerStatus: "AmountMismatch:1" });
  });

  it("сверка без вебхука: оплата подтверждается, истёкший счёт закрывается, позднее подтверждение всё равно засчитывается", async () => {
    const t = kaspiSetup();
    const order = await t.place();
    const inv = await t.svc.payOrder(order.id, "user-1", { method: "qr" }); // QR истекает в 10:05
    t.c.set("2026-10-01T10:09:00Z");
    expect(await t.svc.reconcile(3600_000)).toEqual({ checked: 1, paid: 0 });
    expect((await t.invoices.findById(inv.id))!.status).toBe("expired");
    t.kaspi.statuses.set(inv.externalId, { status: "Processed", amount: order.amount });
    expect(await t.svc.reconcile(3600_000)).toEqual({ checked: 1, paid: 1 });
    expect((await t.orders.findById(order.id))!.status).toBe("paid");
  });

  it("клиент оплатил второй счёт по уже оплаченному заказу — заказ не трогаем, в журнал — «нужен возврат»", async () => {
    const t = kaspiSetup();
    const order = await t.place();
    const first = await t.svc.payOrder(order.id, "user-1", { method: "qr" });
    // Счёт закрыли по сроку, клиент взял новый, а прежний QR всё-таки успел пройти.
    t.c.set("2026-10-01T10:09:00Z");
    await t.svc.reconcile(3600_000);
    const second = await t.svc.payOrder(order.id, "user-1", { method: "qr" });
    await t.svc.onWebhook({ event: "payment.success", externalId: second.externalId, method: "qr", status: "Processed", amount: null }, true);
    await t.svc.onWebhook({ event: "payment.success", externalId: first.externalId, method: "qr", status: "Processed", amount: null }, true);
    expect(t.uow.types().filter((x) => x === "ordering.order_paid")).toHaveLength(1);
    expect(t.orders.history.at(-1)!.note).toContain("нужен возврат");
  });

  it("статус для страницы: только владелец, ждущий счёт сверяется не чаще раза в 3 секунды", async () => {
    const t = kaspiSetup();
    const order = await t.place();
    const inv = await t.svc.payOrder(order.id, "user-1", { method: "invoice", phone: "77010000000" });
    await expect(t.svc.status(inv.id, { userId: "user-2" })).rejects.toMatchObject({ code: "invoiceNotFound" });
    t.kaspi.statuses.set(inv.externalId, { status: "Processed" });
    expect((await t.svc.status(inv.id, { userId: "user-1" })).status).toBe("pending"); // только что создан
    t.c.set("2026-10-01T10:00:04Z");
    expect((await t.svc.status(inv.id, { userId: "user-1" })).status).toBe("paid");
    expect((await t.orders.findById(order.id))!.status).toBe("paid");
  });

  it("отмена заказа закрывает открытый счёт в Kaspi", async () => {
    const t = kaspiSetup();
    const order = await t.place();
    const inv = await t.svc.payOrder(order.id, "user-1", { method: "invoice", phone: "77010000000" });
    await t.svc.cancelOpenFor({ kind: "order", id: order.id });
    expect(t.kaspi.cancelled).toEqual([inv.externalId]);
    expect(await t.svc.current({ kind: "order", id: order.id })).toBeNull();
  });
});

/** Внешняя CRM (мост Sauda): счёт и попытка там, ответ — в словаре Kaspi; paid — какие счета уже оплачены. */
function fakeExternal() {
  const issued: ExternalSale[] = [];
  const paid = new Set<string>();
  const external: ExternalOrderPay = {
    active: async () => true,
    issue: async ({ sale, amount }) => {
      issued.push(sale);
      return { externalId: `ext:inv-${issued.length}`, status: "pending", amount, checkoutUrl: null, qrToken: "https://pay.kaspi.kz/qr/x", expiresAt: null };
    },
    details: async (externalId) => ({ externalId, status: paid.has(externalId) ? "paid" : "pending", amount: null, checkoutUrl: null, qrToken: null, expiresAt: null }),
    cancel: async () => undefined,
  };
  return { external, issued, paid };
}

describe("оплата счётом Sauda, кассир Kaspi MyBooks выбит", () => {
  it("сертификат: покупатель уходит во внешнюю CRM, оплата там выпускает код один раз", async () => {
    const x = fakeExternal();
    const t = kaspiSetup(x.external);
    t.setEnabled(false);
    expect(await t.svc.available()).toBe(false);
    expect(await t.svc.canPay()).toBe(true);
    const gift = await t.giftsService.purchase({ plan: "hardcover", buyerUserId: null, buyerName: "А", buyerEmail: "a@b.kz", buyerPhone: "+77010000000", recipientName: "Б", recipientEmail: null, sendAt: null, message: "", locale: "ru", buyerLocale: "ru" });
    const inv = await t.svc.payGift(gift.token, { method: "qr" });
    expect(x.issued).toEqual([{ kind: "gift", id: gift.id, number: gift.number, buyer: { userId: null, phone: "+77010000000", name: "А" } }]);
    expect(t.kaspi.created).toEqual([]);
    x.paid.add(inv.externalId);
    expect(await t.svc.onExternalPaid(inv.externalId)).toBe("ok");
    expect((await t.gifts.findById(gift.id))!.status).toBe("paid");
    expect(await t.svc.onExternalPaid(inv.externalId)).toBe("ok");
    expect(t.promos.rows.size).toBe(1);
  });

  it("пакет ИИ и минуты: продажа на покупателя-клиента, после оплаты начисляются", async () => {
    const x = fakeExternal();
    const t = kaspiSetup(x.external);
    t.setEnabled(false);
    const ai = "00000000-0000-4000-8000-0000000000b1";
    const media = "00000000-0000-4000-8000-0000000000b2";
    t.packs.add(ai, "user-1", 2490, 30);
    t.media.add(media, "user-1", 1990, 10);
    const a = await t.svc.payAiPack(ai, "user-1", { method: "qr" });
    const m = await t.svc.payMediaPack(media, "user-1", { method: "invoice", phone: "+7 701 000 00 00" });
    expect(x.issued.map((s) => s.kind)).toEqual(["ai_pack", "media_pack"]);
    expect(x.issued[0]).toMatchObject({ buyer: { userId: "user-1" } });
    for (const inv of [a, m]) {
      x.paid.add(inv.externalId);
      await t.svc.onExternalPaid(inv.externalId);
    }
    expect((await t.packs.find(ai))!.status).toBe("paid");
    expect((await t.media.find(media))!.status).toBe("paid");
  });

  it("внешняя CRM отказала (например, не завела заказ) — клиенту понятная ошибка, попытка не записана", async () => {
    const x = fakeExternal();
    x.external.issue = async () => {
      throw Object.assign(new Error("заказ не удалось завести в Sauda"), { status: 409, code: "bridge.order_not_synced" });
    };
    const t = kaspiSetup(x.external);
    const order = await t.place();
    await expect(t.svc.payOrder(order.id, "user-1", { method: "qr" })).rejects.toMatchObject({ code: "kaspiUnavailable" });
    expect(await t.svc.current({ kind: "order", id: order.id })).toBeNull();
  });

  it("внешняя оплата выключена — всё через Kaspi MyBooks, как раньше", async () => {
    const t = kaspiSetup();
    const gift = await t.giftsService.purchase({ plan: "hardcover", buyerUserId: null, buyerName: "А", buyerEmail: "a@b.kz", buyerPhone: "+77010000000", recipientName: "Б", recipientEmail: null, sendAt: null, message: "", locale: "ru", buyerLocale: "ru" });
    await t.svc.payGift(gift.token, { method: "qr" });
    expect(t.kaspi.created).toHaveLength(1);
    t.setEnabled(false);
    expect(await t.svc.canPay()).toBe(false);
  });
});

describe("Kaspi: оплата сертификата", () => {
  it("по секретной ссылке, после оплаты выпускается код", async () => {
    const t = kaspiSetup();
    const gift = await t.giftsService.purchase({ plan: "hardcover", buyerUserId: null, buyerName: "А", buyerEmail: "a@b.kz", buyerPhone: "+77010000000", recipientName: "Б", recipientEmail: null, sendAt: null, message: "", locale: "ru", buyerLocale: "ru" });
    const inv = await t.svc.payGift(gift.token, { method: "invoice", phone: "+77010000000" });
    await expect(t.svc.status(inv.id, { giftToken: "x".repeat(24) })).rejects.toMatchObject({ code: "invoiceNotFound" });
    const hook = { event: "payment.success", externalId: inv.externalId, method: "invoice", status: "Processed", amount: gift.amount } as const;
    await t.svc.onWebhook(hook, true);
    expect((await t.gifts.findById(gift.id))!.status).toBe("paid");
    expect(await t.promos.findByCode("GIFT-KASPI-0001")).not.toBeNull();
    // Повтор уведомления: код не выпускается второй раз, событие оплаты одно.
    expect(await t.svc.onWebhook(hook, true)).toBe("ok");
    expect(t.promos.rows.size).toBe(1);
    expect(t.kaspiUow.types().filter((x) => x === "ordering.gift_paid")).toHaveLength(1);
  });
});

describe("Kaspi: пакет запросов к ИИ-дизайнеру", () => {
  it("платит только покупатель; после оплаты запросы начисляются один раз", async () => {
    const t = kaspiSetup();
    const id = "00000000-0000-4000-8000-0000000000a1";
    t.packs.add(id, "user-1", 2490, 30);
    await expect(t.svc.payAiPack(id, "user-2", { method: "qr" })).rejects.toMatchObject({ code: "invoiceNotFound" });
    const inv = await t.svc.payAiPack(id, "user-1", { method: "invoice", phone: "+7 701 000 00 00" });
    expect(t.kaspi.created.at(-1)).toEqual({ method: "invoice", phone: "77010000000", amount: 2490, comment: "MyBooks A1" });
    await expect(t.svc.status(inv.id, { userId: "user-2" })).rejects.toMatchObject({ code: "invoiceNotFound" });
    const hook = { event: "payment.success", externalId: inv.externalId, method: "invoice", status: "Processed", amount: 2490 } as const;
    await t.svc.onWebhook(hook, true);
    expect(t.packs.rows.get(id)).toMatchObject({ status: "paid", paymentId: `kaspi:${inv.externalId}` });
    expect(t.packs.credits.get("user-1")).toBe(30);
    await t.svc.onWebhook(hook, true);
    expect(t.packs.credits.get("user-1")).toBe(30);
    await expect(t.svc.payAiPack(id, "user-1", { method: "qr" })).rejects.toMatchObject({ code: "notPayable" });
  });

  it("сумма не по счёту — запросы не начисляются", async () => {
    const t = kaspiSetup();
    const id = "00000000-0000-4000-8000-0000000000a2";
    t.packs.add(id, "user-1", 990, 10);
    const inv = await t.svc.payAiPack(id, "user-1", { method: "qr" });
    await t.svc.onWebhook({ event: "payment.success", externalId: inv.externalId, method: "qr", status: "Processed", amount: 100 }, true);
    expect(t.packs.credits.get("user-1")).toBeUndefined();
  });
});

describe("Kaspi: минуты для своих видео и аудио", () => {
  it("платит только покупатель, комментарий M<n>; оплата засчитывается один раз и не путается с пакетами ИИ", async () => {
    const t = kaspiSetup();
    const id = "00000000-0000-4000-8000-0000000000b1";
    t.media.add(id, "user-1", 2990, 60);
    await expect(t.svc.payMediaPack(id, "user-2", { method: "qr" })).rejects.toMatchObject({ code: "invoiceNotFound" });
    await expect(t.svc.payAiPack(id, "user-1", { method: "qr" })).rejects.toMatchObject({ code: "invoiceNotFound" });
    const inv = await t.svc.payMediaPack(id, "user-1", { method: "invoice", phone: "+7 701 000 00 00" });
    expect(t.kaspi.created.at(-1)).toEqual({ method: "invoice", phone: "77010000000", amount: 2990, comment: "MyBooks M1" });
    await expect(t.svc.status(inv.id, { userId: "user-2" })).rejects.toMatchObject({ code: "invoiceNotFound" });
    const hook = { event: "payment.success", externalId: inv.externalId, method: "invoice", status: "Processed", amount: 2990 } as const;
    await t.svc.onWebhook(hook, true);
    expect(t.media.rows.get(id)).toMatchObject({ status: "paid", paymentId: `kaspi:${inv.externalId}` });
    await t.svc.onWebhook(hook, true);
    expect(t.media.credits.get("user-1")).toBe(60);
    expect(t.packs.credits.get("user-1")).toBeUndefined();
    await expect(t.svc.payMediaPack(id, "user-1", { method: "qr" })).rejects.toMatchObject({ code: "notPayable" });
  });
});

// ─── клиент kaspi-pos и подключение кассира ────────────────────────────────

const session: KaspiSession = { tokenSn: "TSN", vtokenSecret: "VSEC", profileId: 12345, organizationId: 6789, orgName: "ИП MyBooks", phone: "77010000000" };

function memConfig(initial: KaspiSession | null = session, shared = false): KaspiConfigStore & { state: { enabled: boolean; session: KaspiSession | null; apiUrl: string } } {
  const state = { enabled: false, session: initial, apiUrl: "http://kaspi-pos:3000/" };
  return {
    state,
    config: async () => ({ enabled: state.enabled, apiUrl: state.apiUrl, session: state.session, shared }),
    saveSession: async (s) => void (state.session = s),
    setEnabled: async (v) => void (state.enabled = v),
    saveApiUrl: async (url) => void (state.apiUrl = url),
    webhookSecret: async () => "secret",
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("Kaspi: клиент kaspi-pos", () => {
  it("счёт: адрес, заголовки сессии и тело запроса", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const client = new KaspiPosClient(memConfig(), async (url, init) => {
      calls.push({ url: String(url), init: init! });
      return json({ StatusCode: 0, Data: { Id: 5, Status: "RemotePaymentCreated", Amount: 100 } });
    });
    const view = await client.createInvoice("77010000000", 100, "MyBooks №1");
    expect(view.externalId).toBe("5");
    expect(calls[0].url).toBe("http://kaspi-pos:3000/api/invoice/create");
    expect(calls[0].init.headers).toMatchObject({ "X-Token-SN": "TSN", "X-Vtoken-Secret": "VSEC", "X-Profile-Id": "12345", "Content-Type": "application/json" });
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ phoneNumber: "77010000000", amount: 100, comment: "MyBooks №1" });
  });

  it("счёт на номер без Kaspi — «клиент не найден», а не «Kaspi не ответил»: повтор через минуту не поможет (заказ №416)", async () => {
    // Ответ Kaspi с прода 25.12.
    const refused = { StatusCode: 990000029, Message: "Клиент не найден", ErrorDisplayType: "modal", Code: 32, CodeSubsystem: "QR" };
    const err = await new KaspiPosClient(memConfig(), async () => json(refused)).createInvoice("77010000000", 24_900, "MyBooks №416").catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "kaspiNoClient" });
    expect(errorMessageFor(messagesFor("ru"), err)).toBe("Kaspi не нашёл клиента с этим номером. Укажите номер, к которому привязан Kaspi, или оплатите по QR-коду");
  });

  it("ошибки: нет сессии, сессия не принята, сервис недоступен, отказ Kaspi", async () => {
    await expect(new KaspiPosClient(memConfig(null), async () => json({})).createQr(1)).rejects.toMatchObject({ code: "kaspiNotConnected" });
    await expect(new KaspiPosClient(memConfig(), async () => json({ error: "no" }, 401)).createQr(1)).rejects.toMatchObject({ code: "kaspiNotConnected" });
    await expect(
      new KaspiPosClient(memConfig(), async () => {
        throw new TypeError("fetch failed");
      }).createQr(1),
    ).rejects.toMatchObject({ code: "kaspiUnavailable" });
    await expect(new KaspiPosClient(memConfig(), async () => json({ StatusCode: 3, Data: null })).createQr(1)).rejects.toMatchObject({ code: "kaspiUnavailable" });
  });

  it("вход кассира: init → send-phone → verify-otp → сессия сохраняется и оплата включается", async () => {
    const store = memConfig(null);
    const paths: string[] = [];
    const client = new KaspiPosClient(store, async (url, init) => {
      const path = new URL(String(url)).pathname;
      paths.push(path);
      if (path === "/api/auth/init") return json({ success: true, processId: "p1" });
      if (path === "/api/auth/send-phone") return json({ success: true, processId: "p1" });
      if (path === "/api/auth/verify-otp") {
        expect(JSON.parse(String(init!.body))).toEqual({ processId: "p1", otp: "1234" });
        return json({ success: true, tokenSN: "T", vtokenSecret: "V", profileId: 1, organizationId: 2, orgName: "ИП Тест", phone: "77010000000" });
      }
      if (path === "/health") return json({ status: "ok" });
      return json({ active: true });
    });
    const setup = new KaspiSetupService(client, store);
    await expect(setup.requestCode("+7 727 000 00 00")).rejects.toMatchObject({ code: "phoneInvalid" });
    expect(await setup.requestCode("+7 701 000 00 00")).toEqual({ processId: "p1" });
    expect(await setup.confirmCode("p1", " 1234 ", "staff-1")).toEqual({ orgName: "ИП Тест", phone: "77010000000" });
    expect(store.state).toMatchObject({ enabled: true, session: { tokenSn: "T", vtokenSecret: "V", profileId: 1 } });
    expect(paths).toEqual(["/api/auth/init", "/api/auth/send-phone", "/api/auth/verify-otp"]);
    expect(await setup.status()).toMatchObject({ enabled: true, reachable: true, connected: true, active: true, orgName: "ИП Тест" });
    await setup.disconnect("staff-1");
    expect(store.state).toMatchObject({ enabled: false, session: null });
    await expect(setup.setEnabled(true, "staff-1")).rejects.toMatchObject({ code: "kaspiNotConnected" });
  });

  it("адрес сервиса меняется в админке и сразу проверяется; недоступный сервис — без запроса сессии", async () => {
    const store = memConfig();
    const paths: string[] = [];
    let up = true;
    const client = new KaspiPosClient(store, async (url) => {
      paths.push(String(url));
      if (!up) throw new TypeError("fetch failed");
      return json(new URL(String(url)).pathname === "/health" ? { status: "ok" } : { active: true });
    });
    const setup = new KaspiSetupService(client, store);
    expect(await setup.setApiUrl(" http://127.0.0.1:3010/ ", "staff-1")).toBe(true);
    expect(store.state.apiUrl).toBe("http://127.0.0.1:3010");
    expect(paths).toEqual(["http://127.0.0.1:3010/health"]);
    up = false;
    paths.length = 0;
    expect(await setup.status()).toMatchObject({ reachable: false, connected: true, active: false });
    expect(paths).toEqual(["http://127.0.0.1:3010/health"]);
  });

  it("общая сессия кассира с другим проектом: вход по SMS запрещён (не вытеснить её там), «отключить» только выключает оплату", async () => {
    const store = memConfig(session, true);
    const paths: string[] = [];
    const client = new KaspiPosClient(store, async (url) => {
      paths.push(new URL(String(url)).pathname);
      return json(new URL(String(url)).pathname === "/health" ? { status: "ok" } : { active: true });
    });
    const setup = new KaspiSetupService(client, store);
    await expect(setup.requestCode("+7 701 000 00 00")).rejects.toMatchObject({ code: "kaspiSessionShared" });
    await expect(setup.confirmCode("p1", "1234", "staff-1")).rejects.toMatchObject({ code: "kaspiSessionShared" });
    expect(paths).toEqual([]);
    await setup.setEnabled(true, "staff-1");
    expect(await setup.status()).toMatchObject({ enabled: true, connected: true, active: true, shared: true });
    await setup.disconnect("staff-1");
    expect(store.state).toMatchObject({ enabled: false, session });
  });

  it("Kaspi просит пароль — вход не завершён", async () => {
    const client = new KaspiPosClient(memConfig(null), async () => json({ view: { code: "KPEnterLoginPassword" } }));
    await expect(client.verify("p1", "1234")).rejects.toMatchObject({ code: "kaspiUnavailable" });
  });
});

describe("Kaspi: форма оплаты из истории кассы", () => {
  const op = (id: string, source: string, regDate: string, type = 0) => ({ id, type, source, regDate, at: new Date(regDate) });

  it("разбор страницы истории: операции всех дней, время с зоной", () => {
    const ops = parseKaspiHistory({ Data: { DailySets: [{ Operations: [{ Id: 18640761643, OrderRegDate: "2026-11-16T02:27:20.895+05:00", OperationType: 0, SourceType: "LOAN" }] }, { Operations: [{ Id: 2, OrderRegDate: "2026-11-15T10:00:00", OperationType: 1, SourceType: "GOLD" }, { Id: 3 }] }] } });
    expect(ops.map((o) => [o.id, o.type, o.source, o.at?.toISOString()])).toEqual([
      ["18640761643", 0, "LOAN", "2026-11-15T21:27:20.895Z"],
      ["2", 1, "GOLD", "2026-11-15T05:00:00.000Z"],
    ]);
    expect(parseKaspiHistory({ StatusCode: 1 })).toEqual([]);
  });

  it("сегодня и вчера, листает по 10 до нужной даты; возвраты и неизвестные виды — пропускаются; кассир не подключён — пусто", async () => {
    const t = kaspiSetup();
    const page1 = Array.from({ length: 10 }, (_, i) => op(`a${i}`, i === 3 ? "LOAN" : i === 4 ? "BONUS" : "GOLD", `2026-11-16T${String(20 - i).padStart(2, "0")}:00:00+05:00`, i === 5 ? 1 : 0));
    const page2 = [op("b0", "RED", "2026-11-16T09:00:00+05:00")];
    t.kaspi.historyPages = { 2: [page1, page2], 1: [[op("c0", "GOLD", "2026-11-15T09:00:00+05:00")]] };
    const forms = await t.svc.payFormsSince(new Date("2026-11-14T00:00:00Z"));
    expect(forms).toMatchObject({ a0: "Kaspi Gold", a3: "Kaspi Рассрочка", b0: "Kaspi Red", c0: "Kaspi Gold" });
    expect(forms.a4).toBeUndefined();
    expect(forms.a5).toBeUndefined();
    expect(t.kaspi.historyCalls).toEqual([{ period: 2, after: null }, { period: 2, after: page1[9].regDate }, { period: 1, after: null }]);
    t.kaspi.isConnected = false;
    expect(await t.svc.payFormsSince(new Date("2026-11-14T00:00:00Z"))).toEqual({});
  });
});
