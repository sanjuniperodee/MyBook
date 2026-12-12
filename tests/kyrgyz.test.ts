import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { localeMeta, localizePath, locales, publicLocales, splitLocale, toPublic } from "@/i18n/config";
import { messagesFor } from "@/i18n/messages";
import { ru } from "@/i18n/messages/ru";
import { applyGender } from "@/lib/content/gender";
import { getTheme, themeChaptersByLocale, themeIds } from "@/lib/content/themes";

/** Все строки словаря (функции вызываются с типовыми аргументами — тексты с подстановкой тоже проверяются). */
function strings(node: unknown, path: string, out: [string, string][], depth = 0): void {
  if (depth > 12) return;
  if (typeof node === "string") out.push([path, node]);
  else if (typeof node === "function") {
    try {
      const v = (node as (...a: unknown[]) => unknown)(3, "Test", "Test", "Test", "Test", "Test");
      if (typeof v === "string") out.push([path, v]);
      else strings(v, path, out, depth + 1);
    } catch {
      /* функция требует иных аргументов */
    }
  } else if (Array.isArray(node)) node.forEach((v, i) => strings(v, `${path}[${i}]`, out, depth + 1));
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) strings(v, `${path}.${k}`, out, depth + 1);
}

/** Буквы, которых нет в кыргызском алфавите: казахские ә ғ қ ұ һ і — верный признак, что текст скопирован из казахского. */
const KAZAKH_ONLY = /[әғқұһіӘҒҚҰҺІ]/;
/** Русские остатки: слова на ё/щ/ъ в кыргызском бывают редко — ищем только явные русские слова-связки. */
const RUSSIAN_LEFTOVER = /(^|[\s«"(])(и|для|или|что|как|не|это|ваш[а-я]*|вы|мы)([\s.,!?»")]|$)/i;

describe("кыргызский: адреса и язык", () => {
  it("префикс /ky, разбор адреса и метаданные", () => {
    expect(localizePath("/books/abc?x=1", "ky")).toBe("/ky/books/abc?x=1");
    expect(localizePath("/", "ky")).toBe("/ky");
    expect(localizePath("/ky/books", "ky")).toBe("/ky/books");
    for (const p of ["/api/x", "/admin", "/print/1", "/file.pdf"]) expect(localizePath(p, "ky"), p).toBe(p);
    expect(splitLocale("/ky/books/1")).toEqual({ locale: "ky", path: "/books/1" });
    expect(splitLocale("/ky")).toEqual({ locale: "ky", path: "/" });
    expect(splitLocale("/kyrgyz")).toEqual({ locale: "ru", path: "/kyrgyz" });
    expect(localeMeta.ky.label).toBe("Кыргызча");
  });

  it("публичные тексты (статьи, инструменты) пока без кыргызского: toPublic отдаёт русский", () => {
    expect(locales).toContain("ky");
    expect(publicLocales).not.toContain("ky");
    expect(toPublic("ky")).toBe("ru");
  });
});

