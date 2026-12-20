import { afterEach, describe, expect, it, vi } from "vitest";
import { coverBackVersion, coverImageVersion, coverVersion, versionedCoverRequest } from "@/lib/book/cover-image-version";
import { customCoversSnapshot, setCustomCovers, type CustomCoverData } from "@/lib/book/cover-registry";
import { fixtureBook } from "./fixtures/books";

const book = { ...fixtureBook("gallery", "a5", "ru").bundle.book, title: "", coverBack: null, coverDesign: null, backLayout: "fullPhoto", photoFrames: {} };
const frame = { zoom: 1.5, x: .3, y: .6 };
const spread = { side: "spread", pages: 24 } as const;
const savedRegistry = customCoversSnapshot();
afterEach(() => { vi.useRealTimers(); setCustomCovers(savedRegistry); });

describe("print-cover image revisions", () => {
  it("a crop on the front, or the printed fallback-title language, changes the spread and front URLs", () => {
    const k = coverVersion(book, spread);
    expect(k).toMatch(/^spread-24-[a-f0-9]{12}$/);
    for (const changed of [
      { ...book, photoFrames: { "cover:0": frame } },
      { ...book, language: "kk" }, { ...book, format: "square" }, { ...book, coverPhotoId: "another-fixture" },
    ]) {
      expect(coverImageVersion(changed)).not.toBe(coverImageVersion(book));
      expect(coverVersion(changed, spread)).not.toBe(k);
    }
  });

  it("a crop on the back refreshes the back and spread but not the front", () => {
    const changed = { ...book, photoFrames: { "back:0": frame } };
    expect(coverImageVersion(changed)).toBe(coverImageVersion(book));
    expect(coverBackVersion(changed)).not.toBe(coverBackVersion(book));
    expect(coverVersion(changed, spread)).not.toBe(coverVersion(book, spread));
  });

  it("unrelated book fields, malformed/default/unused crops and map key order do not invalidate an image", () => {
    const irrelevant = { ...book, updatedAt: new Date(0), interior: "other", photoFrames: { unknown: frame, "cover:0": { x: .5, y: .5, zoom: 1 }, "back:21": frame } };
    expect(coverVersion(irrelevant, spread)).toBe(coverVersion(book, spread));
    const a = { ...book, photoFrames: { "cover:0": frame, "back:0": frame } };
    const b = { ...book, photoFrames: { "back:0": frame, "cover:0": { y: .6, zoom: 1.5, x: .3 } } };
    expect(coverVersion(a, spread)).toBe(coverVersion(b, spread));
    expect(coverVersion(book, { ...spread, pages: 48 })).not.toBe(coverVersion(book, spread));
  });

  it("a template preview keys the selected template's real crop, not the book's current template", () => {
    const linen = { ...book, coverTemplate: "linen" };
    const other = { ...linen, photoFrames: { "cover:0": frame } };
    expect(coverImageVersion(other)).toBe(coverImageVersion(linen));
    expect(coverVersion(other, { template: "passepartout" })).not.toBe(coverVersion(linen, { template: "passepartout" }));
  });

  it("a revised custom art slot invalidates its own books and previews, not unrelated artwork", () => {
    const ink = { color: "#111111", font: "lora" } as const;
    const data: CustomCoverData["data"] = {
      id: "crm-bookproof-fixture", mood: "tender", name: { ru: "Пример", kk: "Үлгі" },
      layout: { photo: { key: "synthetic.jpg", width: 400, height: 600 }, focus: { x: .5, y: .5 }, zoom: 1, base: "#ffffff", back: "color" },
      textArea: { x: .1, y: .1, w: .8, h: .8 }, justify: "center", title: { ...ink, size: .1 }, subtitle: { ...ink, size: .05 }, names: { ...ink, size: .04 }, spine: ink, back: ink,
    };
    const old = { status: "active", rev: 1, position: 0, data } as const;
    setCustomCovers([old]);
    const custom = { ...book, coverTemplate: data.id };
    const previous = coverVersion(custom, spread), ordinary = coverVersion(book, spread), selected = coverVersion(book, { template: data.id });
    setCustomCovers([{ ...old, rev: 2, data: { ...data, layout: { ...data.layout, base: "#eeeedd" } } }]);
    expect(coverVersion(custom, spread)).not.toBe(previous);
    expect(coverVersion(book, { template: data.id })).not.toBe(selected);
    expect(coverVersion(book, spread)).toBe(ordinary);
  });

  it("the implicit printed year advances; a stored occasion or a reverse without a year does not", () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-06-01T06:00:00Z"));
    const implicit = { ...book, backLayout: "minimal", occasionDate: null }, explicit = { ...implicit, occasionDate: "2025-05-01" };
    const quote = { ...book, backLayout: "quote", backText: "A real quote", occasionDate: null };
    const prev = [implicit, explicit, quote].map(coverBackVersion);
    vi.setSystemTime(new Date("2027-06-01T06:00:00Z"));
    expect(coverBackVersion(implicit)).not.toBe(prev[0]);
    expect(coverBackVersion(explicit)).toBe(prev[1]);
    expect(coverBackVersion(quote)).toBe(prev[2]);
  });

  it("only an exact version or the documented bare reverse hash is an immutable URL", () => {
    const version = coverVersion(book, spread);
    expect(versionedCoverRequest(version, version, spread)).toBe(true);
    expect(versionedCoverRequest(coverBackVersion(book), version, spread)).toBe(true);
    expect(versionedCoverRequest(null, version, spread)).toBe(false);
    expect(versionedCoverRequest("deadbeef0000", version, spread)).toBe(false);
    expect(versionedCoverRequest(version, coverImageVersion(book), {})).toBe(false);
  });
});
