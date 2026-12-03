import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PulseRecorder } from "@/modules/monitoring/application/PulseRecorder";
import type { PulseRecord } from "@/modules/monitoring/application/ports";

/**
 * Фоновые проходы (src/server/scheduler.ts): ошибка одного шага не обрывает проход — следующие шаги выполняются,
 * в логе имя упавшего шага. База и контейнер — заглушки: проверяем порядок и изоляцию шагов, а не сами шаги.
 */
const calls: string[] = [];
const failing = new Set<string>();
const stepFn = <T>(name: string, value: T) => async () => {
  calls.push(name);
  if (failing.has(name)) throw new Error(`${name} упал`);
  return value;
};

/** Пульс проходов («Фон и очереди»): что записано за проход — в памяти. */
const pulses: PulseRecord[][] = [];
const started: string[] = [];
const recorder = new PulseRecorder(
  { start: async (job) => void started.push(job), finish: async (r) => void pulses.push(r), all: async () => [] },
  { now: () => new Date() },
  { info: () => {}, warn: () => {}, error: () => {} },
);

const fake = {
  monitoring: { pulses: recorder },
  automation: { engine: { runScheduled: stepFn("automations", 0) } },
  clients: { tasks: { remindDue: stepFn("reminders", 0), escalateOverdue: stepFn("overdue", 0) } },
  sales: { routing: { run: stepFn("routing", 0) }, funnel: { sweepPaid: stepFn("paid funnel", null) } },
  authoring: { tariffs: { issueForPaidDeals: stepFn("book rights", []) } },
  messaging: { chats: { retryFailedAutomated: stepFn("retry", 0) }, bot: { sweep: stepFn("bot", 0) }, email: { pollImap: stepFn("imap", 0) }, syncGowaHistory: stepFn("history", 0), refreshAvatars: stepFn("avatars", 0), coach: { run: stepFn("coach", null) }, purgeBotTraces: stepFn("traces", 0) },
  invoiceAccess: { run: stepFn("access", { processed: 0, failed: 0 }), expire: stepFn("expire", 0) },
  ordering: { deliverDueGifts: stepFn("gifts", 0), kaspiWatch: { check: stepFn("kaspi watch", null) } },
  notifications: { lifecycle: { run: stepFn("lifecycle", 0) } },
  outbox: { purge: stepFn("purge", undefined) },
  workspace: { inbox: { purge: stepFn("notices", 0) } },
  telephony: { whatsapp: { sweep: stepFn("whatsapp calls", 0) }, purgeRecordings: stepFn("recordings", 0) },
  previews: { sweep: stepFn("previews", 0) },
  boards: { cards: { sweepOverdue: stepFn("board rules", 0), spawnRecurring: stepFn("recurring", 0) }, google: { syncAll: stepFn("google", 0) } },
};

vi.mock("@/server/container", () => ({ container: () => fake }));
vi.mock("@/server/ai-autofill", () => ({ aiAutofill: () => stepFn("autofill", 0)(), aiAutofillDeps: () => ({}) }));
vi.mock("@/modules/sales/application/aiPrice", () => ({ aiPricePass: async () => 0 }));
// Свои видео и аудио: уборка и очередь — свои тесты (answer-files*.test.ts); здесь — тихие заглушки.
vi.mock("@/server/kaspi-pay-forms", () => ({ tagKaspiPayForms: async () => 0 }));
vi.mock("@/server/stage-order", () => ({ stageOrderPass: async () => null, stageOrderDeps: () => ({}) }));
vi.mock("@/server/answerFiles", () => ({ sweepAbandonedUploads: async () => 0 }));
vi.mock("@/server/account-deletion", () => ({ purgeDeletedAccounts: async () => 0 }));
vi.mock("@/server/helpBook", () => ({ assistPendingTickets: async () => 0 }));
vi.mock("@/server/answerFilesWorker", () => ({ kickAnswerFiles: () => {} }));
const settings: Record<string, string> = {};
vi.mock("@/modules/workspace", () => ({ getSetting: async (k: string) => settings[k] ?? "" }));
vi.mock("@/server/morning-digest", () => ({ morningDigestTick: () => stepFn("digest", false)(), morningDigestDeps: () => ({}) }));
vi.mock("@/shared/infrastructure/db", () => ({
  pool: { connect: async () => ({ query: async (q: string) => ({ rows: q.includes("try_advisory") ? [{ locked: true }] : [] }), release: () => {} }) },
}));

