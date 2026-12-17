// Проверка частей пакета по JSON Schema формата (копия import-bundle.schema.json из Sauda, см. README):
//   npm run sauda:validate -- ~/MyBook-private/sauda-export/bundle
// Печатает число строк по видам и первые ошибки; код выхода 1 — есть неверные строки.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import schemaJson from "./import-bundle.schema.json" with { type: "json" };

export const bundleRow = z.fromJSONSchema(schemaJson as unknown as Parameters<typeof z.fromJSONSchema>[0]);

/** Ошибки строки по схеме (пусто — строка верна). */
export function rowErrors(row: unknown): string[] {
  const r = bundleRow.safeParse(row);
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join(".") || "(строка)"}: ${i.message}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const dir = process.argv[2];
  if (!dir) throw new Error("Укажите папку пакета");
  const files = readdirSync(dir).filter((f) => /^part-\d+\.ndjson$/.test(f)).sort();
  let bad = 0;
  const kinds = new Map<string, number>();
  for (const f of files) {
    const lines = readFileSync(path.join(dir, f), "utf8").split("\n").filter(Boolean);
    if (lines.length > 10_000) console.log(`${f}: ${lines.length} строк — больше 10 000`);
    lines.forEach((line, i) => {
      const row = JSON.parse(line) as { kind: string; externalRef?: { id: string } };
      kinds.set(row.kind, (kinds.get(row.kind) ?? 0) + 1);
      const errs = rowErrors(row);
      if (errs.length && ++bad <= 20) console.log(`${f}:${i + 1} ${row.kind} ${row.externalRef?.id ?? ""}: ${errs.join("; ")}`);
    });
  }
  console.log(`Частей ${files.length}; ${[...kinds].map(([k, n]) => `${k} ${n}`).join(", ")}; неверных строк: ${bad}`);
  process.exitCode = bad ? 1 : 0;
}
