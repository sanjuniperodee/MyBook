import { describe, expect, it } from "vitest";
import { themeSwitchPlan } from "@/modules/authoring/domain";
import { BookOutlineService, BooksService } from "@/modules/authoring/application/services";
import { autobiographyTheme, FakeUow, ids, MemBooks, MemFiles, MemOutline, MemPhotos, now, rejectsWith, staff, stranger, themes } from "./doubles/authoring";

// Сотрудник меняет тему книги, начатой не по той теме: написанное остаётся, пустые вопросы — новой темы.

const setup = () => {
  const books = new MemBooks();
  const outline = new MemOutline();
  const service = new BooksService(books, outline, themes, { bookHasOrders: async () => false }, new MemFiles(), ids, new FakeUow(), { now: () => now }, outline);
  return { books, outline, service };
};

const start = async (s: ReturnType<typeof setup>) => {
  const book = await s.service.start("u1", { theme: "love", language: "ru", authorName: "Алия", authorGender: "f", recipientName: "Марат", recipientGender: "m" });
  // Вопросы темы «любимому»: один пустой из банка, один с ответом, свой раздел без ответа.
  s.outline.seed(book.id, [{ key: "meet", sections: [{ key: "q1" }, { key: "q2", answer: "Мы встретились в Алматы" }, { key: "custom" }] }]);
  // У книги по теме глав в book_chapters нет — seed заводит их для своей книги.
  s.outline.chapterRows = [];
  return book;
};

describe("смена темы книги", () => {
  it("на автобиографию: пустые вопросы заменяются, написанное остаётся в конце последней главы, получатель убран", async () => {
    const s = setup();
    const book = await start(s);
    const r = await s.service.changeTheme(book.id, staff, "autobiography");
    expect(r).toMatchObject({ kept: 1, added: 1, removed: 2 });
    const qs = s.outline.of(book.id);
    expect(qs.map((q) => [q.key, q.chapter])).toEqual([
      ["autobiography.childhood.1", "childhood"],
      ["q2", "childhood"],
    ]);
    expect(qs[1].answer).toBe("Мы встретились в Алматы");
    const saved = s.books.rows.get(book.id)!.snapshot();
    expect(saved.theme).toBe("autobiography");
    expect(saved.recipientName).toBe("");
    // Название и обложка были умолчаниями «любимому» — стали умолчаниями автобиографии.
    expect(saved.title).toBe(autobiographyTheme("ru").titleSuggestions[0]);
    expect(saved.coverTemplate).toBe("leather");
  });

  it("к подарку без имени получателя — нужно имя", async () => {
    const s = setup();
    const book = await start(s);
    await s.service.changeTheme(book.id, staff, "autobiography");
    await rejectsWith(s.service.changeTheme(book.id, staff, "love"), "recipientRequired");
    await s.service.changeTheme(book.id, staff, "love", { name: "Марат", gender: "m" });
    expect(s.books.rows.get(book.id)!.snapshot()).toMatchObject({ theme: "love", recipientName: "Марат" });
  });

  it("в свою книгу: написанное — разделом в главе с прежним названием, пустые вопросы уходят; обратно — вопросы банка", async () => {
    const s = setup();
    const book = await start(s);
    const r = await s.service.changeTheme(book.id, staff, "blank");
    expect(r).toMatchObject({ kept: 1, removed: 2 });
    const chapters = await s.outline.list(book.id);
    expect(chapters).toHaveLength(1);
    const qs = s.outline.of(book.id);
    expect(qs.map((q) => [q.key, q.chapter, q.answer])).toEqual([["custom", chapters[0].key, "Мы встретились в Алматы"]]);
    expect(s.books.rows.get(book.id)!.theme).toBe("blank");

    await s.service.changeTheme(book.id, staff, "autobiography");
    expect(await s.outline.list(book.id)).toEqual([]);
    expect(s.outline.of(book.id).map((q) => [q.key, q.chapter])).toEqual([
      ["autobiography.childhood.1", "childhood"],
      ["custom", "childhood"],
    ]);
  });

  it("неизвестная тема и чужая книга — отказ", async () => {
    const s = setup();
    const book = await start(s);
    await rejectsWith(s.service.changeTheme(book.id, staff, "nope"), "unknownTheme");
    await rejectsWith(s.service.changeTheme(book.id, stranger, "autobiography"), "bookNotFound");
  });

  it("план: вопрос с тем же ключом занимает место шаблона, вопрос с фото не удаляется", () => {
    const plan = themeSwitchPlan(
      [
        { id: "a", key: "x.1", chapter: "old", position: 0, written: true },
        { id: "b", key: "old.2", chapter: "old", position: 1, written: false },
        { id: "c", key: "custom", chapter: "two", position: 2, written: true },
      ],
      [
        { chapter: "one", key: "y.1", prompt: "P1", title: "", hint: null },
        { chapter: "one", key: "x.1", prompt: "P2", title: "", hint: null },
        { chapter: "two", key: "y.2", prompt: "P3", title: "", hint: null },
      ],
    );
    expect(plan.remove).toEqual(["b"]);
    expect(plan.order.map((o) => [o.id, o.chapter, o.t?.key ?? null])).toEqual([
      [null, "one", "y.1"],
      ["a", "one", "x.1"],
      [null, "two", "y.2"],
      ["c", "two", null],
    ]);
  });
});

