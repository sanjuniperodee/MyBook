import "server-only";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { hasNegativeStart } from "@/modules/messaging/domain/oggOpus";

const run = promisify(execFile);

/** Одновременно не больше двух ffmpeg: открытый чат с десятком голосовых не должен занять все ядра сервера. */
const MAX_JOBS = 2;
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(job: () => Promise<T>): Promise<T> {
  if (active >= MAX_JOBS) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  try {
    return await job();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

export type AudioTarget = "m4a" | "ogg";

const TARGETS: Record<AudioTarget, { args: string[]; mime: string }> = {
  /** AAC в mp4: играет на iPhone (AVPlayer не знает Ogg Opus, в котором приходят голосовые WhatsApp). */
  m4a: { args: ["-vn", "-c:a", "aac", "-b:a", "64k", "-movflags", "+faststart"], mime: "audio/mp4" },
  /** Opus в Ogg: формат голосовых сообщений WhatsApp (см. OGG_VOICE_ARGS). */
  ogg: { args: [], mime: "audio/ogg; codecs=opus" },
};

/**
 * Голосовое WhatsApp: Opus 32 кбит/с, 48 кГц, моно, профиль voip, без тегов. Главное — начало потока. Запись телефона
 * (AAC из m4a) или браузера часто начинается с отрицательной метки времени (задержка кодера, сдвиг дорожки), и ffmpeg
 * 5.1–9 переносит её в Ogg: granule первой страницы меньше числа её отсчётов (47 967 из 48 000). По RFC 7845 §4.5
 * такой поток недействителен — WhatsApp получателя показывает «Не удалось скачать аудио» (messaging/domain/oggOpus.ts). aresample с
 * first_pts=0 ставит звук ровно с нуля, а -avoid_negative_ts make_zero сдвигает пакеты так, что начало — +312 отсчётов
 * (задержка кодера Opus), как у голосовых, записанных самим WhatsApp.
 */
export const OGG_VOICE_ARGS = [
  "-vn", "-map_metadata", "-1",
  "-af", "aresample=async=1:first_pts=0",
  "-c:a", "libopus", "-b:a", "32k", "-ar", "48000", "-ac", "1", "-application", "voip",
  "-avoid_negative_ts", "make_zero", "-f", "ogg",
] as const;

/** Параметры ffmpeg для перекодировки (без входа и выхода). */
export function audioArgs(to: AudioTarget): readonly string[] {
  return to === "ogg" ? OGG_VOICE_ARGS : TARGETS[to].args;
}

/**
 * Перекодировать звук через ffmpeg (он есть на сервере; на других машинах его может не быть — тогда null и вызывающий
 * отдаёт исходный файл). Работает через временную папку: mp4 пишется с «moov» в начале, а это возможно только в файл.
 */
export async function convertAudio(data: Uint8Array, to: AudioTarget): Promise<{ data: Uint8Array; mime: string } | null> {
  const dir = await mkdtemp(join(tmpdir(), "mb-audio-"));
  try {
    const output = join(dir, `out.${to}`);
    if (!(await convertAudioToFile(data, to, output))) return null;
    const result = new Uint8Array(await readFile(output));
    // С OGG_VOICE_ARGS такого быть не должно; если ffmpeg на сервере сменится и начнёт писать иначе — увидим в журнале.
    if (to === "ogg" && hasNegativeStart(result)) console.error("[audio] голосовое в Ogg с отрицательным началом (RFC 7845) — WhatsApp его не проиграет");
    return { data: result, mime: TARGETS[to].mime };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/** То же, но результат — файл на диске (кэш: потом отдаётся потоком с Range, без повторной перекодировки). false — не вышло. */
export async function convertAudioToFile(data: Uint8Array, to: AudioTarget, outputPath: string): Promise<boolean> {
  const dir = await mkdtemp(join(tmpdir(), "mb-audio-in-"));
  try {
    const input = join(dir, "in.bin");
    await writeFile(input, data);
    await slot(() => run("ffmpeg", ["-y", "-v", "error", "-threads", "1", "-protocol_whitelist", "file", "-i", input, ...audioArgs(to), outputPath], { timeout: 30_000 }));
    return true;
  } catch {
    return false;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
