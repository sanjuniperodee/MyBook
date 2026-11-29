import Fastify from "fastify";
import { Readable } from "node:stream";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { compressible, pickEncoding, registerCompression } from "../src/core/http/compression";

const big = { rows: Array.from({ length: 400 }, (_, i) => ({ id: i, title: `Сделка ${i}`, stage: "Новые" })) };

function app() {
  const f = Fastify();
  registerCompression(f);
  f.get("/json", async () => big);
  f.get("/small", async () => ({ ok: true }));
  f.get("/web", async () => Response.json(big, { status: 201, headers: { "cache-control": "no-store", "x-a": "1" } }));
  f.get("/web-small", async () => Response.json({ ok: 1 }, { headers: { "x-b": "2" } }));
  f.get("/sse", async () => new Response(Readable.toWeb(Readable.from(["data: 1\n\n"])) as ReadableStream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform" } }));
  f.get("/file", async (_, reply) => reply.type("application/pdf").send(Buffer.alloc(5000, 1)));
  return f;
}

describe("сжатие ответов API", () => {
  it("выбор кодировки по Accept-Encoding", () => {
    expect(pickEncoding("gzip, deflate, br, zstd")).toBe("br");
    expect(pickEncoding("gzip")).toBe("gzip");
    expect(pickEncoding("br;q=0, gzip")).toBe("gzip");
    expect(pickEncoding(undefined)).toBeNull();
    expect(compressible("application/json; charset=utf-8")).toBe(true);
    expect(compressible("text/event-stream")).toBe(false);
    expect(compressible("application/json", "no-cache, no-transform")).toBe(false);
    expect(compressible("application/json", null, "br")).toBe(false);
  });

  it("JSON объекта — brotli и gzip, тело то же", async () => {
    const f = app();
    const b = await f.inject({ url: "/json", headers: { "accept-encoding": "gzip, br" } });
    expect(b.headers["content-encoding"]).toBe("br");
    expect(b.headers.vary).toMatch(/Accept-Encoding/);
    expect(b.rawPayload.length).toBeLessThan(JSON.stringify(big).length / 4);
    expect(JSON.parse(brotliDecompressSync(b.rawPayload).toString())).toEqual(big);
    const g = await f.inject({ url: "/json", headers: { "accept-encoding": "gzip" } });
    expect(g.headers["content-encoding"]).toBe("gzip");
    expect(JSON.parse(gunzipSync(g.rawPayload).toString())).toEqual(big);
    const plain = await f.inject({ url: "/json" });
    expect(plain.headers["content-encoding"]).toBeUndefined();
    expect(plain.json()).toEqual(big);
  });

  it("web Response: статус и заголовки сохраняются", async () => {
    const r = await app().inject({ url: "/web", headers: { "accept-encoding": "br" } });
    expect(r.statusCode).toBe(201);
    expect(r.headers["x-a"]).toBe("1");
    expect(r.headers["cache-control"]).toBe("no-store");
    expect(r.headers["content-encoding"]).toBe("br");
    expect(Number(r.headers["content-length"])).toBe(r.rawPayload.length);
    expect(JSON.parse(brotliDecompressSync(r.rawPayload).toString())).toEqual(big);
    const s = await app().inject({ url: "/web-small", headers: { "accept-encoding": "br" } });
    expect(s.headers["content-encoding"]).toBeUndefined();
    expect(s.headers["x-b"]).toBe("2");
    expect(s.json()).toEqual({ ok: 1 });
  });

  it("мелочь, SSE и файлы не сжимаются", async () => {
    const f = app();
    for (const url of ["/small", "/sse", "/file"]) {
      const r = await f.inject({ url, headers: { "accept-encoding": "br, gzip" } });
      expect(r.headers["content-encoding"], url).toBeUndefined();
    }
    expect((await f.inject({ url: "/sse", headers: { "accept-encoding": "br" } })).payload).toBe("data: 1\n\n");
  });
});
