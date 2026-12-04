import { describe, expect, it } from "vitest";
import { themeSwitchPlan } from "@/modules/authoring/domain";
import { BooksService } from "@/modules/authoring/application/services";
import { autobiographyTheme, FakeUow, ids, MemBooks, MemFiles, MemOutline, now, rejectsWith, staff, stranger, themes } from "./doubles/authoring";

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
