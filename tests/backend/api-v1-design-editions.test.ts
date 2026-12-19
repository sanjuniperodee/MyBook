import { beforeEach, describe, expect, it, vi } from "vitest";
import { DesignEditionCatalog } from "@mybook/contracts";
import { customCoversSnapshot, setCustomCovers } from "@/lib/book/cover-registry";
import { designEditionIds, OPEN_LETTER_COVER, OPEN_LETTER_INTERIOR } from "@/lib/book/design-edition-ids";
import { BooksService } from "@/modules/authoring/application/services";
import { Book, type BookViewer } from "@/modules/authoring/domain";
import { APP_CONFIG, loadConfig } from "../../apps/backend/src/core/config/app-config";
import { AUTHORING } from "../../apps/backend/src/modules/authoring/authoring.tokens";
import { FakeUow, MemBooks, MemFiles, MemPhotos, ids, noChapters, noQuestions, now, startBook, themes } from "../doubles/authoring";
import { fixtureBook } from "../fixtures/books";
import { legacyAuth, nestApi, type ApiFetch } from "./api";

vi.mock("@/server/container", () => ({ container: () => ({}) }));

const BOOK = "3f2b8c1e-7a4d-4e5f-9b6c-1d2e3f4a5b6c";
const OTHER_BOOK = "3f2b8c1e-7a4d-4e5f-9b6c-1d2e3f4a5b6d";
const OWNER = "11111111-2222-4333-8444-555555555555";
const OTHER = "11111111-2222-4333-8444-555555555556";
const STAFF = "11111111-2222-4333-8444-555555555557";
const endpoint = `/api/v1/books/${BOOK}/design-editions`;
const secondEndpoint = endpoint.replace(BOOK, OTHER_BOOK);
const production = { NODE_ENV: "production" };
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

async function setup({ env = production, user = OWNER }: { env?: NodeJS.ProcessEnv; user?: string | null } = {}) {
  const row = (candidate: Book) => ({ ...fixtureBook("classic", "a5", "ru").bundle.book, ...candidate.snapshot() });
  return nestApi({
    auth: legacyAuth({
      user: async () => user ? { id: user, name: "Owner", email: "", phone: null, locale: "ru", role: user === STAFF ? "admin" : "user", staffDisabled: false } : null,
      staff: async () => {},
    }, { permissions: ["clients.view", "clients.edit"], scope: "all" }),
    overrides: [
      [APP_CONFIG, loadConfig(env)],
      [AUTHORING, { books: service, photoRepository: new MemPhotos(), queries: {
        book: async () => row(book),
        visibleBook: async (id: string, viewer: BookViewer) => {
          const candidate = books.rows.get(id);
          return candidate?.isVisibleTo(viewer) ? row(candidate) : null;
        },
      } }],
    ],
  });
}