describe("кыргызский: банки вопросов", () => {
  it("те же главы, число вопросов и длина кортежей, что в русском", () => {
    for (const id of themeIds) {
      const { ru: r, ky } = themeChaptersByLocale(id);
      expect(ky.map((c) => c.key), id).toEqual(r.map((c) => c.key));
      expect(ky.map((c) => [c.questions.length, !!c.epigraph]), id).toEqual(r.map((c) => [c.questions.length, !!c.epigraph]));
      for (const [i, ch] of ky.entries()) expect(ch.questions.map((q) => q.length), `${id}.${ch.key}`).toEqual(r[i].questions.map((q) => q.length));
    }
  });

  it("нет казахских букв и пустых строк; подписи тем переведены", () => {
    for (const id of themeIds) {
      const t = getTheme(id, "ky");
      const labels = [t.name, t.short, t.description, t.recipientLabel ?? "", t.recipientPlaceholder ?? "", ...t.titleSuggestions, t.firstChapterTitle ?? ""];
      for (const s of labels.filter((x) => x !== "")) expect(s, `${id}: ${s}`).not.toMatch(KAZAKH_ONLY);
      expect(t.name, id).not.toBe(getTheme(id, "ru").name);
      expect(t.titleSuggestions.length, id).toBe(getTheme(id, "ru").titleSuggestions.length);
      for (const ch of t.chapters)
        for (const s of [ch.title, ch.epigraph ?? "", ...ch.questions.flat()] as string[]) {
          if (s === "" && !ch.epigraph) continue;
          expect(s, `${id}.${ch.key}: ${s}`).not.toMatch(KAZAKH_ONLY);
        }
    }
  });

  it("у тем с постоянным родом адресата нет [..|..]; в остальных скобки раскрываются без остатка", () => {
    for (const id of ["grandma", "grandpa", "daughterinlaw", "parents", "family", "autobiography"] as const)
      for (const ch of getTheme(id, "ky").chapters) for (const s of [ch.title, ch.epigraph ?? "", ...ch.questions.flat()] as string[]) expect(s, `${id}.${ch.key}`).not.toMatch(/\[[^\]]*\|[^\]]*\]/);
    for (const id of ["mom", "dad", "love", "friend", "teacher", "sibling", "child", "colleague", "boss"] as const)
      for (const ch of getTheme(id, "ky").chapters)
        for (const s of [ch.title, ch.epigraph ?? "", ...ch.questions.flat()] as string[]) {
          for (const [mine, theirs] of [["m", "f"], ["f", "m"]] as const) expect(applyGender(s, mine, theirs), `${id}.${ch.key}: ${s}`).not.toMatch(/[\[\]{}|]/);
        }
  });
});

describe("кыргызский: словарь интерфейса", () => {
  it("те же ключи, что в русском", () => {
    const ky = messagesFor("ky");
    expect(Object.keys(ky).sort()).toEqual(Object.keys(ru).sort());
    const keysOf = (o: unknown, path = ""): string[] => (o && typeof o === "object" && !Array.isArray(o) ? Object.entries(o).flatMap(([k, v]) => keysOf(v, `${path}.${k}`)) : [path]);
    expect(keysOf(ky).sort()).toEqual(keysOf(ru).sort());
  });

  it("нет пустых строк, казахских букв и не переведённых русских фраз", () => {
    const ky = messagesFor("ky") as unknown as Record<string, unknown>;
    const found: [string, string][] = [];
    strings(ky, "", found);
    const empty = found.filter(([, s]) => !s.trim()).map(([p]) => p);
    expect(empty.slice(0, 20)).toEqual([]);
    expect(found.filter(([, s]) => KAZAKH_ONLY.test(s)).map(([p, s]) => `${p}: ${s.slice(0, 60)}`).slice(0, 30)).toEqual([]);
    expect(found.filter(([p, s]) => !p.startsWith(".common.lang") && RUSSIAN_LEFTOVER.test(s)).map(([p, s]) => `${p}: ${s.slice(0, 60)}`).slice(0, 30)).toEqual([]);
  });

  it("лендинг и юридические тексты переведены, а не русские", () => {
    const ky = messagesFor("ky");
    expect(ky.landing).not.toBe(ru.landing);
    expect(ky.legal).not.toBe(ru.legal);
    expect(ky.common.lang.label).toBeTruthy();
  });
});

describe("кыргызский: файлы", () => {
  it("все файлы ky — корректный UTF-8 без символа замены (Turbopack на битом UTF-8 не собирает сайт)", () => {
    const dirs = ["src/i18n/messages/ky", "src/lib/content/ky"];
    const bad: string[] = [];
    for (const dir of dirs)
      for (const f of readdirSync(dir)) {
        const bytes = readFileSync(path.join(dir, f));
        try {
          new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        } catch {
          bad.push(`${dir}/${f}`);
        }
        if (bytes.toString("utf8").includes("\uFFFD")) bad.push(`${dir}/${f}: U+FFFD`);
      }
    expect(bad).toEqual([]);
  });
});
