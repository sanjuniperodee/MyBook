import { describe, expect, it, vi } from "vitest";
import { SAUDA_CHANGED } from "@/modules/integrations";
import { SaudaApiError } from "@/modules/integrations/sauda/application/api";
import { SaudaInbound } from "@/modules/integrations/sauda/application/inbound";
import { SaudaOrderPay } from "@/modules/integrations/sauda/application/orderpay";
import { ALERT_AFTER_ATTEMPTS, retryDelayMs, SaudaOutbound } from "@/modules/integrations/sauda/application/outbound";
import type { BridgeSettings } from "@/modules/integrations/sauda/application/ports";
import { SaudaProvision } from "@/modules/integrations/sauda/application/provision";
import { asciiKey, RECEIPT_DIGEST_WAITS_MS, SaudaPusher } from "@/modules/integrations/sauda/application/push";
import { SaudaReconcile } from "@/modules/integrations/sauda/application/reconcile";
import { apiBase, parseSettings } from "@/modules/integrations/sauda/application/settings";
import { signSauda } from "@/modules/integrations/sauda/domain/signature";
import { orderCustom, PAST_DUE_SHIFT_MS, type OrderSnapshot, type TaskSnapshot } from "@/modules/integrations/sauda/domain/records";
import { BRIDGE_KEY_ID, deal, FakeSauda, MEMBER_S, MemoryInbound, MemoryLinks, MemoryProvisions, MemoryQueue, MemoryRecords, MemoryWriter, PIPELINE, settings, STAFF_MB, STAGE_MB_NEW, STAGE_MB_PAID, STAGE_S_NEW, STAGE_S_PAID, TAG_PROVISION, uuid } from "./doubles/sauda";

const NOW = new Date("2026-12-17T08:00:00Z");
const silent = { info: () => {}, warn: () => {}, error: () => {} };
const passthrough = <T>(fn: () => Promise<T>) => fn();

function world(over: Partial<BridgeSettings> = {}) {
  const s = settings(over);
  const api = new FakeSauda();
  api.clock = () => NOW;
  const links = new MemoryLinks();
  const log = new MemoryInbound();
  const records = new MemoryRecords();
  const writer = new MemoryWriter(records);
  const read = async () => s;
  const inbound = new SaudaInbound(api, links, log, records, writer, passthrough, read, silent, () => NOW);
  const sleeps: number[] = [];
  const pusher = new SaudaPusher(api, links, records, read, silent, () => NOW, async (ms) => void sleeps.push(ms));
  const store = new MemoryProvisions();
  const sealer = { seal: (v: string) => `sealed:${v}`, open: (v: string) => v.replace(/^sealed:/, "") };
  const provision = new SaudaProvision(api, links, store, inbound, writer, passthrough, sealer, read, silent, () => NOW);
  inbound.provisionByTag = (d) => provision.byTag(d);
  inbound.provisionByPayment = (id) => provision.byPayment(id);
  return { s, api, links, log, records, writer, inbound, pusher, provision, store, sleeps };
}

/** Подписанная доставка Sauda: заголовки как у настоящей (ts — unix-секунды). */
function delivery(secret: string, body: object, at = NOW) {
  const raw = JSON.stringify(body);
  const ts = String(Math.floor(at.getTime() / 1000));
  const headers: Record<string, string> = { "x-sauda-timestamp": ts, "x-sauda-signature": signSauda(secret, ts, raw) };
  return { raw, header: (name: string) => headers[name.toLowerCase()] ?? null };
}

const event = (type: string, data: Record<string, unknown>, actor: { kind: string; id?: string } = { kind: "member", id: MEMBER_S }) => ({
  id: uuid(),
  type,
  schemaVersion: 1,
  entityVersion: null,
  occurredAt: NOW.toISOString(),
  actor,
  data,
});

describe("мост Sauda: фасад", () => {
  it("тип события триггеров — integrations.sauda.changed", () => {
    expect(SAUDA_CHANGED).toBe("integrations.sauda.changed");
  });

  it("настройки: без адреса или ключа мост выключен, адрес приводится к origin", () => {
    const base = { "sauda.enabled": "on", "sauda.baseUrl": "https://sauda.test/api/v1/", "sauda.apiKey": "k", "sauda.apiKeyId": "", "sauda.webhookSecret": "", "sauda.provisionSecret": "", "sauda.source": "", "sauda.members": "", "sauda.mapping": "", "sauda.orderPay": "off", "sauda.reconcileDays": "" };
    const s = parseSettings(base);
    expect(s.enabled).toBe(true);
    expect(s.baseUrl).toBe("https://sauda.test");
    expect(s.source).toBe("mybooks");
    expect(parseSettings({ ...base, "sauda.apiKey": "" }).enabled).toBe(false);
    expect(parseSettings({ ...base, "sauda.enabled": "off" }).enabled).toBe(false);
    expect(apiBase("https://sauda.test")).toBe("https://sauda.test");
  });
});

