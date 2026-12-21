import { describe, expect, it } from "vitest";
import { CreateBookBody } from "@mybook/contracts";
import { messagesFor } from "@/i18n/messages";
import { createBookSchema, startBookInput } from "@/lib/book/create-book-schema";
import { hyphenateWord, softHyphenate } from "@/lib/book/hyphenate";
import { applyGender } from "@/lib/content/gender";
import { getThemes, themeChaptersByLocale } from "@/lib/content/themes";
import { Book } from "@/modules/authoring/domain/Book";
import { contentThemes } from "@/modules/authoring/infrastructure/adapters";
import { buildBookWizardView } from "@/modules/authoring/ui/wizardView";

describe("Turkish book language", () => {
  it("is available in a Russian-interface wizard and is preserved from API validation to the book and question seeds", () => {
    const ui = messagesFor("ru");
    const wizard = buildBookWizardView("ru", ui, "İpek", new Date("2026-03-01T12:00:00Z"));
    expect(wizard.languages).toContainEqual({ id: "tr", label: "Türkçe" });
    const raw = { theme: "love", language: "tr", authorName: "İpek", authorGender: "f", recipientName: "Çağrı", recipientGender: "m" };
    const body = CreateBookBody.parse(raw);
    const input = startBookInput(createBookSchema(ui.books.wizard.errors).parse(body));
    expect(input.language).toBe("tr");
    const seed = Book.start("synthetic-tr", { ...input, userId: "test" }, contentThemes.get(input.theme, input.language), new Date(0));
    expect(seed.book.snapshot()).toMatchObject({ language: "tr", authorName: "İpek", recipientName: "Çağrı", title: "Bizim Hikâyemiz" });
    expect(seed.questions[0]).toMatchObject({ key: "love.intro.1", title: "Bu kitabı neden yazıyorum?" });
    // Changing book language only changes generated copy, never gifts or names.
    const updates = seed.book.switchLanguage("ru", contentThemes.get("love", "tr"), contentThemes.get("love", "ru"));
    expect(updates.get("love.intro.1")?.title).not.toBe(seed.questions[0].title);
    expect(seed.book.snapshot()).toMatchObject({ language: "ru", authorName: "İpek", recipientName: "Çağrı" });
  });

  it("keeps stable seed keys, hints and suggested title positions across all themes", () => {
    for (const theme of getThemes("tr")) {
      const { tr, en } = themeChaptersByLocale(theme.id);
      expect(tr.map((c) => [c.key, Boolean(c.epigraph), c.questions.map((q) => q.length)]), theme.id)
        .toEqual(en.map((c) => [c.key, Boolean(c.epigraph), c.questions.map((q) => q.length)]));
      expect(theme.titleSuggestions).toHaveLength(contentThemes.get(theme.id, "ru").titleSuggestions.length);
      for (const ch of tr) for (const tuple of ch.questions) for (const text of tuple) {
        expect(text?.trim()).toBeTruthy();
        expect(applyGender(text!, "f", "f")).not.toMatch(/[\[\]{}|]/);
      }
    }
  });

  it("uses Turkish print copy and syllables without changing original Turkish letters", () => {
    expect(messagesFor("tr").book.toc).toBe("İçindekiler");
    expect(messagesFor("tr").book.galleryByKind.autobiography).toBe("Aile albümünden");
    for (const word of ["çocukluğumuzdan", "öğretmenlerimiz", "İstanbul’dan"]) {
      const parts = hyphenateWord(word, "tr");
      expect(parts.join("")).toBe(word);
      expect(softHyphenate(word, "tr")).toBe(parts.join("\u00ad"));
    }
    expect(hyphenateWord("öğretmenlerimiz", "tr").length).toBeGreaterThan(1);
  });
});