const { crmTick, tick } = await import("@/server/scheduler");

describe("scheduler: шаг упал — проход идёт дальше", () => {
  let errors: unknown[][];
  beforeEach(() => {
    calls.length = 0;
    failing.clear();
    pulses.length = 0;
    started.length = 0;
    errors = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void errors.push(a));
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("минутный проход: правила CRM и круг заявок упали — напоминания, бот, звонки WhatsApp, почта, доступ по счетам и проверка кассира Kaspi всё равно выполняются", async () => {
    failing.add("automations").add("routing");
    await crmTick();
    expect(calls).toEqual(["automations", "reminders", "overdue", "board rules", "recurring", "google", "routing", "book rights", "paid funnel", "bot", "retry", "whatsapp calls", "imap", "access", "expire", "kaspi watch", "digest"]);
    expect(errors.map((e) => e[0])).toEqual(['[scheduler] step "crm automations" failed', '[scheduler] step "lead routing" failed']);
    // Пульс: начало прохода сразу, итог прохода и всех шагов — одной записью в конце; упавшие шаги — с ошибкой.
    expect(started).toEqual(["scheduler.crm"]);
    expect(pulses).toHaveLength(1);
    expect(pulses[0][0]).toMatchObject({ job: "scheduler.crm", outcome: "ok", everySec: 60 });
    expect(pulses[0].filter((r) => r.outcome === "error").map((r) => [r.job, r.error])).toEqual([
      ["crm automations", "automations упал"],
      ["lead routing", "routing упал"],
    ]);
    expect(pulses[0].map((r) => r.job)).toContain("morning digest");
  });

  it("минутный проход: проверка кассира Kaspi упала (kaspi-pos завис) — в логе её имя, остальные шаги уже выполнены", async () => {
    failing.add("kaspi watch");
    await crmTick();
    expect(calls.at(-2)).toBe("kaspi watch");
    expect(calls.at(-1)).toBe("digest");
    expect(calls).toHaveLength(17);
    expect(errors.map((e) => e[0])).toEqual(['[scheduler] step "kaspi watch" failed']);
  });

  it("медленный проход: сертификаты упали — автописьма, чистка outbox, история WhatsApp, разбор бота, чистка его следов и кэша предпросмотров выполняются", async () => {
    failing.add("gifts").add("purge");
    await tick();
    expect(calls).toEqual(["gifts", "lifecycle", "purge", "notices", "history", "avatars", "coach", "autofill", "traces", "recordings", "previews"]);
    expect(errors.map((e) => e[0])).toEqual(['[scheduler] step "gifts" failed', '[scheduler] step "outbox purge" failed']);
    expect(started).toEqual(["scheduler.slow"]);
    expect(pulses[0][0]).toMatchObject({ job: "scheduler.slow", outcome: "ok", everySec: 900 });
    expect(pulses[0].filter((r) => r.outcome === "error").map((r) => r.job)).toEqual(["gifts", "outbox purge"]);
  });

  it("медленный проход: автописьма клиентам выключены (notify.auto = off) — не отправляются, остальные шаги идут", async () => {
    settings["notify.auto"] = "off";
    try {
      await tick();
    } finally {
      delete settings["notify.auto"];
    }
    expect(calls).not.toContain("lifecycle");
    expect(calls).toContain("gifts");
    expect(calls).toContain("purge");
  });

  it("медленный проход: разбор бота упал — следы бота старше 90 дней всё равно чистятся", async () => {
    failing.add("coach");
    await tick();
    expect(calls.slice(-3)).toEqual(["traces", "recordings", "previews"]);
    expect(errors.map((e) => e[0])).toEqual(['[scheduler] step "bot coach" failed']);
  });

  it("медленный проход: автозаполнение полей AI упало (провайдер недоступен) — следы бота и кэш всё равно чистятся", async () => {
    failing.add("autofill");
    await tick();
    expect(calls.slice(-4)).toEqual(["autofill", "traces", "recordings", "previews"]);
    expect(errors.map((e) => e[0])).toEqual(['[scheduler] step "ai autofill" failed']);
  });

  it("медленный проход: уборка кэша предпросмотров упала — в логе её имя, проход не оборван", async () => {
    failing.add("previews");
    await tick();
    expect(calls.at(-1)).toBe("previews");
    expect(errors.map((e) => e[0])).toEqual(['[scheduler] step "preview cache sweep" failed']);
  });
});
