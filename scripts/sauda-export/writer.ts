/**
 * Запись пакета частями NDJSON: формат принимает файл до 10 000 строк и 10 МБ, а ссылаться можно на записи из того же
 * или предыдущих пакетов. Выгрузка пишет строки в порядке зависимостей, писатель режет их на части по порядку и
 * проверяет, что каждая ссылка указывает на уже записанную строку (иначе это ошибка выгрузки, а не данных).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SOURCE, type BundleRecord, type Kind, type Ref } from "./map";

export const MAX_LINES = 10_000;
/** Запас под 10 МБ формата. */
export const MAX_BYTES = 9_500_000;

const isRef = (v: unknown): v is Ref => !!v && typeof v === "object" && typeof (v as Ref).source === "string" && typeof (v as Ref).id === "string";

/** Ссылки строки: [вид, на что ссылается, ссылка]. */
export function refsOf(r: BundleRecord): [Kind, Ref][] {
  const out: [Kind, Ref][] = [];
  const add = (kind: Kind, v: unknown) => {
    if (isRef(v)) out.push([kind, v]);
  };
  for (const c of (r.custom as { field: Ref; value: unknown }[] | undefined) ?? []) {
    add("field", c.field);
    if (isRef(c.value)) add("member", c.value);
  }
  switch (r.kind) {
    case "stage":
      add("pipeline", r.pipeline);
      break;
    case "contact":
      add("member", r.owner);
      break;
    case "company":
      add("member", r.owner);
      for (const c of (r.contacts as Ref[] | undefined) ?? []) add("contact", c);
      break;
    case "deal":
      add("contact", r.contact);
      add("company", r.company);
      add("member", r.owner);
      add("stage", r.stage);
      for (const h of (r.history as { stage: Ref }[] | undefined) ?? []) add("stage", h.stage);
      break;
    case "note":
      add(r.target as Kind, r.record);
      add("member", r.author);
      break;
    case "task":
      add("contact", r.contact);
      add("company", r.company);
      add("deal", r.deal);
      add("member", r.assignee);
      break;
    case "conversation":
      add("contact", r.contact);
      add("deal", r.deal);
      break;
    case "message":
      add("conversation", r.conversation);
      break;
    case "call":
      add("conversation", r.conversation);
      add("member", r.member);
      break;
    case "order":
      add("contact", r.contact);
      add("company", r.company);
      add("deal", r.deal);
      add("member", r.owner);
      break;
    case "payment":
      add(r.target as Kind, r.record);
      break;
    case "refund":
      add("payment", r.payment);
      break;
  }
  return out;
}

export class BundleWriter {
  readonly counts = new Map<Kind, number>();
  readonly parts: { file: string; lines: number; bytes: number }[] = [];
  private seen = new Map<Kind, Set<string>>();
  private buf: string[] = [];
  private bytes = 0;

  constructor(
    private dir: string | null,
    private limits = { lines: MAX_LINES, bytes: MAX_BYTES },
  ) {
    if (dir) mkdirSync(dir, { recursive: true });
  }

  has(kind: Kind, id: string): boolean {
    return this.seen.get(kind)?.has(id) ?? false;
  }

  write(r: BundleRecord): void {
    if (r.externalRef.source !== SOURCE) throw new Error(`Чужой источник в ${r.kind}`);
    if (this.has(r.kind, r.externalRef.id)) throw new Error(`Повтор ${r.kind} ${r.externalRef.id}`);
    for (const [kind, target] of refsOf(r)) {
      if (target.source === SOURCE && !this.has(kind, target.id)) throw new Error(`${r.kind} ${r.externalRef.id}: ссылка на незаписанный ${kind} ${target.id}`);
    }
    const line = JSON.stringify(r);
    const size = Buffer.byteLength(line) + 1;
    if (size > this.limits.bytes) throw new Error(`${r.kind} ${r.externalRef.id}: строка больше части пакета`);
    if (this.buf.length + 1 > this.limits.lines || this.bytes + size > this.limits.bytes) this.flush();
    this.buf.push(line);
    this.bytes += size;
    if (!this.seen.has(r.kind)) this.seen.set(r.kind, new Set());
    this.seen.get(r.kind)!.add(r.externalRef.id);
    this.counts.set(r.kind, (this.counts.get(r.kind) ?? 0) + 1);
  }

  /** Записанные строки текущей части (для тестов без папки). */
  get pending(): readonly string[] {
    return this.buf;
  }

  flush(): void {
    if (this.buf.length === 0) return;
    const file = `part-${String(this.parts.length + 1).padStart(4, "0")}.ndjson`;
    if (this.dir) writeFileSync(path.join(this.dir, file), this.buf.join("\n") + "\n");
    this.parts.push({ file, lines: this.buf.length, bytes: this.bytes });
    this.buf = [];
    this.bytes = 0;
  }
}
