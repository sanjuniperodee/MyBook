import { randomUUID } from "node:crypto";
import type { DomainEvent } from "@/shared/domain";
import { isTransient } from "./api";
import type { SaudaPusher } from "./push";
import type { BridgeLogger, OutboundQueue, SaudaEntity, SettingsReader } from "./ports";

/** Тип события outbox, которое пишут триггеры БД (миграция 0132) на изменения клиентов, сделок, заметок, задач, платежей и заказов. */
export const SAUDA_CHANGED = "integrations.sauda.changed";
export type SaudaChanged = DomainEvent<typeof SAUDA_CHANGED, { entity: SaudaEntity; id: string; op: "upsert" | "delete" }>;

const ENTITIES = new Set<SaudaEntity>(["contact", "deal", "note", "task", "payment", "order"]);
const LEASE_MS = 2 * 60_000;
/** Пауза повтора: 30 с, 1 мин, 2 мин … до часа — и дальше раз в час до успеха. */
export const retryDelayMs = (attempt: number) => Math.min(30_000 * 2 ** Math.max(0, attempt - 1), 3_600_000);
/** После стольких неудач подряд запись — ошибка в «Мониторинге» (до этого — предупреждение в журнале). */
export const ALERT_AFTER_ATTEMPTS = 5;

/** Текст пульса «sauda.push» для записей, которые не уходят (сотрудникам в «Мониторинге»). */
export function describeStuck(stuck: string[]): string {
  return `Sauda: не отправлено ${stuck.length} — ${stuck.slice(0, 3).join("; ")}`;
}

export interface DrainReport {
  sent: number;
  unchanged: number;
  skipped: number;
  failed: number;
  /** Записи, которые не уходят ALERT_AFTER_ATTEMPTS раз подряд и дольше: текст для пульса задания. */
  stuck: string[];
}

/**
 * MyBooks → Sauda: подписчик outbox кладёт изменение в очередь (только БД, без сети — не задерживает запрос
 * сотрудника и общий проход outbox), отдельный проход планировщика отправляет очередь в Sauda с повторами до успеха.
 */
export class SaudaOutbound {
  constructor(
    private readonly queue: OutboundQueue,
    private readonly pusher: SaudaPusher,
    private readonly settings: SettingsReader,
    private readonly logger: BridgeLogger,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Подписчик outbox. Мост выключен — ничего (триггеры при выключенном флаге и не пишут). */
  async onChanged(e: SaudaChanged): Promise<void> {
    const p = e.payload;
    if (!p || !ENTITIES.has(p.entity) || typeof p.id !== "string") return;
    if (!(await this.settings()).enabled) return;
    await this.queue.enqueue({ entity: p.entity, mybooksId: p.id, op: p.op === "delete" ? "delete" : "upsert", eventId: e.id ?? randomUUID(), changedAt: e.occurredAt });
  }

  /** Проход планировщика: отправить созревшие записи. */
  async drain(limit = 50): Promise<DrainReport | null> {
    if (!(await this.settings()).enabled) return null;
    const report: DrainReport = { sent: 0, unchanged: 0, skipped: 0, failed: 0, stuck: [] };
    for (const item of await this.queue.claim(limit, LEASE_MS, this.now())) {
      try {
        const r = await this.pusher.push(item);
        report[r]++;
        await this.queue.done(item);
      } catch (err) {
        const attempts = item.attempts + 1;
        const text = err instanceof Error ? err.message : String(err);
        report.failed++;
        await this.queue.fail(item, text.slice(0, 2000), new Date(this.now().getTime() + retryDelayMs(attempts)));
        const meta = { entity: item.entity, id: item.mybooksId, attempts };
        if (attempts >= ALERT_AFTER_ATTEMPTS || !isTransient(err)) {
          report.stuck.push(`${item.entity} ${item.mybooksId}: ${text}`.slice(0, 300));
          this.logger.error("запись не уходит в Sauda", err, meta);
        } else this.logger.warn(`Sauda: повтор отправки (${text})`, meta);
      }
    }
    return report;
  }

  stats() {
    return this.queue.stats(this.now());
  }
}
