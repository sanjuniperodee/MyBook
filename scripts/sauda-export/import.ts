/**
 * Импорт пакета MyBooks в Sauda по частям (API-011): для каждой части по порядку — загрузка через files (класс import),
 * пакет, пробный прогон, и только если в нём нет ошибок — запись. Части ссылаются на предыдущие, поэтому пробный прогон
 * части N имеет смысл только после записи части N−1; на первой ошибке импорт останавливается (`--from` — продолжить).
 *
 *   SAUDA_API_URL=… SAUDA_ORG_ID=… SAUDA_SESSION=… npm run sauda:import -- --bundle <папка пакета> --out <папка отчёта>
 *
 * Сессия владельца (право imports.bundle); загрузить файлы и запустить импорт должен один участник. Повторный запуск того же
 * пакета ничего не меняет: строки получают статус unchanged или matched. Отчёт: номер строки, вид, статус, код ошибки —
 * без данных строк.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { configFromEnv, SaudaApi, SaudaError } from "../sauda-setup/api";
import { expand, insideGit } from "./paths";

process.on("uncaughtException", (e) => {
  console.error(e instanceof SaudaError ? `${e.status} ${e.code}` : e);
  process.exit(1);
});

type Part = { file: string; lines: number; bytes: number; sha256: string };
type Row = { line: number; status: "created" | "updated" | "matched" | "unchanged" | "error"; error?: string };
type Report = { id: string; status: "ready" | "queued" | "done" | "failed"; rows: Row[] };
type Ticket = { fileId: string; mode: "single" | "multipart"; url?: string; headers?: Record<string, string> };

const { values: args } = parseArgs({
  options: {
    bundle: { type: "string" },
    out: { type: "string" },
    from: { type: "string", default: "1" },
    "check-only": { type: "boolean", default: false },
    "keep-numbers": { type: "boolean", default: true },
    "poll-timeout": { type: "string", default: "1800" },
  },
});
if (!args.bundle || !args.out) throw new Error("нужны --bundle и --out");
const BUNDLE = expand(args.bundle);
const OUT = expand(args.out);
if (insideGit(OUT)) throw new Error(`--out внутри git-репозитория: ${OUT} (в отчёте номера строк пакета с персональными данными — держать вне репозиториев)`);
mkdirSync(OUT, { recursive: true });

const cfg = configFromEnv(process.env, false);
const api = new SaudaApi(cfg);
const manifest = JSON.parse(readFileSync(path.join(BUNDLE, "manifest.json"), "utf8")) as { format: string; parts: Part[] };
const from = Math.max(1, Number(args.from));
const pollMs = Number(args["poll-timeout"]) * 1000;
/** Соль ключей идемпотентности загрузки: повторный запуск — новые файлы, а не повтор прежнего запроса. */
const RUN = new Date().toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Загрузка части через files: подписанный адрес S3 (или прокси API) → complete. */
async function upload(part: Part, bytes: Buffer): Promise<string> {
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (sha256 !== part.sha256) throw new Error(`${part.file}: sha256 не совпадает с manifest.json — пакет менялся после выгрузки`);
  const ticket = await api.post<Ticket>("/files", { name: part.file, mime: "application/x-ndjson", size: bytes.length, class: "import", ownerType: "tenant", ownerId: cfg.orgId, sha256 }, `${part.file}@${RUN}`);
  if (ticket.mode !== "single" || !ticket.url) throw new Error(`${part.file}: Sauda предложила загрузку частями — формат ограничен 10 МБ, такого быть не должно`);
  const url = new URL(ticket.url, cfg.baseUrl);
  const put = await fetch(url, { method: "PUT", headers: { "content-type": "application/x-ndjson", ...(ticket.headers ?? {}) }, body: new Uint8Array(bytes) });
  if (!put.ok) throw new Error(`${part.file}: загрузка в хранилище ${put.status}`);
  await api.post(`/files/${ticket.fileId}/complete`, {});
  return ticket.fileId;
}

async function wait(id: string): Promise<Report> {
  const until = Date.now() + pollMs;
  for (let delay = 500; ; delay = Math.min(delay * 1.5, 5000)) {
    const r = await api.get<Report>(`/import-bundles/${id}`);
    if (r.status === "done" || r.status === "failed") return r;
    if (Date.now() > until) throw new Error(`пакет ${id}: нет результата за ${args["poll-timeout"]} с`);
    await sleep(delay);
  }
}

