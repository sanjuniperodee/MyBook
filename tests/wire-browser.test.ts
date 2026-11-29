import { afterEach, describe, expect, it, vi } from "vitest";

/** Записи CRM идут из браузера прямо в API v1: wire должен работать без Buffer (как в браузере). */
describe("wire без Buffer (браузер)", () => {
  const saved = globalThis.Buffer;
  afterEach(() => {
    globalThis.Buffer = saved;
    vi.resetModules();
  });

  it("байты и файлы туда-обратно совпадают с версией на Buffer", async () => {
    const bytes = new Uint8Array(70_000).map((_, i) => (i * 31) % 256);
    const file = new File([bytes], "чек.pdf", { type: "application/pdf" });
    const node = await import("@/shared/wire");
    const nodeEncoded = await node.encodeWire({ bytes, file });

    vi.resetModules();
    // @ts-expect-error — как в браузере
    delete globalThis.Buffer;
    const browser = await import("@/shared/wire");
    const encoded = await browser.encodeWire({ bytes, file });
    expect(encoded).toEqual(nodeEncoded);
    const back = browser.decodeWire<{ bytes: Uint8Array; file: File }>(JSON.parse(JSON.stringify(encoded)));
    expect([...back.bytes]).toEqual([...bytes]);
    expect(back.file.name).toBe("чек.pdf");
    expect([...new Uint8Array(await back.file.arrayBuffer())]).toEqual([...bytes]);
  });
});
