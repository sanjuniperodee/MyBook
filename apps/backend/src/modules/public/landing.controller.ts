import { Controller, Inject, Param, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { Output } from "@mybook/contracts";
import type { StaffMember } from "../../core/auth/staff";
import { CurrentStaff } from "../../core/auth/staff.decorators";
import { header } from "../../core/http/request";
import { Endpoint } from "../../core/http/endpoint";
import { SiteRoute } from "../../core/http/site-route";
import { formFiles, readMultipartForm } from "../crm-site/crm-site.helpers";
import { PUBLIC_PORTS, type PublicPorts } from "./public.tokens";

const UPLOAD_ERRORS = {
  type: "Нужен файл MP4 (видео), JPEG, PNG или WebP",
  size: "Файл слишком большой: видео — до 40 МБ, картинка — до 3 МБ",
} as const;

/**
 * Лендинг «Книга о тех, кого любишь» (главная и /podarok): настройки для сайта (API v1), файлы из хранилища с вечным
 * кэшем и загрузка файлов из CRM («Ссылки и каналы» → «Лендинг» → «Настройки», право «Промокоды и ссылки»).
 */
@Controller()
export class LandingController {
  constructor(@Inject(PUBLIC_PORTS) private readonly ports: PublicPorts) {}

  @Endpoint("webLandingConfig")
  async config(): Promise<Output<"webLandingConfig">> {
    return { ...(await this.ports.landingConfig()) };
  }

  @SiteRoute("GET", "/api/landing-media/{name}", { auth: "none" })
  async media(@Param("name") name: string, @Req() req: FastifyRequest): Promise<Response> {
    const ctrl = new AbortController();
    req.raw.once("close", () => ctrl.abort());
    const res = await this.ports.serveLandingMedia(name, { range: header(req, "range") ?? null, ifNoneMatch: header(req, "if-none-match") ?? null, signal: ctrl.signal });
    return res ?? new Response(null, { status: 404 });
  }

  @SiteRoute("POST", "/api/admin/landing-media", { auth: "staff" })
  async upload(@CurrentStaff() staff: StaffMember, @Req() req: FastifyRequest): Promise<Response> {
    if (!staff.context.can("promo.manage")) return Response.json({ error: "Нет доступа" }, { status: 403 });
    let form;
    try {
      form = await readMultipartForm(req);
    } catch {
      return Response.json({ error: UPLOAD_ERRORS.size }, { status: 400 });
    }
    const [file] = formFiles(form, "file");
    if (!file) return Response.json({ error: UPLOAD_ERRORS.type }, { status: 400 });
    const r = await this.ports.uploadLandingMedia({ name: file.name, mime: file.mime, data: file.data });
    if ("error" in r) return Response.json({ error: UPLOAD_ERRORS[r.error] }, { status: 400 });
    return Response.json(r);
  }
}
