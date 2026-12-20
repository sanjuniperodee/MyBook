import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { expect, it, vi } from "vitest";
import { customCoversSnapshot, setCustomCovers, type CustomCoverData } from "@/lib/book/cover-registry";
import { fixtureBook } from "./fixtures/books";
import { hasTool } from "./pdf-inspect";

const worker = path.resolve("build/pdf-worker.mjs");

function crm(color: string, rev: number): CustomCoverData {
  const ink = { color: "#151515", font: "lora" } as const;
  return {
    rev, position: 0, status: rev === 1 ? "active" : "hidden",
    data: {
      id: "synthetic-crm", mood: "tender", name: { ru: "Пример", kk: "Үлгі" },
      layout: { photo: { key: `designs/qa/rev-${rev}.jpg`, width: 64, height: 64 }, focus: { x: .5, y: .5 }, zoom: 1, base: color, back: "color" },
      textArea: { x: .1, y: .1, w: .8, h: .8 }, justify: "center",
      title: { ...ink, size: .09 }, subtitle: { ...ink, size: .05 }, names: { ...ink, size: .04 }, spine: ink, back: ink,
    },
  };
}

async function sample(dir: string, label: string, pdf: Uint8Array) {
  const stem = path.join(dir, label);
  await writeFile(stem + ".pdf", pdf);
  execFileSync("pdftoppm", ["-f", "1", "-l", "1", "-singlefile", "-scale-to", "180", "-png", stem + ".pdf", stem]);
  const { data, info } = await sharp(stem + ".png").removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (Math.round(info.height * .12) * info.width + Math.round(info.width * .15)) * info.channels;
  return [...data.subarray(i, i + 3)];
}

// Integration lane: node scripts/build-pdf-worker.mjs && vitest run tests/pdf-custom-cover-worker.test.ts.
// Ordinary source-only unit runs need neither Poppler nor a compiled service binary.
it.skipIf(!existsSync(worker) || !hasTool("pdftoppm"))("the release PDF child isolates simultaneous jobs for different revisions of one CRM template", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "mybook-crm-pdf-"));
  const old = customCoversSnapshot();
  try {
    const storage = path.join(dir, "storage");
    vi.stubEnv("STORAGE_DIR", storage);
    vi.stubEnv("S3_BUCKET", "");
    vi.stubEnv("PDF_WORKER", "on");
    vi.stubEnv("PDF_WORKER_FILE", worker);
    vi.stubEnv("PDF_WORKER_IDLE_MIN", "0.02");
    await mkdir(path.join(storage, "designs/qa"), { recursive: true });
    const red = crm("#f01828", 1), blue = crm("#1828f0", 2);
    for (const art of [red, blue]) {
      await sharp({ create: { width: 64, height: 64, channels: 3, background: art.data.layout.base } }).jpeg().toFile(path.join(storage, art.data.layout.photo.key));
    }
    const bundle = fixtureBook("classic", "a5", "ru").bundle;
    Object.assign(bundle.book, { coverTemplate: red.data.id, coverDesign: null, coverBack: null, coverPhotoId: null, coverPhotoExtra: [], backPhotoId: null, backPhotoExtra: [], backLayout: "minimal" });
    bundle.photos = [];
    const task = { task: "coverPreview", bundle } as const;
    const { runPdfTask } = await import("@/modules/production/infrastructure/pdf/worker-tasks");
    const { inPdfThread } = await import("@/modules/production/infrastructure/pdf/pool");
    setCustomCovers([red]);
    const inline = await runPdfTask(task) as Uint8Array;
    const a = inPdfThread(task);
    setCustomCovers([blue]);
    const b = inPdfThread(task);
    setCustomCovers([]);
    const noCustom = inPdfThread(task);
    const [redPdf, bluePdf, defaultPdf] = await Promise.all([a, b, noCustom]);
    const [reference, first, second, fallback] = await Promise.all([
      sample(dir, "inline", inline), sample(dir, "red", redPdf), sample(dir, "blue", bluePdf), sample(dir, "fallback", defaultPdf),
    ]);
    expect(reference[0] - reference[1]).toBeGreaterThan(120);
    expect(first).toEqual(reference);
    expect(second[2] - second[0]).toBeGreaterThan(120);
    expect(Math.max(...fallback) - Math.min(...fallback)).toBeLessThan(80);
  } finally {
    setCustomCovers(old);
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  }
}, 90_000);