/** Вид строки по номеру — для сводки по сущностям (строки отчёта Sauda — только номер и статус). */
const kindsOf = (text: string) => text.split("\n").filter(Boolean).map((l) => /^\{"kind":"([a-z]+)"/.exec(l)?.[1] ?? "?");

type Tally = Record<string, Record<string, number>>;
const tally = (into: Tally, kinds: string[], rows: Row[]) => {
  for (const r of rows) {
    const k = kinds[r.line - 1] ?? "?";
    const key = r.status === "error" ? `error:${r.error ?? "?"}` : r.status;
    into[k] ??= {};
    into[k][key] = (into[k][key] ?? 0) + 1;
  }
};

const total: { check: Tally; run: Tally } = { check: {}, run: {} };
const timing: { part: string; lines: number; uploadMs: number; checkMs: number; runMs: number }[] = [];
const started = Date.now();
let stopped: string | null = null;

for (const [i, part] of manifest.parts.entries()) {
  if (i + 1 < from) continue;
  const text = readFileSync(path.join(BUNDLE, part.file), "utf8");
  const kinds = kindsOf(text);
  const t0 = Date.now();
  const fileId = await upload(part, Buffer.from(text, "utf8"));
  const bundle = await api.post<Report>("/import-bundles", { fileId, keepNumbers: args["keep-numbers"] });
  const t1 = Date.now();
  await api.post(`/import-bundles/${bundle.id}/dry-run`, undefined);
  const check = await wait(bundle.id);
  const t2 = Date.now();
  tally(total.check, kinds, check.rows);
  const errors = check.rows.filter((r) => r.status === "error");
  writeFileSync(path.join(OUT, `${part.file}.check.json`), JSON.stringify({ bundle: bundle.id, status: check.status, rows: check.rows.map((r) => ({ ...r, kind: kinds[r.line - 1] })) }) + "\n");
  if (check.status !== "done" || errors.length) {
    stopped = `${part.file}: пробный прогон ${check.status}, ошибок ${errors.length} (${[...new Set(errors.map((e) => `${kinds[e.line - 1]}:${e.error}`))].join(", ")})`;
    timing.push({ part: part.file, lines: part.lines, uploadMs: t1 - t0, checkMs: t2 - t1, runMs: 0 });
    break;
  }
  if (args["check-only"]) {
    timing.push({ part: part.file, lines: part.lines, uploadMs: t1 - t0, checkMs: t2 - t1, runMs: 0 });
    if (i + 1 < manifest.parts.length) stopped = `--check-only: проверена только ${part.file} (следующие части ссылаются на её записи)`;
    break;
  }
  await api.post(`/import-bundles/${bundle.id}/run`, undefined);
  const run = await wait(bundle.id);
  const t3 = Date.now();
  tally(total.run, kinds, run.rows);
  writeFileSync(path.join(OUT, `${part.file}.run.json`), JSON.stringify({ bundle: bundle.id, status: run.status, rows: run.rows.map((r) => ({ ...r, kind: kinds[r.line - 1] })) }) + "\n");
  timing.push({ part: part.file, lines: part.lines, uploadMs: t1 - t0, checkMs: t2 - t1, runMs: t3 - t2 });
  const runErrors = run.rows.filter((r) => r.status === "error").length;
  console.log(`${part.file}: ${part.lines} строк, проверка ${((t2 - t1) / 1000).toFixed(1)} с, запись ${((t3 - t2) / 1000).toFixed(1)} с, ${run.status}${runErrors ? `, ошибок ${runErrors}` : ""}`);
  if (run.status !== "done" || runErrors) {
    stopped = `${part.file}: запись ${run.status}, ошибок ${runErrors}`;
    break;
  }
}

const summary = { format: manifest.format, startedAt: new Date(started).toISOString(), seconds: Math.round((Date.now() - started) / 1000), stopped, check: total.check, run: total.run, timing };
writeFileSync(path.join(OUT, "import-summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(stopped ? `Остановлено: ${stopped}` : `Готово за ${summary.seconds} с`);
console.log(`Сводка: ${path.join(OUT, "import-summary.json")}`);
