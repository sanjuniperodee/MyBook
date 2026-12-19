import { DesignEditionCatalog, type Output } from "@mybook/contracts";
import type { Locale } from "@/i18n/config";
import { coverName } from "@/i18n/labels";
import { activeFolioRevision } from "@/lib/book/editorial-edition/selection";
import { availableDesignEditions } from "@/lib/book/approved-design-editions";
import { customCover } from "@/lib/book/cover-registry";
import { getCoverTemplate } from "@/lib/book/covers";
import { hasEditionCover } from "@/lib/book/covers/openletter-rollout";
import { isEditionInterior, OPEN_LETTER_COVER, OPEN_LETTER_INTERIOR } from "@/lib/book/design-edition-ids";
import { getFormat } from "@/lib/book/formats";
import { coverArtUrl } from "@/lib/urls";
import type { BookViewer } from "../domain";
import type { BookRow } from "../infrastructure/queries";

export function buildDesignEditionsView(
  book: Pick<BookRow, "id" | "userId" | "status" | "format" | "coverTemplate" | "interior"> & Partial<Pick<BookRow, "interiorStyle">>,
  viewer: BookViewer,
  locale: Locale,
  enabled: boolean,
): Output<"designEditionsGet"> {
  const canChoose = enabled && book.userId === viewer.userId && book.status === "draft";
  const selections = canChoose ? [
    ...availableDesignEditions().map((edition) => ({ coverTemplate: edition.cover.id, interior: edition.interior.id })),
    ...(!customCover(OPEN_LETTER_COVER) ? [{ coverTemplate: OPEN_LETTER_COVER, interior: OPEN_LETTER_INTERIOR }] : []),
  ] : [];
  return DesignEditionCatalog.parse({
    version: "v1",
    ...(canChoose ? { folios: { supported: "folios-v2", selected: activeFolioRevision(book.interior, book.interiorStyle) } } : {}),
    canChoose,
    selected: { coverTemplate: book.coverTemplate, interior: book.interior },
    protected: { cover: hasEditionCover(book.coverTemplate), interior: isEditionInterior(book.interior) },
    choices: selections.map((edition) => ({
      ...edition,
      name: coverName(edition.coverTemplate, locale),
      coverImageUrl: coverArtUrl(getCoverTemplate(edition.coverTemplate), getFormat(book.format).id, true),
      openerImageUrl: `/api/books/${book.id}/pages-image?kind=chapter&w=640&design=${edition.interior}`,
    })),
  });
}
