# Printed folios, revision 2

The 11 approved interior IDs retain their original immutable defaults and chapter openers. This version changes title, ordinary photo pages and TOC only. An author choosing a revision on an eligible, editable book saves `interior_style.folios = { revision: "folios-v2", interior: "<exact interior id>" }`. Opening or rebuilding an existing book does not opt it in. No migration or bulk update.

## Native readers and format

* The server's `bookInterior` and the shared reader resolve the same style. Render-only profiles in `src/lib/book/editorial-edition` supply square vector plates and trim-relative millimetre geometry. TOC rows still use `bookToc` and the print pass's actual numbers.
* Photo slots still use the original `photoPagePlan` (including the caption metrics); mounts do not change image rect, page fit, focal point or photo order. A deliberate full-bleed image remains full-bleed, without a stamp. If the author chose a custom frame, keep it.
* No script, remote image, layout-time random value or commercial font is introduced.

## Choice and rollback

Feature-detect **top-level** `folios` on the fresh owner catalog, not a client flag. If absent, use the old contract. When present, `selected` is either `null` or `"folios-v2"`. Only eligible options returned by the catalog may receive the new revision. Ordinary **explicit** interior selection posts:

```json
{
  "expected": {"coverTemplate":"<saved cover>", "interior":"<saved interior>"},
  "next": {"interior":"herbariumopalv1-pages"},
  "folios": {"expected":null, "next":"folios-v2"}
}
```

For a deliberate return, send the same shape with `folios.expected:"folios-v2"` and `folios.next:null`. The request is owner/draft/feature-checked and compared under the existing row lock; on 409 refetch and ask before applying current intent. A plain GET, cover-only change or legacy interior POST cannot upgrade the book. Upgrading just the revision preserves existing author options. Switching the interior design keeps the previous contract: clear only the old interior's layers. No second catalog, no automatic POST on mount.

## Coordinated release

1. Generate and verify the normal OpenAPI artifact: `node --import tsx scripts/contracts/generate.ts`. Run the tests below.
2. Generate the backend shared bundle. Example for local checks only:
   `node scripts/packages/build-shared.mjs 0.0.0-folios-v2-candidate ../mybook-shared-candidate`.
3. In a **separate web checkout** synchronize using `SHARED_FROM=<absolute unpacked bundle> node scripts/sync-shared.mjs`. This project's shared source is vendored and is not an npm dependency. The old Web version verified during review was 0.1.542. The release must pin the **real** new published version (not the example version) in `.mybook-shared-version`. Rebuild the normal web reader/selector; verify both editor modes can preview selected art immediately and after reopening.
4. Do not advertise v2 in a client that still draws v1. Roll backend and the tested synchronized clients in the usual release path. Do not bulk-rewrite books to emulate choice. A saved v2 book needs the new PDF/HTML readers even after generation of new v2 selections is turned off.
5. Run a synthetic owner draft from selection through refresh, export and explicit rollback in the release environment; include a second user/draft, disabled feature and stale version. Mobile consumers must pass the same compatibility check or leave the new selector unavailable there. No live deploy, flag or DB write was part of this patch.

Test commands:
```sh
npm run typecheck
npx vitest run tests/editorial-folios-v2.test.ts tests/backend/api-v1-design-editions.test.ts tests/design-edition-readers.test.tsx tests/design-edition-native-pdf.test.ts tests/backend/api-v1.test.ts tests/web-boundary.test.ts
```

Local print evidence on the review commit: A5 (RU) and square (KK), each of the 11 themes. 22 complete old fixture books (242 pages) rendered identically to clean master at 72 dpi. In each new fixture only title, TOC and ordinary photo changed: both chapter-start pages, text pages and a full-bleed photo remained pixel-identical. TOC 5/8 checked against the first-pass PDF callbacks. A separate role fixture also checked 42-entry TOCs spanning 2–3 pages and stable image matrices. These are deterministic synthetic books, not a physical press proof or an authenticated production check.