const fetch = (api: ApiFetch, method = "GET", path = endpoint, body?: unknown) =>
  api(new Request(`http://127.0.0.1:3044${path}`, { method, headers: { "content-type": "application/json", "x-mb-locale": "ru" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));

describe("edition selection HTTP, owner drafts only", () => {
  it("requires authentication and ownership; closed views are non-cacheable", async () => {
    const guest = await setup({ user: null });
    const unauth = await fetch(guest);
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("cache-control")).toContain("no-store");
    const legacyDenied = await fetch(guest, "GET", `/api/v1/books/${BOOK}/cover`);
    expect(legacyDenied.status).toBe(401);
    expect(legacyDenied.headers.get("cache-control")).toBeNull();
    expect((await fetch(await setup({ user: OTHER }))).status).toBe(404);
    const off = await setup({ env: { ...production, MYBOOK_DESIGN_EDITION_PILOT_BOOKS: OTHER_BOOK } });
    const response = await fetch(off);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(DesignEditionCatalog.parse(await response.json())).toMatchObject({ canChoose: false, choices: [], selected: identity() });
    expect((await fetch(off, "POST", endpoint, { expected: identity(), next })).status).toBe(409);
  });

  it("offers exactly the approved designs to two independent owners without writing on GET", async () => {
    const other = Book.restore(OTHER_BOOK, startBook({ userId: OTHER }).snapshot());
    await books.add(other, [], []);
    const expected = identity();
    const ownerApi = await setup();
    const otherApi = await setup({ user: OTHER });
    const letter = { coverTemplate: OPEN_LETTER_COVER, interior: OPEN_LETTER_INTERIOR };
    const exactChoices = [...designEditionIds.map(({ cover, interior }) => ({ coverTemplate: cover, interior })), letter];
    for (const [api, path] of [[ownerApi, endpoint], [otherApi, secondEndpoint]] as const) {
      const response = await fetch(api, "GET", path);
      expect(response.status).toBe(200);
      const view = DesignEditionCatalog.parse(await response.json());
      expect(view).toMatchObject({ canChoose: true, selected: expected, choices: exactChoices });
    }
    expect(book.snapshot()).toMatchObject(expected);
    expect(other.snapshot()).toMatchObject(expected);
    expect(uow.published).toEqual([]);
    expect((await fetch(ownerApi, "POST", secondEndpoint, { expected, next })).status).toBe(404);
    expect((await fetch(ownerApi, "POST", endpoint, { expected, next })).status).toBe(200);
    expect((await fetch(otherApi, "POST", secondEndpoint, { expected, next: letter })).status).toBe(200);
    expect(book.snapshot()).toMatchObject(next);
    expect(other.snapshot()).toMatchObject(letter);
  });

  it("never grants selection to a CRM editor or on an ordered book", async () => {
    const expected = identity();
    const staffApi = await setup({ user: STAFF });
    const staffResponse = await fetch(staffApi);
    expect(staffResponse.status).toBe(200);
    expect(DesignEditionCatalog.parse(await staffResponse.json())).toMatchObject({ canChoose: false, choices: [], selected: expected });
    expect((await fetch(staffApi, "POST", endpoint, { expected, next })).status).toBe(404);
    expect(identity()).toEqual(expected);
    const ordered = Book.restore(BOOK, { ...book.snapshot(), status: "ordered" });
    await books.save(ordered);
    const ownerApi = await setup();
    expect(DesignEditionCatalog.parse(await (await fetch(ownerApi)).json())).toMatchObject({ canChoose: false, choices: [], selected: expected });
    const locked = await fetch(ownerApi, "POST", endpoint, { expected, next });
    expect(locked.status).toBe(409);
    expect(await locked.json()).toMatchObject({ code: "bookLocked" });
    expect(ordered.snapshot()).toMatchObject(expected);
  });

  it("keeps developer and test instances off unless explicitly enabled", () => {
    expect(loadConfig({ NODE_ENV: "development" }).approvedDesignEditions).toBe(false);
    expect(loadConfig({ NODE_ENV: "test" }).approvedDesignEditions).toBe(false);
    expect(loadConfig({ NODE_ENV: "test", MYBOOK_DESIGN_EDITIONS_V1: "1" }).approvedDesignEditions).toBe(true);
    expect(loadConfig({ ...production, MYBOOK_DESIGN_EDITIONS_V1: "0" }).approvedDesignEditions).toBe(false);
  });

  it("hides an archived CRM collision and rejects stale choices without clearing layers", async () => {
    const registered = customCoversSnapshot();
    try {
      setCustomCovers([{
        data: {
          id: herbariumCover, name: { ru: "Старый CRM", kk: "Ескі CRM" }, mood: "tender",
          layout: { photo: { key: "designs/archived.jpg", width: 1200, height: 1800 }, focus: { x: .5, y: .5 }, zoom: 1, base: "#123456", back: "color" },
          textArea: { x: .1, y: .25, w: .8, h: .3 }, justify: "center",
          title: { font: "lora", size: .11, color: "#FFFFFF" },
          subtitle: { font: "lora", size: .055, color: "#FFFFFF" },
          names: { font: "lora", size: .04, color: "#FFFFFF" },
          spine: { font: "lora", color: "#FFFFFF" }, back: { font: "lora", color: "#FFFFFF" },
        },
        status: "hidden", rev: 2, position: 0,
      }]);
      const api = await setup();
      const view = DesignEditionCatalog.parse(await (await fetch(api)).json());
      expect(view.canChoose).toBe(true);
      expect(view.choices).toHaveLength(10);
      expect(view.choices.some((choice) => choice.coverTemplate === herbariumCover || choice.interior === herbariumPages)).toBe(false);
      book.setInteriorStyle({ body: { indent: 1.35 } });
      const saved = book.snapshot();
      for (const proposed of [next, { interior: herbariumPages }]) {
        expect((await fetch(api, "POST", endpoint, { expected: identity(), next: proposed })).status).toBe(400);
      }
      expect(book.snapshot()).toEqual(saved);
    } finally {
      setCustomCovers(registered);
    }
  });

  it("stores an explicit selection and blocks stale legacy PATCH or mismatched CAS before writing", async () => {
    const api = await setup();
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
    const off = await setup({ env: { ...production, MYBOOK_DESIGN_EDITIONS_V1: "0" } });
    const closed = await fetch(off);
    expect(DesignEditionCatalog.parse(await closed.json())).toMatchObject({ selected: next, choices: [], canChoose: false, protected: { cover: true, interior: true } });
    expect((await fetch(off, "POST", endpoint, { expected: next, next: { coverTemplate: "velvetrubyv1" } })).status).toBe(409);
    expect(identity()).toEqual(next);
    expect((await fetch(off, "POST", endpoint, { expected: next, next: previous })).status).toBe(409);
    expect((await fetch(off, "PATCH", `/api/v1/books/${BOOK}/cover`, { title: "A simple title edit" })).status).toBe(200);
    expect(book.snapshot().title).toBe("A simple title edit");
    expect(identity()).toEqual(next);
    const on = await setup();
    expect((await fetch(on, "POST", endpoint, { expected: next, next: previous })).status).toBe(200);
    expect(identity()).toEqual(previous);
  });
});

describe("explicit editorial folios: owner's saved selection under compare-and-set", () => {
  it("GET, cover-only change and a legacy POST never opt a book in", async () => {
    const api = await setup();
    const before = book.snapshot();
    const view = await (await fetch(api)).json();
    expect(view.folios).toEqual({ supported:"folios-v2", selected:null });
    expect(book.snapshot()).toEqual(before);
    expect((await fetch(api,"POST",endpoint,{expected:identity(),next:{coverTemplate:herbariumCover}})).status).toBe(200);
    expect((await fetch(api,"POST",endpoint,{expected:identity(),next:{interior:herbariumPages}})).status).toBe(200);
    expect((await (await fetch(api)).json()).folios.selected).toBeNull();
  });
  it("updates just the selected book, preserves overrides on same edition, refuses stale CAS and permits downgrade", async () => {
    const api = await setup();
    await fetch(api,"POST",endpoint,{expected:identity(),next});
    book.setInteriorStyle({display:{titleSize:20}});
    const initial = book.snapshot().interiorStyle;
    const select = (expected:"folios-v2"|null, next:"folios-v2"|null) =>
      fetch(api,"POST",endpoint,{expected:identity(),next:{interior:herbariumPages},folios:{expected,next}});
    expect((await select(null,"folios-v2")).status).toBe(200);
    expect(book.snapshot().interiorStyle).toEqual({...initial,folios:{revision:"folios-v2",interior:herbariumPages}});
    expect((await (await fetch(api)).json()).folios.selected).toBe("folios-v2");
    expect((await select(null,null)).status).toBe(409);
    expect((await select("folios-v2","folios-v2")).status).toBe(200);
    expect((await select("folios-v2",null)).status).toBe(200);
    expect(book.snapshot().interiorStyle).toEqual(initial);
  });
  it("rejects an ineligible target and missing interior; changing to a legacy design removes the old marker", async () => {
    const api=await setup(), marker={expected:null,next:"folios-v2"};
    expect((await fetch(api,"POST",endpoint,{expected:identity(),next:{interior:"classic"},folios:marker})).status).toBe(409);
    const invalid=await fetch(api,"POST",endpoint,{expected:identity(),next:{coverTemplate:herbariumCover},folios:marker});
    expect(invalid.status).toBeGreaterThanOrEqual(400);
    expect((await fetch(api,"POST",endpoint,{expected:identity(),next,folios:marker})).status).toBe(200);
    expect((await fetch(api,"POST",endpoint,{expected:identity(),next:{interior:"classic"},folios:{expected:"folios-v2",next:null}})).status).toBe(200);
    expect((await (await fetch(api)).json()).folios.selected).toBeNull();
  });
});
