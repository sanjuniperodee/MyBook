/**
 * Процесс вёрстки PDF (child_process.fork из pdf/pool.ts): собирается отдельным файлом pdf-worker.mjs рядом с server.js
 * (scripts/build-pdf-worker.mjs) и выполняет задачи из worker-tasks.ts по одной, пока сайт отвечает своим процессом.
 */
import { writeFileSync } from "node:fs";
import { AsyncLocalStorage } from "node:async_hooks";
import { installScopedCoverLookup, type CustomCoverData } from "@/lib/book/cover-registry";
import { photoTemplate } from "@/lib/book/photo-cover";
import type { CoverTemplate } from "@/lib/book/covers";
import { configureSharpMemory } from "@/shared/infrastructure/sharpMemory";
import { memorySnapshot } from "@/shared/infrastructure/perfLog";
import { runPdfTask, type PdfTask } from "./worker-tasks";

const ipc = process.send?.bind(process);
if (!ipc) throw new Error("pdf-worker must run as a child process with an IPC channel");
/** Ответ родителю; канал закрыт — родителя нет, отвечать некому (без этого send бросал бы ERR_IPC_CHANNEL_CLOSED). */
const send = (msg: unknown) => {
  if (process.connected) ipc(msg);
};

// Не хватит памяти на сервере — пусть ядро (OOM-killer) убьёт сначала вёрстку, а не сайт или базу. Только Linux.
try {
  writeFileSync("/proc/self/oom_score_adj", "900");
} catch {
  // не Linux или нет прав — не важно
}
// Сайт закрылся (выкатка, перезапуск PM2) — вёрстка без него не нужна. disconnect приходит не всегда (17.11: после
// гибели родителя процесс остался сиротой и верстал дальше), поэтому ещё и проверка раз в 5 с: канал закрыт или
// родитель сменился на init — выходим. Проверка срабатывает между шагами вёрстки (синхронный проход её откладывает).
process.on("disconnect", () => process.exit(0));
const parent = process.ppid;
setInterval(() => {
  if (!process.connected || process.ppid !== parent) process.exit(0);
}, 5_000).unref();

// Процесс заново грузит sharp, и его загрузка снова включает кэш libvips (ADR 0010).
const ready = configureSharpMemory().catch((err) => console.error("[pdf-worker] sharp memory", err));

// IPC callbacks can overlap while PDF rendering awaits I/O. A process-global registry mutation here
// would let another book (or a different revision of the same template ID) change an in-flight proof.
const coverScope = new AsyncLocalStorage<CoverTemplate | null>();
installScopedCoverLookup((id) => {
  const selected = coverScope.getStore();
  return selected?.id === id ? selected : undefined;
});

process.on("message", async (msg: { id: number; job: PdfTask; cover?: CustomCoverData }) => {
  await ready;
  try {
    // Замер для журнала (pool.ts пишет его в perfLog): время вёрстки и память этого процесса до и после задачи.
    // peakRssMb — пик за всю жизнь процесса: если он вырос за задачу, это и есть её пик.
    const t0 = performance.now();
    const before = memorySnapshot();
    // Ход работы — отдельными сообщениями с тем же id: ответ придёт после них.
    const { cover, job } = msg;
    const selected = cover && "bundle" in job && cover.data.id === job.bundle.book.coverTemplate
      ? photoTemplate(cover.data, { rev: cover.rev, custom: true, hidden: cover.status !== "active" })
      : null;
    const result = await coverScope.run(selected, () => runPdfTask(job, (progress) => send({ id: msg.id, progress })));
    const after = memorySnapshot();
    const perf = { renderMs: Math.round(performance.now() - t0), rssBeforeMb: before.rssMb, peakBeforeMb: before.peakRssMb, rssMb: after.rssMb, peakRssMb: after.peakRssMb, heapMb: after.heapMb };
    send({ id: msg.id, ok: true, result, perf });
  } catch (err) {
    send({ id: msg.id, ok: false, error: err instanceof Error ? (err.stack ?? err.message) : String(err) });
  }
});