describe("вебхук Sauda → MyBooks: подпись и атаки", () => {
  it("без подписи — 401 missing", async () => {
    const { inbound } = world();
    const r = await inbound.handle(JSON.stringify(event("deal.updated", { dealId: uuid() })), () => null);
    expect(r).toMatchObject({ status: 401, body: { outcome: "missing" } });
  });

  it("чужой секрет — 401 bad_signature, ничего не записано", async () => {
    const { inbound, writer, log } = world();
    const d = delivery("чужой-секрет", event("deal.updated", { dealId: uuid() }));
    expect((await inbound.handle(d.raw, d.header)).status).toBe(401);
    expect(writer.calls).toEqual([]);
    expect(log.seen.size).toBe(0);
  });

  it("подпись верна, но тело подменено — 401", async () => {
    const { inbound, s } = world();
    const d = delivery(s.webhookSecret, event("deal.updated", { dealId: uuid() }));
    const r = await inbound.handle(d.raw.replace("deal.updated", "deal.lost"), d.header);
    expect(r.body.outcome).toBe("bad_signature");
  });

  it("старая метка времени (повтор перехваченной доставки через 10 минут) — 401 stale", async () => {
    const { inbound, s } = world();
    const d = delivery(s.webhookSecret, event("deal.updated", { dealId: uuid() }), new Date(NOW.getTime() - 600_000));
    expect((await inbound.handle(d.raw, d.header)).body.outcome).toBe("stale");
  });

  it("повтор того же события — один раз применяется, второй — duplicate", async () => {
    const w = world();
    const saudaDeal = await w.api.createDeal({ title: "Сделка", amount: 4_500_000, stageId: STAGE_S_NEW });
    const d = delivery(w.s.webhookSecret, event("deal.created", { dealId: saudaDeal.id }));
    expect((await w.inbound.handle(d.raw, d.header)).body.outcome).toBe("created");
    expect((await w.inbound.handle(d.raw, d.header)).body.outcome).toBe("duplicate");
    expect(w.writer.calls.filter((c) => c === "createDeal")).toHaveLength(1);
  });

  it("эхо: событие от ключа самого моста не применяется", async () => {
    const w = world();
    const saudaDeal = await w.api.createDeal({ title: "Сделка", amount: 100, stageId: STAGE_S_NEW });
    const d = delivery(w.s.webhookSecret, event("deal.created", { dealId: saudaDeal.id }, { kind: "api_key", id: BRIDGE_KEY_ID }));
    expect((await w.inbound.handle(d.raw, d.header)).body.outcome).toBe("echo");
    expect(w.writer.calls).toEqual([]);
  });

  it("событие от другого ключа API — не эхо", async () => {
    const w = world();
    const saudaDeal = await w.api.createDeal({ title: "Сделка", amount: 100, stageId: STAGE_S_NEW });
    const d = delivery(w.s.webhookSecret, event("deal.created", { dealId: saudaDeal.id }, { kind: "api_key", id: uuid() }));
    expect((await w.inbound.handle(d.raw, d.header)).body.outcome).toBe("created");
  });

  it("мост выключен — подписанное событие принимается без применения", async () => {
    const w = world({ enabled: false });
    const d = delivery(w.s.webhookSecret, event("deal.created", { dealId: uuid() }));
    expect((await w.inbound.handle(d.raw, d.header)).body.outcome).toBe("disabled");
    expect(w.writer.calls).toEqual([]);
  });

  it("сбой применения — 500 и отметка снята: повтор доставки обработает событие", async () => {
    const w = world();
    const saudaDeal = await w.api.createDeal({ title: "Сделка", amount: 100, stageId: STAGE_S_NEW });
    const spy = vi.spyOn(w.writer, "createDeal").mockRejectedValueOnce(new Error("база недоступна"));
    const d = delivery(w.s.webhookSecret, event("deal.created", { dealId: saudaDeal.id }));
    expect((await w.inbound.handle(d.raw, d.header)).status).toBe(500);
    expect((await w.inbound.handle(d.raw, d.header)).body.outcome).toBe("created");
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

describe("вебхук Sauda → MyBooks: сделки и конфликт правок", () => {
  async function linkedDeal(w: ReturnType<typeof world>, mybooksUpdatedAt: Date) {
    const mine = deal({ updatedAt: mybooksUpdatedAt });
    w.records.deals.set(mine.id, mine);
    const theirs = await w.api.createDeal({ title: mine.title, amount: 4_500_000, stageId: STAGE_S_NEW, ownerMemberId: MEMBER_S });
    await w.links.save({ entity: "deal", mybooksId: mine.id, saudaId: theirs.id, origin: "mybooks", originVersion: theirs.version });
    return { mine, theirs };
  }

  it("новая сделка Sauda — зеркало в MyBooks, пара origin=sauda и внешний id в Sauda", async () => {
    const w = world();
    const contact = await w.api.createContact({ name: "Тест Клиентов", phones: [{ phone: "+77010000009", isPrimary: true }] });
    const theirs = await w.api.createDeal({ title: "Из WhatsApp", amount: 3_900_000, stageId: STAGE_S_PAID, ownerMemberId: MEMBER_S, contactId: contact.id });
    expect(await w.inbound.deal(theirs.id, w.s)).toBe("created");
    const link = await w.links.bySauda("deal", theirs.id);
    expect(link?.origin).toBe("sauda");
    const mine = w.records.deals.get(link!.mybooksId)!;
    expect(mine).toMatchObject({ stageId: STAGE_MB_PAID, amount: 39_000, assigneeId: STAFF_MB, contactPhone: "+77010000009" });
    expect(w.api.refs.get(`deals|mybooks|${mine.id}`)).toBe(theirs.id);
  });

  it("новая сделка Sauda того же чата, что открытая сделка MyBooks, — связываем её, второй сделки нет", async () => {
    const w = world();
    const mine = deal({ contactPhone: "8 701 000 00 09" });
    w.records.deals.set(mine.id, mine);
    const contact = await w.api.createContact({ name: "Нурай", phones: [{ phone: "+77010000009", isPrimary: true }] });
    const theirs = await w.api.createDeal({ title: "Заявка из WhatsApp", amount: 0, stageId: STAGE_S_NEW, contactId: contact.id });
    expect(await w.inbound.deal(theirs.id, w.s)).toBe("created");
    expect(w.writer.calls).not.toContain("createDeal");
    expect((await w.links.bySauda("deal", theirs.id))?.mybooksId).toBe(mine.id);
    expect(w.api.refs.get(`deals|mybooks|${mine.id}`)).toBe(theirs.id);
  });

  it("открытая сделка MyBooks уже связана с другой сделкой Sauda — заводим зеркало, чужую пару не трогаем", async () => {
    const w = world();
    const mine = deal({ contactPhone: "77010000009" });
    w.records.deals.set(mine.id, mine);
    w.api.refs.set(`deals|mybooks|${mine.id}`, uuid());
    const contact = await w.api.createContact({ name: "Нурай", phones: [{ phone: "+77010000009", isPrimary: true }] });
    const theirs = await w.api.createDeal({ title: "Вторая книга", amount: 0, stageId: STAGE_S_NEW, contactId: contact.id });
    expect(await w.inbound.deal(theirs.id, w.s)).toBe("created");
    expect(w.writer.calls).toContain("createDeal");
    expect((await w.links.bySauda("deal", theirs.id))?.mybooksId).not.toBe(mine.id);
  });

  it("заявка из чата Sauda без сделки MyBooks — не зеркалится (MyBooks заведёт свою и свяжет), с открытой — связывается", async () => {
    const w = world();
    const contact = await w.api.createContact({ name: "Нурай", phones: [{ phone: "+77010000009", isPrimary: true }] });
    const theirs = await w.api.createDeal({ title: "Заявка из WhatsApp", amount: 0, stageId: STAGE_S_NEW, contactId: contact.id, createdByKind: "channel" });
    expect(await w.inbound.deal(theirs.id, w.s)).toBe("awaits_mybooks");
    expect(w.writer.calls).toEqual([]);
    const mine = deal({ contactPhone: "77010000009" });
    w.records.deals.set(mine.id, mine);
    expect(await w.inbound.deal(theirs.id, w.s)).toBe("linked");
    expect((await w.links.bySauda("deal", theirs.id))?.mybooksId).toBe(mine.id);
    expect(w.writer.calls).toEqual([]);
  });

  it("сделка другой воронки Sauda не зеркалится", async () => {
    const w = world();
    const theirs = await w.api.createDeal({ title: "Чужая", amount: 1, stageId: STAGE_S_NEW });
    w.api.deals.get(theirs.id)!.pipelineId = uuid();
    expect(await w.inbound.deal(theirs.id, w.s)).toBe("other_pipeline");
    expect(w.writer.calls).toEqual([]);
  });

  it("конфликт: правка MyBooks позже правки Sauda — побеждает MyBooks, этап не трогаем", async () => {
    const w = world();
    const { mine, theirs } = await linkedDeal(w, new Date(NOW.getTime() + 60_000));
    await w.api.moveDeal(theirs.id, { stageId: STAGE_S_PAID });
    expect(await w.inbound.deal(theirs.id, w.s)).toBe("mybooks_newer");
    expect(w.records.deals.get(mine.id)!.stageId).toBe(STAGE_MB_NEW);
  });

  it("конфликт: правка Sauda позже — этап, сумма и ответственный применяются", async () => {
    const w = world();
    const { mine, theirs } = await linkedDeal(w, new Date(NOW.getTime() - 60_000));
    await w.api.moveDeal(theirs.id, { stageId: STAGE_S_PAID });
    await w.api.updateDeal(theirs.id, w.api.deals.get(theirs.id)!.version, { amount: 5_000_000 });
    expect(await w.inbound.deal(theirs.id, w.s)).toBe("applied");
    expect(w.records.deals.get(mine.id)).toMatchObject({ stageId: STAGE_MB_PAID, amount: 50_000 });
    expect((await w.links.get("deal", mine.id))!.originVersion).toBe(w.api.deals.get(theirs.id)!.version);
  });

  it("устаревшая доставка (версия уже видена) — stale", async () => {
    const w = world();
    const { theirs } = await linkedDeal(w, new Date(NOW.getTime() - 60_000));
    expect(await w.inbound.deal(theirs.id, w.s)).toBe("stale");
  });

  it("участник Sauda без пары в MyBooks — ответственного не снимаем", async () => {
    const w = world();
    const { mine, theirs } = await linkedDeal(w, new Date(NOW.getTime() - 60_000));
    await w.api.assignDeal(theirs.id, uuid());
    await w.inbound.deal(theirs.id, w.s);
    expect(w.records.deals.get(mine.id)!.assigneeId).toBe(STAFF_MB);
  });
});

describe("вебхук Sauda → MyBooks: деньги рождаются в одном месте", () => {
  async function paidDeal(w: ReturnType<typeof world>) {
    const mine = deal();
    w.records.deals.set(mine.id, mine);
    const theirs = await w.api.createDeal({ title: mine.title, amount: 4_500_000 });
    await w.links.save({ entity: "deal", mybooksId: mine.id, saudaId: theirs.id, origin: "mybooks", originVersion: 1 });
    return { mine, theirs };
  }

  it("платёж Sauda по сделке — платёж MyBooks в тенге с формой оплаты; повтор с другим id события — не второй платёж", async () => {
    const w = world();
    const { theirs } = await paidDeal(w);
    const paymentId = uuid();
    const data = { paymentId, dealId: theirs.id, amount: 2_000_000, payForm: "kaspi_gold", currency: "KZT" };
    for (const e of [event("payment.received", data), event("payment.received", data)]) {
      const d = delivery(w.s.webhookSecret, e);
      await w.inbound.handle(d.raw, d.header);
    }
    expect(w.writer.calls.filter((c) => c.startsWith("recordDealPayment"))).toEqual(["recordDealPayment 20000 Kaspi Gold"]);
    expect((await w.links.bySauda("payment", paymentId))?.origin).toBe("sauda");
  });

  it("платёж, родившийся в MyBooks, из Sauda обратно не записывается", async () => {
    const w = world();
    const { theirs } = await paidDeal(w);
    const paymentId = uuid();
    await w.links.save({ entity: "payment", mybooksId: uuid(), saudaId: paymentId, origin: "mybooks", originVersion: null });
    const r = await w.inbound.apply(event("payment.received", { paymentId, dealId: theirs.id, amount: 100 }) as never, w.s);
    expect(r).toBe("mybooks_born");
    expect(w.writer.calls).toEqual([]);
  });

  it("оплата заказа счётом Sauda подтверждает попытку ext:<счёт> на странице MyBooks", async () => {
    const w = world();
    const orderId = uuid();
    const saudaOrder = uuid();
    const invoiceId = uuid();
    await w.links.save({ entity: "order", mybooksId: orderId, saudaId: saudaOrder, origin: "mybooks", originVersion: 1 });
    w.writer.knownExternal.add(`ext:${invoiceId}`);
    const r = await w.inbound.apply({ ...event("payment.received", { paymentId: uuid(), orderId: saudaOrder, invoiceId, amount: 1_500_000 }), occurredAt: NOW } as never, w.s);
    expect(r).toBe("order_paid");
    expect(w.writer.paidExternal.has(`ext:${invoiceId}`)).toBe(true);
  });

  it("счёт Sauda на заказ MyBooks, выставленный не со страницы MyBooks, — в сделку не пишется", async () => {
    const w = world();
    const saudaOrder = uuid();
    await w.links.save({ entity: "order", mybooksId: uuid(), saudaId: saudaOrder, origin: "mybooks", originVersion: 1 });
    const r = await w.inbound.apply({ ...event("payment.received", { paymentId: uuid(), orderId: saudaOrder, dealId: uuid(), invoiceId: uuid(), amount: 1_500_000 }), occurredAt: NOW } as never, w.s);
    expect(r).toBe("order_invoice_unknown");
    expect(w.writer.calls.filter((c) => c.startsWith("recordDealPayment"))).toEqual([]);
  });

  it("сертификат, оплаченный счётом Sauda на заказ продажи (пары с заказом MyBooks нет), — подтверждается, в сделку не пишется", async () => {
    const w = world();
    const invoiceId = uuid();
    w.writer.knownExternal.add(`ext:${invoiceId}`);
    const r = await w.inbound.apply({ ...event("payment.received", { paymentId: uuid(), orderId: uuid(), invoiceId, amount: 2_000_000 }), occurredAt: NOW } as never, w.s);
    expect(r).toBe("order_paid");
    expect(w.writer.paidExternal.has(`ext:${invoiceId}`)).toBe(true);
    expect(w.writer.calls.filter((c) => c.startsWith("recordDealPayment"))).toEqual([]);
  });

  it("счёт из чата, оплаченный счётом Sauda на сделку: подтверждает счёт MyBooks, платёж сделки — один, в паре с Sauda", async () => {
    const w = world();
    const invoiceId = uuid();
    const paymentId = uuid();
    const theirs = await w.api.createDeal({ title: "Сделка", amount: 2_000_000, stageId: STAGE_S_NEW });
    await w.links.save({ entity: "deal", mybooksId: uuid(), saudaId: theirs.id, origin: "mybooks", originVersion: 1 });
    w.writer.knownExternal.add(`ext:${invoiceId}`);
    // Как счёт из чата MyBooks: подтверждение записало платёж сделки с операцией ext:<счёт>.
    const mine = uuid();
    w.records.payments.set(mine, { id: mine, table: "deal", dealId: uuid(), orderId: null, clientId: null, amount: 20_000, kind: "prepayment", method: "kaspi", payForm: null, paidAt: NOW, note: "", receiptId: null, voided: false, externalRef: `ext:${invoiceId}` });
    const r = await w.inbound.apply({ ...event("payment.received", { paymentId, dealId: theirs.id, invoiceId, amount: 2_000_000 }), occurredAt: NOW } as never, w.s);
    expect(r).toBe("order_paid");
    expect(w.writer.calls.filter((c) => c.startsWith("recordDealPayment"))).toEqual([]);
    expect((await w.links.bySauda("payment", paymentId))?.mybooksId).toBe(mine);
  });


  it("отмена платежа Sauda убирает платёж, пришедший из Sauda", async () => {
    const w = world();
    const paymentId = uuid();
    const mineId = uuid();
    await w.links.save({ entity: "payment", mybooksId: mineId, saudaId: paymentId, origin: "sauda", originVersion: null });
    expect(await w.inbound.apply(event("payment.voided", { paymentId }) as never, w.s)).toBe("removed");
    expect(w.writer.calls).toEqual(["removeDealPayment"]);
  });
});

describe("сценарий 1: provision", () => {
  async function paidSaudaDeal(w: ReturnType<typeof world>, custom: Record<string, unknown> = { agreed_plan: "premium", batch_size: 2 }) {
    const contact = await w.api.createContact({ name: "Тест Клиентов", phones: [{ phone: "+77010000007", isPrimary: true }], language: "kk" });
    return w.api.createDeal({ title: "Предоплата", amount: 4_500_000, stageId: STAGE_S_PAID, ownerMemberId: MEMBER_S, contactId: contact.id, custom });
  }

  it("чужая подпись — 401, клиент не заводится", async () => {
    const w = world();
    const d = await paidSaudaDeal(w);
    const req = delivery("чужой", { dealId: d.id });
    expect((await w.provision.handle(req.raw, req.header)).status).toBe(401);
    expect(w.writer.calls).toEqual([]);
  });

  it("идемпотентно: повтор шага сценария — тот же клиент, те же права и та же ссылка", async () => {
    const w = world();
    const d = await paidSaudaDeal(w);
    const first = await w.provision.handle(...(Object.values(delivery(w.s.provisionSecret, { dealId: d.id })) as [string, (n: string) => string | null]));
    const second = await w.provision.handle(...(Object.values(delivery(w.s.provisionSecret, { dealId: d.id })) as [string, (n: string) => string | null]));
    expect(first.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(first.body).toMatchObject({ clientUrl: "https://mybooks.test/books" });
    expect(w.writer.calls.filter((c) => c === "createClient")).toHaveLength(1);
    expect(w.writer.calls.filter((c) => c === "accessLink")).toHaveLength(1);
    expect([...w.writer.rights.values()]).toEqual([2]);
    const row = [...w.store.rows.values()][0];
    expect(row.accessLinkEnc).toMatch(/^sealed:/);
    expect(row).toMatchObject({ locale: "kk", rights: { plan: "premium", books: 2, issued: 2 } });
  });

  it("кабинет и разовая ссылка — в свои поля сделки Sauda до ответа; прочие поля целы, повтор без правки, 409 — повтор", async () => {
    const w = world();
    const d = await paidSaudaDeal(w);
    w.api.dealConflicts = 1;
    const r = await w.provision.provision(d.id);
    const body = r.body as { clientUrl: string; accessLink: string };
    expect(w.api.deals.get(d.id)!.custom).toMatchObject({ agreed_plan: "premium", batch_size: 2, cabinet_url: body.clientUrl, cabinet_access_link: body.accessLink });
    const patches = w.api.calls.filter((c) => c === "updateDeal").length;
    await w.provision.provision(d.id);
    expect(w.api.calls.filter((c) => c === "updateDeal")).toHaveLength(patches);
  });

  it("тег «завести кабинет» (сценарий Sauda): доступ выдан, поля в сделке, тег снят — и при событии со старой версией", async () => {
    const w = world();
    const d = await paidSaudaDeal(w);
    const sync = delivery(w.s.webhookSecret, event("deal.updated", { dealId: d.id }));
    expect((await w.inbound.handle(sync.raw, sync.header)).body.outcome).toBe("created");
    w.api.deals.get(d.id)!.tagIds = [TAG_PROVISION]; // тег версию не меняет
    const tagged = delivery(w.s.webhookSecret, event("deal.updated", { dealId: d.id, changedFields: ["tagIds"] }));
    expect((await w.inbound.handle(tagged.raw, tagged.header)).body.outcome).toBe("stale+provisioned");
    const after = w.api.deals.get(d.id)!;
    expect(after.tagIds).toEqual([]);
    expect(after.custom).toMatchObject({ cabinet_url: "https://mybooks.test/books" });
    expect([...w.writer.rights.values()]).toEqual([2]);
    expect(w.api.dealNotes).toEqual([]);
  });

  it("первая оплата в Sauda по заявке без пары: пара, платёж в MyBooks, кабинет и поля; доплата кабинет не трогает", async () => {
    const w = world();
    const d = await paidSaudaDeal(w);
    w.api.deals.get(d.id)!.createdByKind = "channel";
    const pay = (amount: number) => delivery(w.s.webhookSecret, event("payment.received", { paymentId: uuid(), dealId: d.id, amount, payForm: "kaspi_gold", currency: "KZT" }));
    const first = pay(1_000_000);
    expect((await w.inbound.handle(first.raw, first.header)).body.outcome).toBe("recorded+provisioned");
    expect(w.api.deals.get(d.id)!.custom).toMatchObject({ cabinet_url: "https://mybooks.test/books" });
    expect([...w.writer.rights.values()]).toEqual([2]);
    const second = pay(3_500_000);
    expect((await w.inbound.handle(second.raw, second.header)).body.outcome).toBe("recorded");
    expect(w.writer.calls.filter((c) => c.startsWith("recordDealPayment"))).toHaveLength(2);
    expect([...w.writer.rights.values()]).toEqual([2]);
  });

  it("счёт сделки, выставленный в Sauda менеджером, — платёж пишется в сделку MyBooks как раньше", async () => {
    const w = world();
    const d = await paidSaudaDeal(w);
    const p = delivery(w.s.webhookSecret, event("payment.received", { paymentId: uuid(), dealId: d.id, invoiceId: uuid(), amount: 1_000_000, payForm: "kaspi_gold", currency: "KZT" }));
    expect((await w.inbound.handle(p.raw, p.header)).body.outcome).toMatch(/^recorded/);
    expect(w.writer.calls.filter((c) => c.startsWith("recordDealPayment"))).toHaveLength(1);
    expect(w.writer.calls.some((c) => c.startsWith("orderPaid"))).toBe(false);
  });

  it("первая оплата, но тарифа нет: платёж записан, заметка менеджеру, прав нет", async () => {
    const w = world();
    const d = await paidSaudaDeal(w, {});
    const p = delivery(w.s.webhookSecret, event("payment.received", { paymentId: uuid(), dealId: d.id, amount: 1_000_000, payForm: "kaspi_gold", currency: "KZT" }));
    expect((await w.inbound.handle(p.raw, p.header)).body.outcome).toBe("recorded+provision_no_plan");
    expect(w.api.dealNotes).toHaveLength(1);
    expect(w.writer.rights.size).toBe(0);
  });

  it("тег, но тарифа нет: заметка менеджеру в сделке, тег снят, прав нет", async () => {
    const w = world();
    const d = await paidSaudaDeal(w, {});
    w.api.deals.get(d.id)!.tagIds = [TAG_PROVISION];
    const tagged = delivery(w.s.webhookSecret, event("deal.updated", { dealId: d.id }));
    expect((await w.inbound.handle(tagged.raw, tagged.header)).body.outcome).toBe("created+provision_no_plan");
    expect(w.api.deals.get(d.id)!.tagIds).toEqual([]);
    expect(w.api.dealNotes).toEqual([{ dealId: d.id, body: expect.stringContaining("не выбран тариф") }]);
    expect(w.writer.rights.size).toBe(0);
  });

  it("тег при сбое Sauda: вебхук 500, тег остаётся — Sauda повторит доставку", async () => {
    const w = world();
    const d = await paidSaudaDeal(w);
    w.api.deals.get(d.id)!.tagIds = [TAG_PROVISION];
    w.api.getContact = async () => {
      throw new SaudaApiError(503, "http.503", "недоступна");
    };
    const tagged = delivery(w.s.webhookSecret, event("deal.updated", { dealId: d.id }));
    expect((await w.inbound.handle(tagged.raw, tagged.header)).status).toBe(500);
    expect(w.api.deals.get(d.id)!.tagIds).toEqual([TAG_PROVISION]);
  });

  it("ссылка истекает — новая ссылка, права не выдаются повторно", async () => {
    const w = world();
    const d = await paidSaudaDeal(w);
    await w.provision.provision(d.id);
    const row = [...w.store.rows.values()][0];
    row.accessExpiresAt = new Date(NOW.getTime() + 10 * 60_000);
    await w.provision.provision(d.id);
    expect(w.writer.calls.filter((c) => c === "accessLink")).toHaveLength(2);
    expect([...w.writer.rights.values()]).toEqual([2]);
  });

  it("клиент с этим номером уже есть — без нового аккаунта", async () => {
    const w = world();
    w.writer.clients.push({ id: uuid(), name: "Есть", phone: "77010000007", locale: "ru" });
    const d = await paidSaudaDeal(w);
    expect((await w.provision.provision(d.id)).status).toBe(200);
    expect(w.writer.calls).not.toContain("createClient");
  });

  it("два аккаунта с номером — 409, решает менеджер", async () => {
    const w = world();
    w.writer.clients.push({ id: uuid(), name: "Один", phone: "77010000007", locale: "ru" }, { id: uuid(), name: "Два", phone: "77010000007", locale: "ru" });
    const d = await paidSaudaDeal(w);
    expect(await w.provision.provision(d.id)).toEqual({ status: 409, body: { error: "several_accounts" } });
  });

  it("номер — другой телефон уже существующего клиента: 409, нового аккаунта нет", async () => {
    const w = world();
    w.writer.otherPhones.set("77010000007", [uuid()]);
    const d = await paidSaudaDeal(w);
    expect(await w.provision.provision(d.id)).toEqual({ status: 409, body: { error: "phone_on_other_account" } });
    expect(w.writer.calls).not.toContain("createClient");
  });

  it("тариф не указан в сделке — 422, прав и доступа нет", async () => {
    const w = world();
    const d = await paidSaudaDeal(w, {});
    expect((await w.provision.provision(d.id)).status).toBe(422);
    expect(w.writer.calls).toEqual([]);
  });
});

describe("MyBooks → Sauda: отправка по состоянию", () => {
  const item = (entity: "deal" | "payment", mybooksId: string, changedAt = NOW) => ({ entity, mybooksId, op: "upsert" as const, eventId: uuid(), changedAt, attempts: 0 });

  it("новая сделка: контакт по номеру без внешнего id, сделка с внешним id mybooks; повтор без правок — без PATCH", async () => {
    const w = world();
    const mine = deal();
    w.records.deals.set(mine.id, mine);
    expect(await w.pusher.push(item("deal", mine.id))).toBe("sent");
    const saudaId = w.api.refs.get(`deals|mybooks|${mine.id}`);
    expect(saudaId).toBeTruthy();
    expect([...w.api.refs.keys()].some((k) => k.startsWith("contacts|"))).toBe(false);
    expect(w.api.deals.get(saudaId!)).toMatchObject({ amount: 4_500_000, stageId: STAGE_S_NEW, pipelineId: PIPELINE, ownerMemberId: MEMBER_S });
    w.api.calls = [];
    await w.pusher.push(item("deal", mine.id, new Date(NOW.getTime() + 1000)));
    expect(w.api.calls.filter((c) => c === "updateDeal" || c === "createDeal")).toEqual([]);
  });

  it("сделка MyBooks по чату, который Sauda уже завела: контакт и открытая сделка Sauda находятся по номеру, новых нет", async () => {
    const w = world();
    const contact = await w.api.createContact({ name: "Нурай", phones: [{ phone: "+77010000001", isPrimary: true }] });
    const theirs = await w.api.createDeal({ title: "Заявка из WhatsApp", amount: 0, stageId: STAGE_S_NEW, contactId: contact.id });
    const mine = deal();
    w.records.deals.set(mine.id, mine);
    w.api.calls = [];
    expect(await w.pusher.push(item("deal", mine.id))).toBe("sent");
    expect(w.api.calls).not.toContain("createContact");
    expect(w.api.calls).not.toContain("createDeal");
    expect(w.api.refs.get(`deals|mybooks|${mine.id}`)).toBe(theirs.id);
    expect(w.api.deals.get(theirs.id)).toMatchObject({ amount: 4_500_000, ownerMemberId: MEMBER_S });
  });

  it("открытая сделка Sauda уже связана с другой сделкой MyBooks — заводим новую", async () => {
    const w = world();
    const contact = await w.api.createContact({ name: "Нурай", phones: [{ phone: "+77010000001", isPrimary: true }] });
    const theirs = await w.api.createDeal({ title: "Первая книга", amount: 0, stageId: STAGE_S_NEW, contactId: contact.id });
    w.api.refs.set(`deals|mybooks|${uuid()}`, theirs.id);
    const mine = deal();
    w.records.deals.set(mine.id, mine);
    expect(await w.pusher.push(item("deal", mine.id))).toBe("sent");
    expect(w.api.calls).toContain("createDeal");
    expect(w.api.refs.get(`deals|mybooks|${mine.id}`)).not.toBe(theirs.id);
  });

  it("второй логин того же человека: контакт Sauda по номеру уже связан — сделка идёт на него, второго контакта нет", async () => {
    const w = world();
    const first = { id: uuid(), name: "Нурай", phone: "77010000001", extraPhones: [], email: null, locale: "ru", managerId: null, deleted: false, updatedAt: NOW };
    const second = { ...first, id: uuid(), name: "Нурай 2" };
    w.records.contacts.set(first.id, first);
    w.records.contacts.set(second.id, second);
    const one = deal({ clientId: first.id });
    const two = deal({ clientId: second.id });
    w.records.deals.set(one.id, one);
    w.records.deals.set(two.id, two);
    expect(await w.pusher.push(item("deal", one.id))).toBe("sent");
    await w.api.moveDeal(w.api.refs.get(`deals|mybooks|${one.id}`)!, { stageId: STAGE_S_PAID });
    w.api.deals.get(w.api.refs.get(`deals|mybooks|${one.id}`)!)!.closedAt = NOW.toISOString();
    expect(await w.pusher.push(item("deal", two.id))).toBe("sent");
    expect(w.api.calls.filter((c) => c === "createContact")).toHaveLength(1);
    const contactId = w.api.refs.get(`contacts|mybooks|${first.id}`);
    expect(w.api.deals.get(w.api.refs.get(`deals|mybooks|${two.id}`)!)!.contacts?.[0]?.contactId).toBe(contactId);
  });

  it("409 при правке: перечитываем и повторяем с новой версией", async () => {
    const w = world();
    const mine = deal();
    w.records.deals.set(mine.id, mine);
    await w.pusher.push(item("deal", mine.id));
    mine.amount = 52_000;
    w.api.dealConflicts = 1;
    await w.pusher.push(item("deal", mine.id, new Date(NOW.getTime() + 1000)));
    const saudaId = w.api.refs.get(`deals|mybooks|${mine.id}`)!;
    expect(w.api.calls.filter((c) => c === "updateDeal")).toHaveLength(2);
    expect(w.api.deals.get(saudaId)!.amount).toBe(5_200_000);
  });

  it("правка Sauda позже правки MyBooks — MyBooks не перезаписывает", async () => {
    const w = world();
    const mine = deal();
    w.records.deals.set(mine.id, mine);
    await w.pusher.push(item("deal", mine.id));
    mine.amount = 1;
    w.api.calls = [];
    await w.pusher.push(item("deal", mine.id, new Date(NOW.getTime() - 60_000)));
    expect(w.api.calls).not.toContain("updateDeal");
  });

  it("платёж, пришедший из Sauda (пара origin=sauda), обратно не отправляется", async () => {
    const w = world();
    const id = uuid();
    await w.links.save({ entity: "payment", mybooksId: id, saudaId: uuid(), origin: "sauda", originVersion: null });
    expect(await w.pusher.push(item("payment", id))).toBe("unchanged");
    expect(w.api.calls).toEqual([]);
  });

  it("оплата заказа счётом Sauda (операция ext:…) — не отправляется как ручной платёж", async () => {
    const w = world();
    const id = uuid();
    w.records.payments.set(id, { id, table: "order", dealId: null, orderId: uuid(), clientId: null, amount: 15_000, kind: "payment", method: "kaspi", payForm: null, paidAt: NOW, note: "", receiptId: null, voided: false, externalRef: `ext:${uuid()}` });
    expect(await w.pusher.push(item("payment", id))).toBe("skipped");
    expect(w.api.calls).not.toContain("createManualPayment");
  });
});

describe("очередь отправки: повторы до успеха", () => {
  it("пауза растёт вдвое и упирается в час", () => {
    expect(retryDelayMs(1)).toBe(30_000);
    expect(retryDelayMs(2)).toBe(60_000);
    expect(retryDelayMs(30)).toBe(3_600_000);
  });

  it("временная ошибка — повтор позже; после пяти неудач — сбой для «Мониторинга»", async () => {
    const queue = new MemoryQueue();
    let now = NOW;
    const pusher = { push: async () => Promise.reject(new SaudaApiError(503, "common.unavailable", "Sauda недоступна")) } as unknown as SaudaPusher;
    const out = new SaudaOutbound(queue, pusher, async () => settings(), silent, () => now);
    await out.onChanged({ type: SAUDA_CHANGED, id: uuid(), occurredAt: NOW, payload: { entity: "deal", id: uuid(), op: "upsert" } } as never);
    for (let i = 1; i <= ALERT_AFTER_ATTEMPTS; i++) {
      const r = await out.drain();
      expect(r!.failed).toBe(1);
      expect(r!.stuck.length).toBe(i >= ALERT_AFTER_ATTEMPTS ? 1 : 0);
      expect(queue.items[0].availableAt.getTime()).toBe(now.getTime() + retryDelayMs(i));
      now = queue.items[0].availableAt;
    }
    expect(queue.items[0].attempts).toBe(ALERT_AFTER_ATTEMPTS);
  });

  it("мост выключен — события не ставятся в очередь", async () => {
    const queue = new MemoryQueue();
    const out = new SaudaOutbound(queue, {} as SaudaPusher, async () => settings({ enabled: false }), silent);
    await out.onChanged({ type: SAUDA_CHANGED, id: uuid(), occurredAt: NOW, payload: { entity: "deal", id: uuid(), op: "upsert" } } as never);
    expect(queue.items).toEqual([]);
  });
});

describe("сценарий 2: постоплата заказа счётом Sauda", () => {
  const order = (over: Partial<OrderSnapshot> = {}): OrderSnapshot => ({ id: uuid(), number: 7, userId: uuid(), dealId: null, plan: "standard", planName: "standard", quantity: 1, itemsAmount: 30_000, discountAmount: 0, deliveryAmount: 0, addons: [], addonsAmount: 0, prepaidAmount: 15_000, amount: 15_000, status: "pending_payment", trackingNumber: null, contactName: "Тест", contactPhone: "77010000003", deliveryMethod: null, city: null, address: null, desiredDate: null, assigneeId: null, updatedAt: NOW, ...over });

  it("заказ со своими полями: создан с ними, чужие поля Sauda целы, повтор без правок — без PATCH (Sauda отдаёт их полем custom)", async () => {
    const w = world({ mapping: { ...settings().mapping, orderCustomFields: true } });
    const o = order({ trackingNumber: "TRK-0002", city: "Алматы" });
    w.records.contacts.set(o.userId, { id: o.userId, name: "Тест", phone: "77010000003", extraPhones: [], email: null, locale: "ru", managerId: null, deleted: false, updatedAt: NOW });
    w.records.orders.set(o.id, o);
    const run = () => w.pusher.push({ entity: "order", mybooksId: o.id, op: "upsert", eventId: uuid(), changedAt: NOW, attempts: 0 });
    expect(await run()).toBe("sent");
    const saudaId = w.api.refs.get(`orders|mybooks|${o.id}`)!;
    w.api.orders.get(saudaId)!.custom!.gift_note = "из выгрузки";
    await run();
    expect(w.api.calls.filter((c) => c === "updateOrder")).toEqual([]);
    expect(w.api.orders.get(saudaId)!.custom).toMatchObject({ recipient_name: "Тест", city: "Алматы", track: "TRK-0002", gift_note: "из выгрузки" });
  });

  it("счёт на заказ Sauda (остаток, в тиынах) — клиенту страница счёта Sauda, без попытки по ключу API; префикс ext:", async () => {
    const api = new FakeSauda();
    const records = new MemoryRecords();
    const o = order();
    records.orders.set(o.id, o);
    const pusher = { ensureOrder: async () => "sauda-order-1", markOrderPaid: async () => undefined } as unknown as SaudaPusher;
    const pay = new SaudaOrderPay(api, pusher, records, async () => settings());
    expect(await pay.active()).toBe(true);
    const view = await pay.issue({ sale: { kind: "order", orderId: o.id }, amount: 15_000, method: "qr", phone: null });
    const inv = [...api.invoices.values()][0];
    expect(inv).toMatchObject({ target: { type: "order", id: "sauda-order-1" }, purpose: "remainder", amount: 1_500_000 });
    expect(view).toMatchObject({ externalId: `ext:${inv.id}`, status: "pending", amount: 15_000, checkoutUrl: "https://app.sauda.test/pay/token-1", qrToken: null });
    expect(api.lastInvoiceBody).toMatchObject({ allowedMethods: ["kaspi_qr", "kaspi_phone"], origin: "automation" });
    expect(api.calls).not.toContain("createAttempt kaspi_qr");
    inv.status = "paid";
    expect((await pay.details(view.externalId))?.status).toBe("paid");
    expect(await pay.details("kaspi-operation-1")).toBeNull();
  });

  it("сертификат без аккаунта покупателя: контакт по номеру, заказ продажи с одной позицией «ждёт оплаты», счёт на него; повтор — тот же заказ", async () => {
    const w = world();
    const pay = new SaudaOrderPay(w.api, w.pusher, w.records, async () => w.s);
    const giftId = uuid();
    const sale = { kind: "gift" as const, id: giftId, number: 12, buyer: { userId: null, phone: "87010000044", name: "Покупатель" } };
    const view = await pay.issue({ sale, amount: 20_000, method: "qr", phone: null });
    const orderId = w.api.refs.get(`orders|mybooks|gift:${giftId}`)!;
    const order = w.api.orders.get(orderId)!;
    expect(order.items).toEqual([{ name: "Подарочный сертификат MyBooks G12", price: 2_000_000, quantity: 1 }]);
    expect(w.api.statuses.find((x) => x.id === order.statusId)?.code).toBe(w.s.mapping.orderStatuses.pending_payment);
    expect(w.api.contacts.get(order.contactId!)?.phones[0].value).toBe("+77010000044");
    const inv = [...w.api.invoices.values()][0];
    expect(inv).toMatchObject({ target: { type: "order", id: orderId }, purpose: "full", amount: 2_000_000 });
    expect(view.externalId).toBe(`ext:${inv.id}`);
    await pay.issue({ sale, amount: 20_000, method: "qr", phone: null });
    expect(w.api.calls.filter((c) => c === "createOrder")).toHaveLength(1);
    expect(w.api.calls.filter((c) => c === "createContact")).toHaveLength(1);
    // Оплачен: заказ продажи — в «оплачен», иначе сверка увидит в Sauda вечно ждущий заказ.
    inv.status = "paid";
    expect((await pay.details(view.externalId))?.status).toBe("paid");
    expect(w.api.statuses.find((x) => x.id === w.api.orders.get(orderId)!.statusId)?.code).toBe(w.s.mapping.orderStatuses.paid);
  });

  it("пакет ИИ: покупатель — клиент MyBooks, его контакт; название позиции — пакет и номер", async () => {
    const w = world();
    const pay = new SaudaOrderPay(w.api, w.pusher, w.records, async () => w.s);
    const userId = uuid();
    w.records.contacts.set(userId, { id: userId, name: "Клиент", phone: "77010000055", extraPhones: [], email: null, locale: "ru", managerId: null, deleted: false, updatedAt: NOW });
    await pay.issue({ sale: { kind: "ai_pack", id: uuid(), number: 3, buyer: { userId, phone: null, name: "" } }, amount: 2_990, method: "invoice", phone: "77010000055" });
    const order = [...w.api.orders.values()][0];
    expect(order.items[0].name).toBe("Пакет запросов ИИ-дизайнера MyBooks A3");
    expect(order.contactId).toBe(w.api.refs.get(`contacts|mybooks|${userId}`));
    expect(w.api.calls).toContain("createInvoice");
    expect(w.api.calls.some((c) => c.startsWith("createAttempt"))).toBe(false);
  });

  it("счёт из чата: счёт Sauda на парную сделку, своя сумма — «другое», открытый счёт менеджера не отменяется", async () => {
    const w = world();
    const createInvoice = vi.spyOn(w.api, "createInvoice");
    const pay = new SaudaOrderPay(w.api, { ensureDeal: async () => "sauda-deal-1" } as unknown as SaudaPusher, w.records, async () => w.s);
    await pay.issue({ sale: { kind: "deal_invoice", dealId: uuid(), purpose: "custom" }, amount: 10_000, method: "qr", phone: null });
    expect(createInvoice.mock.calls[0][0]).toMatchObject({ target: { type: "deal", id: "sauda-deal-1" }, purpose: "other", amount: 1_000_000, onOpen: "reuse" });
  });

  it("товар тарифа выключен в каталоге Sauda: заказ заводится строкой без товара, повторная отправка не правит позиции", async () => {
    const w = world({ mapping: { ...settings().mapping, products: { standard: "product-standard" } } });
    const o = order({ plan: "standard" });
    w.records.contacts.set(o.userId, { id: o.userId, name: "Тест", phone: "77010000066", extraPhones: [], email: null, locale: "ru", managerId: null, deleted: false, updatedAt: NOW });
    w.records.orders.set(o.id, o);
    w.api.inactiveProducts.add("product-standard");
    const run = () => w.pusher.push({ entity: "order", mybooksId: o.id, op: "upsert", eventId: uuid(), changedAt: NOW, attempts: 0 });
    expect(await run()).toBe("sent");
    const saudaOrder = w.api.orders.get(w.api.refs.get(`orders|mybooks|${o.id}`)!)!;
    expect(saudaOrder.items[0]).toMatchObject({ productId: null, name: "Книга, тариф «standard»", price: 3_000_000 });
    expect(w.api.calls.filter((c) => c === "createOrder")).toHaveLength(2); // первая — с товаром, отвергнута
    await run();
    expect(w.api.calls.filter((c) => c === "updateOrder")).toEqual([]);
    // Товар включили снова (через час кэш забыт): позиции вернутся к товару обычной правкой.
  });

  it("заказ из аккаунта сотрудника (тестовый): контакт по номеру заказа, заказ и счёт в Sauda заводятся", async () => {
    const w = world();
    const pay = new SaudaOrderPay(w.api, w.pusher, w.records, async () => w.s);
    const o = order({ contactPhone: "+77088430000", contactName: "Администратор" });
    w.records.orders.set(o.id, o); // аккаунта o.userId среди клиентов нет — это сотрудник
    await pay.issue({ sale: { kind: "order", orderId: o.id }, amount: 15_000, method: "invoice", phone: "+77088430000" });
    const saudaOrder = w.api.orders.get(w.api.refs.get(`orders|mybooks|${o.id}`)!)!;
    expect(w.api.contacts.get(saudaOrder.contactId!)?.phones[0].value).toBe("+77088430000");
    expect([...w.api.invoices.values()][0].target).toEqual({ type: "order", id: saudaOrder.id });
  });

  it("пакет, купленный сотрудником: контакт по номеру его аккаунта", async () => {
    const w = world();
    const pay = new SaudaOrderPay(w.api, w.pusher, w.records, async () => w.s);
    const staff = uuid();
    w.records.accounts.set(staff, { phone: "+77088430001", name: "Менеджер" });
    await pay.issue({ sale: { kind: "media_pack", id: uuid(), number: 4, buyer: { userId: staff, phone: null, name: "" } }, amount: 1_990, method: "qr", phone: null });
    const saudaOrder = [...w.api.orders.values()][0];
    expect(w.api.contacts.get(saudaOrder.contactId!)).toMatchObject({ name: "Менеджер", phones: [{ value: "+77088430001" }] });
  });

  it("флаг orderPay выключен — оплата идёт как раньше, через Kaspi MyBooks", async () => {
    const pay = new SaudaOrderPay(new FakeSauda(), {} as SaudaPusher, new MemoryRecords(), async () => settings({ orderPay: false }));
    expect(await pay.active()).toBe(false);
  });
});

describe("сверка «цифры сходятся»", () => {
  it("одинаковые цифры — без расхождений; лишний платёж в Sauda — расхождение", async () => {
    const api = new FakeSauda();
    const records = new MemoryRecords();
    const paidAt = new Date(NOW.getTime() - 5 * 3600_000);
    const day = new Date(paidAt.getTime() + 5 * 3600_000).toISOString().slice(0, 10);
    records.mine = { payments: { [`${day}|kaspi_gold`]: 2_000_000 }, deals: { [STAGE_S_NEW]: 0, [STAGE_S_PAID]: 0 }, orders: {} };
    await api.createManualPayment({ target: { type: "deal", id: uuid() }, amount: 2_000_000, payForm: "kaspi_gold", paidAt: paidAt.toISOString() });
    const rec = new SaudaReconcile(api, records, async () => settings(), () => NOW);
    expect((await rec.run())!.discrepancies).toEqual([]);
    await api.createManualPayment({ target: { type: "deal", id: uuid() }, amount: 100_000, payForm: "cash", paidAt: paidAt.toISOString() });
    const r = await rec.run();
    expect(r!.discrepancies).toEqual([{ kind: "payments", key: `${day}|cash`, mybooks: 0, sauda: 100_000 }]);
  });

  it("мост выключен — сверки нет", async () => {
    expect(await new SaudaReconcile(new FakeSauda(), new MemoryRecords(), async () => settings({ enabled: false })).run()).toBeNull();
  });
});

describe("свои поля заказа", () => {
  it("трек — и своим полем track (шаблоны Sauda видят {заказ.custom.*}), получатель — recipient_name", () => {
    const o = { contactName: "Тест Получателей", contactPhone: "87010000009", deliveryMethod: "courier", city: "Алматы", address: null, desiredDate: null, trackingNumber: "TRK-0001" } as unknown as OrderSnapshot;
    expect(orderCustom(o, settings().mapping)).toEqual({ recipient_name: "Тест Получателей", recipient_phone: "+77010000009", delivery_method: "courier", city: "Алматы", track: "TRK-0001" });
  });
});

describe("очередь моста: отказы Sauda, которые не проходят повтором", () => {
  const push = (w: ReturnType<typeof world>, entity: "deal" | "task" | "order", mybooksId: string, changedAt = NOW) =>
    w.pusher.push({ entity, mybooksId, op: "upsert", eventId: uuid(), changedAt, attempts: 0 });

  it("сделка на этапе другой воронки: создаётся по этапу, без воронки из настроек (иначе 404 deal.stage_not_found)", async () => {
    const w = world();
    w.api.stagePipelines.set(STAGE_S_PAID, "другая-воронка");
    const mine = deal({ stageId: STAGE_MB_PAID });
    w.records.deals.set(mine.id, mine);
    expect(await push(w, "deal", mine.id)).toBe("sent");
    expect(w.api.deals.get(w.api.refs.get(`deals|mybooks|${mine.id}`)!)!.stageId).toBe(STAGE_S_PAID);
  });

  it("сумма сделки с заказом считается в Sauda по заказу: правка уходит без суммы", async () => {
    const w = world();
    const mine = deal();
    w.records.deals.set(mine.id, mine);
    await push(w, "deal", mine.id);
    const saudaId = w.api.refs.get(`deals|mybooks|${mine.id}`)!;
    w.api.amountLocked.add(saudaId);
    mine.amount = 99_000;
    mine.title = "Новое название";
    await push(w, "deal", mine.id, new Date(NOW.getTime() + 1000));
    expect(w.api.deals.get(saudaId)).toMatchObject({ title: "Новое название", amount: 4_500_000 });
  });

  it("задача со сроком в прошлом: выполненная — без срока, открытая — срок через минуту", async () => {
    const w = world();
    const mine = deal();
    w.records.deals.set(mine.id, mine);
    const task = (over: Partial<TaskSnapshot>): TaskSnapshot => ({ id: uuid(), title: "Перезвонить", description: null, dealId: mine.id, clientId: null, orderId: null, dueAt: new Date(NOW.getTime() - 86_400_000), assigneeId: STAFF_MB, doneAt: null, result: null, archived: false, updatedAt: NOW, ...over });
    const open = task({});
    const done = task({ doneAt: NOW, result: "Готово" });
    w.records.tasks.set(open.id, open);
    w.records.tasks.set(done.id, done);
    expect(await push(w, "task", open.id)).toBe("sent");
    expect(await push(w, "task", done.id)).toBe("sent");
    const byRef = (id: string) => w.api.tasks.get(w.api.refs.get(`tasks|mybooks|${id}`)!)!;
    expect(byRef(open.id).dueAt).toBe(new Date(NOW.getTime() + PAST_DUE_SHIFT_MS).toISOString());
    expect(byRef(done.id)).toMatchObject({ dueAt: null, status: "done" });
  });

  it("оплаченный заказ: позиции не правим (422 order.paid_cannot_edit_items), трек кириллицей — ключ ASCII", async () => {
    const w = world();
    const o: OrderSnapshot = { id: uuid(), number: 9, userId: uuid(), dealId: null, plan: "standard", planName: "standard", quantity: 1, itemsAmount: 30_000, discountAmount: 0, deliveryAmount: 0, addons: [], addonsAmount: 0, prepaidAmount: 0, amount: 30_000, status: "paid", trackingNumber: null, contactName: "Тест", contactPhone: "77010000004", deliveryMethod: null, city: null, address: null, desiredDate: null, assigneeId: null, updatedAt: NOW };
    w.records.contacts.set(o.userId, { id: o.userId, name: "Тест", phone: "77010000004", extraPhones: [], email: null, locale: "ru", managerId: null, deleted: false, updatedAt: NOW });
    w.records.orders.set(o.id, o);
    await push(w, "order", o.id);
    const saudaId = w.api.refs.get(`orders|mybooks|${o.id}`)!;
    w.api.orders.get(saudaId)!.paymentState = "paid";
    o.itemsAmount = 35_000;
    o.amount = 35_000;
    o.trackingNumber = "курьер, Алматы";
    expect(await push(w, "order", o.id, new Date(NOW.getTime() + 1000))).toBe("sent");
    expect(w.api.orders.get(saudaId)!.trackingNumber).toBe("курьер, Алматы");
    expect(w.api.idems.every((k) => /^[\x20-\x7e]+$/.test(k))).toBe(true);
    expect(asciiKey("TRK-0001")).toBe("TRK-0001");
    expect(asciiKey("курьер")).toMatch(/^h[0-9a-f]{24}$/);
  });

  it("платёж с чеком: пока Sauda считает хэш чека (409 file.not_ready) — ждёт и повторяет под новым ключом", async () => {
    const w = world();
    const mine = deal();
    w.records.deals.set(mine.id, mine);
    await push(w, "deal", mine.id);
    const notReady = () => new SaudaApiError(409, "file.not_ready", "Файл ещё не готов или загрузка закрыта.");
    const payment = () => {
      const id = uuid();
      w.records.payments.set(id, { id, table: "deal", dealId: mine.id, orderId: null, clientId: null, amount: 20_000, kind: "prepayment", method: "manual", payForm: "cash", paidAt: NOW, note: "", receiptId: uuid(), voided: false, externalRef: null });
      w.records.receipts.set(id, { fileName: "чек.pdf", mime: "application/pdf", data: new Uint8Array([1]) });
      return { entity: "payment" as const, mybooksId: id, op: "upsert" as const, eventId: uuid(), changedAt: NOW, attempts: 0 };
    };
    const keys = () => w.api.idems.filter((k) => k.includes(":payment.create"));

    w.api.paymentFailures.push(notReady(), notReady());
    expect(await w.pusher.push(payment())).toBe("sent");
    expect(keys()).toHaveLength(3);
    expect(new Set(keys()).size).toBe(3);
    expect(w.sleeps).toEqual(RECEIPT_DIGEST_WAITS_MS.slice(0, 2));
    expect(w.api.payments.size).toBe(1);

    // Хэш так и не готов — запись остаётся в очереди; повтор события загружает чек заново и создаёт платёж.
    w.api.paymentFailures.push(...Array.from({ length: RECEIPT_DIGEST_WAITS_MS.length + 1 }, notReady));
    const item = payment();
    await expect(w.pusher.push(item)).rejects.toThrow("Файл ещё не готов");
    expect(await w.pusher.push({ ...item, attempts: 1 })).toBe("sent");
    expect(w.api.payments.size).toBe(2);
  });
});
