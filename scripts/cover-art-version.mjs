// Версия рисунков обложек (COVER_ART_VERSION): хеш файлов, от которых зависит рисунок, — весь каталог src/lib/book/covers
// и транзитивные runtime-зависимости каталога, включая рисунки из других директорий. Меняется
// только вместе с их кодом: по ней сбрасываются кэши обложек (src/server/cover-image.ts, lib/book/cover-image-version.ts)
// и адреса SVG-фонов (lib/urls.ts). Сборка бэкенда вшивает её в бандлы (scripts/node-bundle.mjs); веб считает тот же хеш
// по копии в shared/src (next.config.ts mybook-web). Полноту списка сверяет tests/cover-art-version.test.ts.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseImports, resolveImport } from "./refactor/import-graph.mjs";

/** Обход только импортов каталога: не включаем несвязанные стили, импортированные исключительно типы и npm-пакеты. */
function catalogueRuntimeSources() {
  const src = path.resolve("src");
  const seen = new Set();
  const pending = [path.join(src, "lib/book/covers/index.ts")];
  while (pending.length) {
    const file = pending.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const edge of parseImports(file)) {
      if (edge.typeOnly) continue;
      const dependency = resolveImport(src, file, edge.spec);
      if (dependency) pending.push(dependency);
    }
  }
  return [...seen].map((f) => path.relative(process.cwd(), f).split(path.sep).join("/")).sort();
}

export function coverArtSources() {
  const covers = readdirSync("src/lib/book/covers", { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts"))
    .sort()
    .map((f) => `src/lib/book/covers/${f}`);
  // Сохраняем порядок прежних входов: только добавившиеся зависимости должны менять прежнюю версию.
  const original = [...covers, ...["cover-registry", "formats", "motifs", "photo-cover", "photo-frame"].map((f) => `src/lib/book/${f}.ts`)];
  const included = new Set(original);
  return [...original, ...catalogueRuntimeSources().filter((f) => !included.has(f))];
}

export function coverArtVersion() {
  const sources = coverArtSources().map((f) => readFileSync(f, "utf8"));
  return createHash("sha1").update(sources.join("\n")).digest("hex").slice(0, 10);
}
