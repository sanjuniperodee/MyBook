import { z } from "zod";
import { route, schemas, uuid, type RouteDef } from "./core";

const path = "/api/v1/books/{bookId}/design-editions";
const params = z.object({ bookId: uuid });
const editionId = z.string().min(1).max(40);

const FolioRevision = z.literal("folios-v2");

const DesignEditionIdentity = z.object({
  coverTemplate: editionId,
  interior: editionId,
}).strict().register(schemas, { id: "DesignEditionIdentity" });

const DesignEditionChoice = DesignEditionIdentity.extend({
  name: z.string().min(1),
  coverImageUrl: z.string().min(1),
  openerImageUrl: z.string().min(1),
}).register(schemas, { id: "DesignEditionChoice" });

export const DesignEditionCatalog = z.object({
  version: z.literal("v1"),
  folios: z.object({ supported: FolioRevision, selected: FolioRevision.nullable() }).optional(),
  canChoose: z.boolean(),
  selected: DesignEditionIdentity,
  protected: z.object({ cover: z.boolean(), interior: z.boolean() }),
  choices: z.array(DesignEditionChoice),
}).register(schemas, { id: "DesignEditionCatalog" });

export const DesignEditionSelection = z.object({
  folios: z.object({ expected: FolioRevision.nullable(), next: FolioRevision.nullable() }).strict().optional(),
  expected: DesignEditionIdentity,
  next: DesignEditionIdentity.partial().refine((next) => next.coverTemplate !== undefined || next.interior !== undefined),
}).strict().refine((s) => !s.folios || s.next.interior !== undefined, { message: "Select the interior explicitly when changing printed folios" }).register(schemas, { id: "DesignEditionSelection" });

export const designEditionRoutes = {
  designEditionsGet: route({
    method: "GET", path, params, auth: "user", tag: "cover",
    summary: "Редакции обложки и страниц, доступные владельцу книги",
    response: DesignEditionCatalog,
  }),
  designEditionsApply: route({
    method: "POST", path, params, auth: "user", tag: "cover",
    summary: "Явная смена оформления книги с проверкой открытой версии",
    body: DesignEditionSelection, response: DesignEditionCatalog,
  }),
} satisfies Record<string, RouteDef>;
