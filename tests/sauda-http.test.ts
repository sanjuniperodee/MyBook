import { describe, expect, it } from "vitest";
import { rateWaitMs, SaudaHttpClient } from "@/modules/integrations/sauda/infrastructure/http";

// Клиент публичного API Sauda: на 429 (лимит запросов) ждёт и повторяет, а не роняет сверку или страницу оплаты.
const config = async () => ({ baseUrl: "https://sauda.test", apiKey: "k" });
const reply = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers });

describe("SaudaHttpClient: лимит запросов", () => {
  it("429 с Retry-After — ждёт столько и повторяет; затем ответ", async () => {
    const answers = [reply(429, { error: { code: "api.rate_limited" } }, { "retry-after": "2" }), reply(429, { error: { code: "api.rate_limited" } }), reply(200, { items: [], nextCursor: null })];
    const waits: number[] = [];
    const client = new SaudaHttpClient(config, async () => answers.shift()!, async (ms) => void waits.push(ms));
    expect(await client.listOrderStatuses()).toEqual([]);
    expect(waits).toEqual([2000, 1000]);
  });

  it("лимит не отпускает — после трёх повторов ошибка 429 как есть", async () => {
    let calls = 0;
    const client = new SaudaHttpClient(config, async () => (calls++, reply(429, { error: { code: "api.rate_limited", message: "лимит" } }, { "retry-after": "1" })), async () => undefined);
    await expect(client.listOrderStatuses()).rejects.toMatchObject({ status: 429, code: "api.rate_limited" });
    expect(calls).toBe(4);
  });

  it("ожидание — не дольше 5 с, без заголовков — растёт от 0,5 с", () => {
    const res = (h: Record<string, string>) => ({ headers: new Headers(h) });
    expect(rateWaitMs(res({ "retry-after": "60" }), 0)).toBe(5000);
    expect(rateWaitMs(res({ "ratelimit-reset": "3" }), 0)).toBe(3000);
    expect([0, 1, 2].map((a) => rateWaitMs(res({}), a))).toEqual([500, 1000, 2000]);
  });
});
