import { expect, it, vi } from "vitest";
import { messagesFor } from "@/i18n/messages";
import { coverImagePath } from "@/lib/book/cover-image-version";
import { localCabinetShelfBooks, localShelfBooks } from "@/server/v1-local-bridge";
import { fixtureBook } from "./fixtures/books";

const ports = vi.hoisted(() => ({ userBooks: vi.fn(), userOrders: vi.fn() }));
vi.mock("@/server/container", () => ({ container: () => ({
  authoring: { queries: { userBooks: ports.userBooks } },
  ordering: { queries: { userOrders: ports.userOrders } },
}) }));

it("cabinet shelf URLs use the full print revision without disclosing crop data on the legacy web shelf", async () => {
  const fixture = fixtureBook("gallery", "a5", "kk").bundle.book;
  const book = { ...fixture, photoFrames: { "cover:0": { zoom: 1.5, x: .3, y: .6 } } };
  ports.userBooks.mockResolvedValue([{ book, answered: 0, total: 4, words: 0, photos: 1 }]);
  ports.userOrders.mockResolvedValue([]);
  const m = messagesFor("ru");
  const [cabinet] = await localCabinetShelfBooks(book.userId, "ru", m);
  const [web] = await localShelfBooks(book.userId, "ru", m);
  expect(coverImagePath(cabinet.row.book, 240)).toBe(coverImagePath(book, 240));
  expect(cabinet.row.book.language).toBe("kk");
  expect(web.row.book).not.toHaveProperty("photoFrames");
  expect(web.row.book).not.toHaveProperty("language");
});
