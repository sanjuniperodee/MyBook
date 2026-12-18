import { Controller, Inject } from "@nestjs/common";
import type { Parsed } from "@mybook/contracts";
import type { Locale } from "@/i18n/config";
import type { BookRow, BookViewer } from "@/modules/authoring";
import { buildDesignEditionsView } from "@/modules/authoring/ui/design-editions-view";
import { APP_CONFIG, type AppConfig } from "../../core/config/app-config";
import { ApiError } from "../../core/errors/api-error";
import { Input, RequestLocale } from "../../core/http/decorators";
import { Endpoint } from "../../core/http/endpoint";
import { AUTHORING, type AuthoringFacade } from "./authoring.tokens";
import { AccessibleBook, BookAccess, BookAccessViewer } from "./book-access.guard";

const noStore = { "Cache-Control": "private, no-store" };

@Controller()
export class DesignEditionsController {
  constructor(
    @Inject(AUTHORING) private readonly authoring: AuthoringFacade,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private enabledFor(bookId: string): boolean {
    if (this.config.approvedDesignEditions !== true) return false;
    const pilot = this.config.approvedDesignEditionPilotBooks;
    // A non-empty pilot list remains an explicit operator restriction.
    return !pilot?.length || pilot.includes(bookId);
  }

  @Endpoint("designEditionsGet")
  @BookAccess("read")
  get(@AccessibleBook() book: BookRow, @BookAccessViewer() viewer: BookViewer, @RequestLocale() locale: Locale): Response {
    return Response.json(buildDesignEditionsView(book, viewer, locale, this.enabledFor(book.id)), { headers: noStore });
  }

  @Endpoint("designEditionsApply")
  @BookAccess("edit")
  async apply(
    @AccessibleBook() book: BookRow,
    @BookAccessViewer() viewer: BookViewer,
    @Input() input: Parsed<"designEditionsApply">,
    @RequestLocale() locale: Locale,
  ): Promise<Response> {
    if (book.userId !== viewer.userId) throw new ApiError(404, "bookNotFound");
    const enabled = this.enabledFor(book.id);
    await this.authoring.books.selectDesignEdition(input.bookId, viewer, input.body, this.authoring.photoRepository, enabled);
    const updated = await this.authoring.queries.visibleBook(input.bookId, viewer);
    if (!updated) throw new ApiError(404, "bookNotFound");
    return Response.json(buildDesignEditionsView(updated, viewer, locale, enabled), { headers: noStore });
  }
}
