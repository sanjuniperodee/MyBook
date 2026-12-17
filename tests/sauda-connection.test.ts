import { describe, expect, it } from "vitest";
import { connectionSettings, parseConnectionCode, SAUDA_CODE_PREFIX, switchValues } from "@/modules/integrations";
import { encodeConnectionCode, settingsView } from "@/modules/integrations/sauda/application/connection";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const good = {
  baseUrl: "https://crm.sauda.test/api/v1/",
  apiKey: "sk_test_0123456789abcdef",
  apiKeyId: U(1),
  webhookSecret: "whsec_test_0123456789",
  source: "mybooks",
  mapping: { pipelineId: U(2), stages: { [U(3)]: U(4) }, orderStatuses: { pending_payment: "awaiting_payment" }, provisionTagId: U(5), provisionTagName: "MyBooks: завести кабинет" },
  members: { [U(6)]: U(7) },
};

describe("код подключения Sauda", () => {
  it("верный код: разбор, адрес приводится к origin, флаги не входят, незнакомые ключи mapping сохраняются", () => {
    const r = parseConnectionCode(encodeConnectionCode(good));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const values = connectionSettings(r.value);
    expect(values).toMatchObject({ "sauda.baseUrl": "https://crm.sauda.test", "sauda.apiKey": good.apiKey, "sauda.apiKeyId": U(1), "sauda.webhookSecret": good.webhookSecret, "sauda.source": "mybooks" });
    expect(Object.keys(values)).not.toContain("sauda.enabled");
    expect(Object.keys(values)).not.toContain("sauda.orderPay");
    expect(JSON.parse(values["sauda.mapping"]!)).toMatchObject({ provisionTagId: U(5), provisionTagName: "MyBooks: завести кабинет" });
    expect(JSON.parse(values["sauda.members"]!)).toEqual({ [U(6)]: U(7) });
  });

  it("пробелы и переносы внутри кода (вставка из письма) не мешают; source по умолчанию — mybooks", () => {
    const code = encodeConnectionCode({ ...good, source: undefined });
    const r = parseConnectionCode(`  ${code.slice(0, 20)}\n${code.slice(20)}  `);
    expect(r.ok && r.value.source).toBe("mybooks");
  });

  it("чужой префикс, битый base64/JSON — понятная ошибка", () => {
    expect(parseConnectionCode("sk_live_abc")).toMatchObject({ ok: false, error: expect.stringContaining(SAUDA_CODE_PREFIX) });
    expect(parseConnectionCode(`${SAUDA_CODE_PREFIX}не-base64`)).toMatchObject({ ok: false, error: expect.stringContaining("повреждён") });
  });

  it("схема: http вместо https, не uuid в соответствиях, короткий ключ — ошибка с путём поля", () => {
    expect(parseConnectionCode(encodeConnectionCode({ ...good, baseUrl: "http://crm.sauda.test" }))).toMatchObject({ ok: false, error: expect.stringContaining("https://") });
    expect(parseConnectionCode(encodeConnectionCode({ ...good, mapping: { ...good.mapping, stages: { [U(3)]: "этап" } } }))).toMatchObject({ ok: false, error: expect.stringContaining("mapping.stages") });
    expect(parseConnectionCode(encodeConnectionCode({ ...good, members: { "не-uuid": U(7) } }))).toMatchObject({ ok: false, error: expect.stringContaining("members") });
    expect(parseConnectionCode(encodeConnectionCode({ ...good, apiKey: "short" }))).toMatchObject({ ok: false, error: expect.stringContaining("короткий") });
  });
});

describe("переключатели моста", () => {
  const view = (v: Record<string, string>) => settingsView(v);
  const configured = { "sauda.baseUrl": "https://crm.sauda.test", "sauda.apiKey": "sk_test_0123456789abcdef" };

  it("оплату заказов через Sauda нельзя включить без включённого моста", () => {
    expect(switchValues(view({ ...configured, "sauda.enabled": "off" }), "orderPay", true)).toMatchObject({ ok: false });
    expect(switchValues(view({ "sauda.enabled": "on" }), "orderPay", true)).toMatchObject({ ok: false });
    expect(switchValues(view({ ...configured, "sauda.enabled": "on" }), "orderPay", true)).toEqual({ ok: true, values: { "sauda.orderPay": "on" } });
    expect(switchValues(view({ "sauda.enabled": "off" }), "orderPay", false)).toEqual({ ok: true, values: { "sauda.orderPay": "off" } });
  });

  it("мост включается только с адресом и ключом; выключение выключает и оплату", () => {
    expect(switchValues(view({}), "enabled", true)).toMatchObject({ ok: false });
    expect(switchValues(view(configured), "enabled", true)).toEqual({ ok: true, values: { "sauda.enabled": "on" } });
    expect(switchValues(view({ ...configured, "sauda.enabled": "on", "sauda.orderPay": "on" }), "enabled", false)).toEqual({ ok: true, values: { "sauda.enabled": "off", "sauda.orderPay": "off" } });
  });

  it("состояние: секреты — маской, счётчики соответствий", () => {
    const v = view({ ...configured, "sauda.webhookSecret": "whsec_x", "sauda.mapping": JSON.stringify(good.mapping), "sauda.members": JSON.stringify(good.members), "sauda.enabled": "on" });
    expect(v).toMatchObject({ apiKeyMask: "••••cdef", webhookSecretSet: true, configured: true, enabled: true, orderPay: false, pipelineSet: true, stages: 1, members: 1, orderStatuses: 1, provisionTagSet: true });
    expect(JSON.stringify(v)).not.toContain("sk_test_0123456789abcdef");
  });
});
