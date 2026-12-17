import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { audioArgs, convertAudio, OGG_VOICE_ARGS } from "@/server/audio-convert";
import { hasNegativeStart, oggOpusStart, opusPacketSamples } from "@/modules/messaging/domain/oggOpus";

/**
 * Голосовое из CRM у получателя WhatsApp: «Не удалось скачать аудио». Файл доходил целым, но ffmpeg писал Ogg с
 * отрицательным началом (granule первой страницы со звуком меньше её отсчётов) — по RFC 7845 §4.5 такой поток
 * недействителен. Фикстуры — синтетический тон 1,2 с (никаких записей людей):
 * - voice-aac-negative-start.mka — AAC 44,1 кГц со сдвигом −0,5 мс, как запись телефона;
 * - voice-negative-start.ogg — его перекодировка прежними параметрами ffmpeg 6.1 (как на сервере до исправления);
 * - voice-valid.ogg — перекодировка с OGG_VOICE_ARGS.
 */
const fixture = (name: string) => new Uint8Array(readFileSync(path.join(import.meta.dirname, "fixtures/voice", name)));

/** Минимальный Ogg: страницы с заданными пакетами и granule (контрольная сумма для разбора не нужна). */
function oggPage(packets: Uint8Array[], granule: number, flags = 0): Uint8Array {
  const lacing: number[] = [];
  for (const p of packets) {
    let n = p.length;
    while (n >= 255) {
      lacing.push(255);
      n -= 255;
    }
    lacing.push(n);
  }
  const head = new Uint8Array(27 + lacing.length);
  head.set([0x4f, 0x67, 0x67, 0x53, 0, flags]);
  new DataView(head.buffer).setBigInt64(6, BigInt(granule), true);
  head[26] = lacing.length;
  head.set(lacing, 27);
  const out = new Uint8Array(head.length + packets.reduce((n, p) => n + p.length, 0));
  out.set(head);
  let at = head.length;
  for (const p of packets) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
const cat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const text = (s: string) => new TextEncoder().encode(s);
/** CELT 20 мс (конфигурация 31), один кадр: 960 отсчётов. */
const frame20 = () => new Uint8Array([31 << 3, 1, 2, 3]);
const stream = (audioGranule: number, audioPackets: number, flags = 0) =>
  cat(oggPage([text("OpusHead")], 0, 2), oggPage([text("OpusTags")], 0), oggPage(Array.from({ length: audioPackets }, frame20), audioGranule, flags));

describe("Ogg Opus: начало потока по RFC 7845", () => {
  it("длительность пакета Opus — по байту TOC", () => {
    expect(opusPacketSamples(new Uint8Array([31 << 3]))).toBe(960); // CELT 20 мс
    expect(opusPacketSamples(new Uint8Array([(31 << 3) | 1]))).toBe(1920); // два кадра
    expect(opusPacketSamples(new Uint8Array([(16 << 3) | 3, 4]))).toBe(480); // CELT 2,5 мс × 4
    expect(opusPacketSamples(new Uint8Array([3 << 3]))).toBe(2880); // SILK 60 мс
    expect(opusPacketSamples(new Uint8Array([13 << 3]))).toBe(960); // Hybrid 20 мс
    expect(opusPacketSamples(new Uint8Array())).toBe(0);
  });

  it("granule меньше отсчётов первой страницы — отрицательное начало; равно или больше — нет", () => {
    expect(oggOpusStart(stream(47_976, 50))).toEqual({ granule: 47_976, samples: 48_000, eos: false });
    expect(hasNegativeStart(stream(47_976, 50))).toBe(true);
    expect(hasNegativeStart(stream(48_000, 50))).toBe(false);
    expect(hasNegativeStart(stream(48_312, 50))).toBe(false);
  });

  it("короткая запись в одной странице-конце потока — правило не действует (её обрезает конец, а не начало)", () => {
    expect(hasNegativeStart(stream(900, 1, 4))).toBe(false);
  });

  it("не Ogg и пустые данные — не ошибка разбора", () => {
    expect(oggOpusStart(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(oggOpusStart(text("not an ogg file at all, just bytes......"))).toBeNull();
    expect(hasNegativeStart(new Uint8Array())).toBe(false);
  });

  it("файл прежней перекодировки (ffmpeg 6.1 на сервере) — с отрицательным началом, исправленный — нет", () => {
    expect(oggOpusStart(fixture("voice-negative-start.ogg"))).toMatchObject({ granule: 47_967, samples: 48_000 });
    expect(hasNegativeStart(fixture("voice-negative-start.ogg"))).toBe(true);
    expect(oggOpusStart(fixture("voice-valid.ogg"))).toMatchObject({ granule: 48_312, samples: 48_000 });
    expect(hasNegativeStart(fixture("voice-valid.ogg"))).toBe(false);
  });
});

describe("параметры ffmpeg для голосового WhatsApp", () => {
  const args: readonly string[] = OGG_VOICE_ARGS;
  const arg = (name: string) => args[args.indexOf(name) + 1];

  it("Opus 32 кбит/с, 48 кГц, моно, voip, контейнер Ogg, без тегов", () => {
    expect(arg("-c:a")).toBe("libopus");
    expect(arg("-b:a")).toBe("32k");
    expect(arg("-ar")).toBe("48000");
    expect(arg("-ac")).toBe("1");
    expect(arg("-application")).toBe("voip");
    expect(arg("-f")).toBe("ogg");
    expect(arg("-map_metadata")).toBe("-1");
    expect(OGG_VOICE_ARGS).toContain("-vn");
  });

  it("начало потока выравнивается: звук с нуля, пакеты без отрицательных меток", () => {
    expect(arg("-af")).toBe("aresample=async=1:first_pts=0");
    expect(arg("-avoid_negative_ts")).toBe("make_zero");
    expect(audioArgs("ogg")).toBe(OGG_VOICE_ARGS);
  });

  it("для iPhone (m4a) параметры прежние", () => {
    expect(audioArgs("m4a")).toEqual(["-vn", "-c:a", "aac", "-b:a", "64k", "-movflags", "+faststart"]);
  });
});

let hasFfmpeg = false;
try {
  execFileSync("ffmpeg", ["-hide_banner", "-encoders"], { stdio: "pipe" }).toString().includes("libopus") && (hasFfmpeg = true);
} catch {
  hasFfmpeg = false;
}

describe.skipIf(!hasFfmpeg)("перекодировка настоящим ffmpeg", () => {
  it("запись телефона (AAC со сдвигом начала) → действительный Ogg Opus моно 48 кГц с типом голосового", async () => {
    const out = await convertAudio(fixture("voice-aac-negative-start.mka"), "ogg");
    expect(out).not.toBeNull();
    expect(out!.mime).toBe("audio/ogg; codecs=opus");
    const data = out!.data;
    expect(new TextDecoder().decode(data.subarray(0, 4))).toBe("OggS");
    expect(hasNegativeStart(data)).toBe(false);
    // OpusHead: каналы — байт 9, исходная частота — 12..15 (little-endian); голова — в первой странице после 28 байт.
    const head = data.indexOf(0x4f, 27);
    expect(new TextDecoder().decode(data.subarray(head, head + 8))).toBe("OpusHead");
    expect(data[head + 9]).toBe(1);
    expect(new DataView(data.buffer, data.byteOffset).getUint32(head + 12, true)).toBe(48_000);
    // Теги входа (язык дорожки, кодер файла клиента) не переносятся; строку своего кодера ffmpeg пишет всегда.
    expect(new TextDecoder("latin1").decode(data.subarray(0, 300))).not.toMatch(/language=|Lavf60/);
  });

  it("прежние параметры на том же входе давали отрицательное начало — тест ловит регресс", () => {
    const dir = execFileSync("mktemp", ["-d"]).toString().trim();
    const out = path.join(dir, "old.ogg");
    execFileSync("ffmpeg", ["-y", "-v", "error", "-i", path.join(import.meta.dirname, "fixtures/voice/voice-aac-negative-start.mka"), "-vn", "-c:a", "libopus", "-b:a", "32k", "-ar", "48000", "-ac", "1", "-application", "voip", out]);
    expect(hasNegativeStart(new Uint8Array(readFileSync(out)))).toBe(true);
    execFileSync("rm", ["-rf", dir]);
  });
});