describe("своя глава в книге по теме", () => {
  const make = async () => {
    const s = setup();
    const book = await start(s);
    const outline = new BookOutlineService(s.books, s.outline, s.outline, new MemPhotos(), ids, new FakeUow());
    return { ...s, book, outline, outlineRepo: s.outline, outlineRows: () => s.outline.of(book.id) };
  };

  it("добавляется в конец книги с пустым разделом, переименовывается и удаляется; главы темы — нет", async () => {
    const s = await make();
    const r = await s.outline.addChapter(s.book.id, staff, { title: "Наши путешествия" });
    expect(s.outlineRows().at(-1)).toMatchObject({ id: r.sectionId, chapter: r.key });
    await s.outline.renameChapter(s.book.id, staff, r.key, { title: "Поездки" });
    expect((await s.outlineRepo.list(s.book.id))[0].title).toBe("Поездки");
    await rejectsWith(s.outline.renameChapter(s.book.id, staff, "meet", { title: "x" }), "chapterNotFound");
    await rejectsWith(s.outline.deleteChapter(s.book.id, staff, "meet"), "chapterNotFound");
    await s.outline.deleteChapter(s.book.id, staff, r.key);
    expect(s.outlineRows().some((q) => q.chapter === r.key)).toBe(false);
  });

  it("после главы темы: раздел встаёт за её последним вопросом, новый раздел своей главы — в её конец", async () => {
    const s = await make();
    const extra = await s.outline.addChapter(s.book.id, staff, { title: "Вставка", afterKey: "meet" });
    const added = await s.outline.addSection(s.book.id, staff, { chapterKey: extra.key, title: "Ещё", prompt: "" });
    expect(s.outlineRows().map((q) => q.chapter)).toEqual(["meet", "meet", "meet", extra.key, extra.key]);
    expect(s.outlineRows().at(-1)!.id).toBe(added.id);
  });
});

describe("смена темы книги со своими главами", () => {
  it("написанное в своей главе остаётся в ней, пустая своя глава удаляется", async () => {
    const s = setup();
    const book = await start(s);
    const outline = new BookOutlineService(s.books, s.outline, s.outline, new MemPhotos(), ids, new FakeUow());
    const kept = await outline.addChapter(book.id, staff, { title: "Путешествия" });
    const empty = await outline.addChapter(book.id, staff, { title: "Пустая" });
    s.outline.questions.find((q) => q.id === kept.sectionId)!.answer = "Ездили в Бурабай";
    await s.service.changeTheme(book.id, staff, "autobiography");
    expect((await s.outline.list(book.id)).map((c) => c.key)).toEqual([kept.key]);
    expect(s.outline.of(book.id).map((q) => q.chapter)).toEqual(["childhood", "childhood", kept.key]);
    void empty;
  });
});
