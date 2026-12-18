import { beforeEach, describe, expect, it, vi } from "vitest";
import { DesignEditionCatalog } from "@mybook/contracts";
import { designEditionIds } from "@/lib/book/design-edition-ids";
import { BooksService } from "@/modules/authoring/application/services";
import { Book } from "@/modules/authoring/domain";
import { APP_CONFIG, loadConfig } from "../../apps/backend/src/core/config/app-config";
import { AUTHORING } from "../../apps/backend/src/modules/authoring/authoring.tokens";
import { FakeUow, MemBooks, MemFiles, MemPhotos, ids, noChapters, noQuestions, now, startBook, themes } from "../doubles/authoring";
import { fixtureBook } from "../fixtures/books";
import { nestApi, type ApiFetch } from "./api";

vi.mock("@/server/container", () => ({ container: () => ({}) }));

const BOOK = "3f2b8c1e-7a4d-4e5f-9b6c-1d2e3f4a5b6c";
const OWNER = "11111111-2222-4333-8444-555555555555";
const OTHER = "11111111-2222-4333-8444-555555555556";
const endpoint = `/api/v1/books/${BOOK}/design-editions`;
const [{ cover: herbariumCover, interior: herbariumPages }] = designEditionIds;
const next = { coverTemplate: herbariumCover, interior: herbariumPages };
const owner = { userId: OWNER, isStaff: false, staffEdits: false };
let book: Book;
let books: MemBooks;
let uow: FakeUow;
let service: BooksService;

function identity() {
  const { coverTemplate, interior } = book.snapshot();
  return { coverTemplate, interior };
}

beforeEach(async () => {
  book = Book.restore(BOOK, startBook({ userId: OWNER }).snapshot());
  books = new MemBooks();
  uow = new FakeUow();
  service = new BooksService(books, noQuestions, themes, { bookHasOrders: async () => false }, new MemFiles(), ids, uow, { now: () => now }, noChapters);
  await books.add(book, [], []);
});

async function setup({ enable = false, pilot = false, user = OWNER }: { enable?: boolean; pilot?: boolean; user?: string | null } = {}) {
  const row = () => ({ ...fixtureBook("classic", "a5", "ru").bundle.book, ...book.snapshot() });
  return nestApi({
    auth: { user: async () => user ? { id: user, name: "Owner", email: "", phone: null, locale: "ru", role: "user", staffDisabled: false } : null },
    overrides: [
      [APP_CONFIG, loadConfig({ MYBOOK_DESIGN_EDITIONS_V1: enable ? "1" : "0", MYBOOK_DESIGN_EDITION_PILOT_BOOKS: pilot ? BOOK : "" })],
      [AUTHORING, { books: service, photoRepository: new MemPhotos(), queries: {
        book: async () => row(),
        visibleBook: async (id: string, viewer: { userId: string }) => id === BOOK && viewer.userId === OWNER ? row() : null,
      } }],
    ],
  });
}

const fetch = (api: ApiFetch, method = "GET", path = endpoint, body?: unknown) =>
  api(new Request(`http://127.0.0.1:3044${path}`, { method, headers: { "content-type": "application/json", "x-mb-locale": "ru" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));

describe("edition selection HTTP, owner pilot only", () => {
  it("requires authentication, ownership and a pilot book; closed views are non-cacheable", async () => {
    const unauth = await fetch(await setup({ enable: true, pilot: true, user: null }));
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("cache-control")).toContain("no-store");
    const legacyDenied = await fetch(await setup({ enable: true, pilot: true, user: null }), "GET", `/api/v1/books/${BOOK}/cover`);
    expect(legacyDenied.status).toBe(401);
    expect(legacyDenied.headers.get("cache-control")).toBeNull();
    expect((await fetch(await setup({ enable: true, pilot: true, user: OTHER }))).status).toBe(404);
    const off = await setup({ enable: true, pilot: false });
    const response = await fetch(off);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(DesignEditionCatalog.parse(await response.json())).toMatchObject({ canChoose: false, choices: [], selected: identity() });
    expect((await fetch(off, "POST", endpoint, { expected: identity(), next })).status).toBe(409);
  });

  it("stores an explicit selection and blocks stale legacy PATCH or mismatched CAS before writing", async () => {
    const api = await setup({ enable: true, pilot: true });
    const previous = identity();
    const response = await fetch(api);
    const catalogue = DesignEditionCatalog.parse(await response.json());
    expect(catalogue.choices).toHaveLength(11);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect((await fetch(api, "PATCH", `/api/v1/books/${BOOK}/cover`, { coverTemplate: herbariumCover, edition: "v1" })).status).toBe(400);
    book.setInteriorStyle({ body: { indent: 1.35 } });
    const applied = await fetch(api, "POST", endpoint, { expected: previous, next });
    expect(applied.status).toBe(200);
    expect(applied.headers.get("cache-control")).toContain("no-store");
    expect(DesignEditionCatalog.parse(await applied.json()).selected).toEqual(next);
    expect(book.snapshot().interiorStyle).toEqual({});
    expect(books.locks).toBeGreaterThanOrEqual(1);

    book.setInteriorStyle({ body: { indent: 1.2 } });
    const saved = book.snapshot();
    const stale = await fetch(api, "POST", endpoint, { expected: previous, next: previous });
    expect(stale.status).toBe(409);
    expect(stale.headers.get("cache-control")).toContain("no-store");
    expect(await stale.json()).toMatchObject({ code: "designEditionStale" });
    expect(book.snapshot()).toEqual(saved);
    expect((await fetch(api, "PATCH", `/api/v1/books/${BOOK}/cover`, { coverTemplate: previous.coverTemplate })).status).toBe(400);
    expect(book.snapshot()).toEqual(saved);
    expect((await fetch(api, "POST", endpoint, { expected: next, next: { interior: "unknown-new-style" } })).status).toBe(400);
    expect(book.snapshot()).toEqual(saved);
    const replay = await fetch(api, "POST", endpoint, { expected: next, next });
    expect(replay.status).toBe(200);
    expect(book.snapshot()).toEqual(saved);
    expect(uow.published).toEqual([]);
  });

  it("keeps saved identities readable with the switch off, denies selection and allows ordinary editing", async () => {
    const previous = identity();
    await service.selectDesignEdition(BOOK, owner, { expected: previous, next }, new MemPhotos(), true);
    const off = await setup({ enable: false, pilot: true });
    const closed = await fetch(off);
    expect(DesignEditionCatalog.parse(await closed.json())).toMatchObject({ selected: next, choices: [], canChoose: false, protected: { cover: true, interior: true } });
    expect((await fetch(off, "POST", endpoint, { expected: next, next: { coverTemplate: "velvetrubyv1" } })).status).toBe(409);
    expect(identity()).toEqual(next);
    expect((await fetch(off, "POST", endpoint, { expected: next, next: previous })).status).toBe(409);
    expect((await fetch(off, "PATCH", `/api/v1/books/${BOOK}/cover`, { title: "A simple title edit" })).status).toBe(200);
    expect(book.snapshot().title).toBe("A simple title edit");
    expect(identity()).toEqual(next);
    const on = await setup({ enable: true, pilot: true });
    expect((await fetch(on, "POST", endpoint, { expected: next, next: previous })).status).toBe(200);
    expect(identity()).toEqual(previous);
  });
});
