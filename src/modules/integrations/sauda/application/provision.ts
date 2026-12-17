import { SAUDA_HEADERS, verifySauda } from "../domain/signature";
import { isVersionConflict, type SaudaApi, type SaudaDeal } from "./api";
import { numberField, primaryContactId, primaryPhone, stringField, type SaudaInbound } from "./inbound";
import type { AsSauda, BridgeLogger, LinkStore, MyBooksWriter, SettingsReader } from "./ports";

/** Выдача доступа по сделке Sauda (sauda_provisions): повтор сценария отдаёт ту же ссылку, пока она действует. */
export interface ProvisionRecord {
  saudaDealId: string;
  dealId: string;
  userId: string;
  login: string;
  /** Язык кабинета клиента (ссылка на кабинет — с его префиксом). */
  locale: "ru" | "kk";
  /** Ссылка «задайте пароль», зашифрованная ключом настроек (в базе открытой не лежит). */
  accessLinkEnc: string | null;
  accessExpiresAt: Date | null;
  rights: { plan: string; books: number; issued: number };
}

export interface ProvisionStore {
  get(saudaDealId: string): Promise<ProvisionRecord | null>;
  save(r: ProvisionRecord): Promise<void>;
}

export interface Sealer {
  seal(plain: string): string;
  /** null — не расшифровать (сменился ключ): тогда выпускается новая ссылка. */
  open(sealed: string): string | null;
}

export interface ProvisionResult {
  status: number;
  body: { clientUrl: string; accessLink: string; login: string } | { error: string };
}

/** Ссылка «задайте пароль» действует трое суток — как у доступа после оплаты счёта из чата. */
export const ACCESS_LINK_HOURS = 72;
/** Ссылку, которой осталось жить меньше часа, при повторе не отдаём — выпускаем новую. */
const REUSE_MARGIN_MS = 3600_000;

const fail = (status: number, error: string): ProvisionResult => ({ status, body: { error } });

/**
 * Сценарий 1 (POST /api/v1/integrations/sauda/provision): действие сценария Sauda call_webhook после оплаты сделки.
 * Подпись — та же схема, что у вебхуков (секрет узла сценария = sauda.provisionSecret). Тело — `{ "dealId": "<id сделки
 * Sauda>" }`; всё остальное мост читает из Sauda сам: контакт и номер, тариф и число книг из полей договорённости.
 *
 * Находит или заводит клиента MyBooks по номеру, привязывает к нему зеркало сделки, выдаёт права на книги (тариф × книг,
 * идемпотентно по сделке) и отвечает `{ clientUrl, accessLink, login }` — это переменные ответ.* для шаблона сообщения.
 * Повтор с тем же dealId — тот же клиент, те же права и та же ссылка (пока она действует).
 */
export class SaudaProvision {
  constructor(
    private readonly api: Pick<SaudaApi, "getDeal" | "getContact" | "updateDeal" | "addDealNote" | "removeDealTag">,
    private readonly links: LinkStore,
    private readonly store: ProvisionStore,
    private readonly inbound: Pick<SaudaInbound, "clientFor" | "mirrorDeal">,
    private readonly writer: MyBooksWriter,
    private readonly asSauda: AsSauda,
    private readonly sealer: Sealer,
    private readonly settings: SettingsReader,
    private readonly logger: BridgeLogger,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async handle(raw: string, header: (name: string) => string | null): Promise<ProvisionResult> {
    const s = await this.settings();
    const verdict = verifySauda(s.provisionSecret, header(SAUDA_HEADERS.timestamp), header(SAUDA_HEADERS.signature), raw, this.now().getTime());
    if (verdict !== "ok") {
      this.logger.warn("provision Sauda отклонён", { verdict });
      return fail(401, verdict);
    }
    if (!s.enabled) return fail(503, "disabled");
    const dealId = parseDealId(raw);
    if (!dealId) return fail(400, "bad_payload");
    try {
      return await this.provision(dealId);
    } catch (err) {
      this.logger.error("provision Sauda не выполнен", err, { saudaDealId: dealId });
      // 5xx — сценарий Sauda повторит шаг; повтор безопасен.
      return fail(500, "failed");
    }
  }

  async provision(saudaDealId: string): Promise<ProvisionResult> {
    const s = await this.settings();
    const now = this.now();
    const before = await this.store.get(saudaDealId);
    const reuse = before?.accessLinkEnc && before.accessExpiresAt && before.accessExpiresAt.getTime() - now.getTime() > REUSE_MARGIN_MS ? this.sealer.open(before.accessLinkEnc) : null;
    if (before && reuse) {
      const body = { clientUrl: this.writer.clientUrl(before.locale), accessLink: reuse, login: before.login };
      await this.saveToDeal(saudaDealId, body);
      return { status: 200, body };
    }

    const d = await this.api.getDeal(saudaDealId);
    if (!d) return fail(404, "deal_not_found");
    const plan = stringField(d.custom, s.mapping.dealFields.plan);
    if (!plan || !this.writer.isPlan(plan)) return fail(422, "no_plan");
    const books = Math.max(1, Math.min(50, Math.round(numberField(d.custom, s.mapping.dealFields.books) ?? 1)));
    const contactId = primaryContactId(d);
    const contact = contactId ? await this.api.getContact(contactId) : null;
    const phone = contact ? primaryPhone(contact) : null;
    if (!contact || !phone) return fail(422, "no_phone");
    const locale = contact.language === "kk" ? "kk" : "ru";

    // Клиент: прежняя выдача → пара контакта → ровно один клиент с этим номером → новый аккаунт.
    let userId = before?.userId ?? (await this.inbound.clientFor(contact));
    if (!userId) {
      const found = await this.writer.clientsByPhone(phone);
      if (found.length > 1) return fail(409, "several_accounts");
      // Номер записан у другого клиента (другой телефон, заказ) — новый аккаунт стал бы дублем человека: решает менеджер.
      if (!found.length && (await this.writer.clientsByOtherPhones(phone)).length) return fail(409, "phone_on_other_account");
      const made = found[0] ?? (await this.asSauda(() => this.writer.createClient({ name: contact.name.trim() || phone, phone, locale, assigneeId: s.members.user(d.ownerMemberId) })));
      if ("id" in made) userId = made.id;
      else {
        // Логин с этим номером занят: параллельный повтор того же шага успел завести клиента — берём его, если он один.
        const again = await this.writer.clientsByPhone(phone);
        if (again.length !== 1) return fail(409, "login_taken");
        userId = again[0].id;
      }
      await this.links.save({ entity: "contact", mybooksId: userId, saudaId: contact.id, origin: "sauda", originVersion: contact.version }).catch((err) => this.logger.warn("пара контакта не записана", { error: String(err) }));
    }

    const dealLink = await this.links.bySauda("deal", d.id);
    const mybooksDealId = dealLink?.mybooksId ?? (await this.inbound.mirrorDeal(d, s));
    if (!mybooksDealId) return fail(409, "deal_not_mirrored");
    const client = userId;
    const rights = await this.asSauda(async () => {
      await this.writer.linkDealClient(mybooksDealId, client);
      await this.writer.setAgreedPlan(mybooksDealId, plan);
      return this.writer.issueRights({ dealId: mybooksDealId, userId: client, plan, books });
    });
    const link = await this.writer.accessLink(client, ACCESS_LINK_HOURS * 3600_000);
    await this.store.save({
      saudaDealId: d.id,
      dealId: mybooksDealId,
      userId: client,
      login: link.login,
      locale,
      accessLinkEnc: this.sealer.seal(link.url),
      accessExpiresAt: new Date(now.getTime() + ACCESS_LINK_HOURS * 3600_000),
      rights: { plan, books, issued: (before?.rights.issued ?? 0) + rights.issued },
    });
    const body = { clientUrl: this.writer.clientUrl(locale), accessLink: link.url, login: link.login };
    await this.saveToDeal(d.id, body);
    this.logger.info("Sauda: доступ выдан", { saudaDealId: d.id, dealId: mybooksDealId, books, issued: rights.issued });
    return { status: 200, body };
  }

  /**
   * Тег «завести кабинет» на сделке (сценарий Sauda: call_webhook в черновиках Sauda недоступен, add_tag — да). Доступ
   * выдаётся тем же provision; отказ по делу (несколько аккаунтов, нет тарифа…) — заметкой в сделке. Тег снимается в
   * обоих случаях (менеджер исправит и поставит снова); сбой — исключение: тег остаётся, Sauda повторит доставку вебхука.
   */
  async byTag(d: SaudaDeal): Promise<string> {
    const tag = (await this.settings()).mapping.provisionTagId;
    if (!tag) return "provision_off";
    const r = await this.provision(d.id);
    const code = r.status === 200 ? null : String((r.body as { error?: unknown }).error ?? `http_${r.status}`);
    if (code) await this.api.addDealNote(d.id, provisionFailureNote(code), `mybooks:provision-failed:${d.id}:${code}`);
    await this.api.removeDealTag(d.id, tag);
    return code ? `provision_${code}` : "provisioned";
  }

  /**
   * Оплата в Sauda по сделке, у которой в MyBooks ещё нет клиента (сценарий 1: предоплата → кабинет). Выдача — тем же
   * provision, один раз на сделку: следующие платежи (доплата) кабинет не трогают. Отказ по делу — заметкой в сделке,
   * менеджер исправит и поставит тег «завести кабинет».
   */
  async byPayment(saudaDealId: string): Promise<string> {
    if (await this.store.get(saudaDealId)) return "provision_done";
    const r = await this.provision(saudaDealId);
    const code = r.status === 200 ? null : String((r.body as { error?: unknown }).error ?? `http_${r.status}`);
    if (code) await this.api.addDealNote(saudaDealId, provisionFailureNote(code), `mybooks:provision-failed:${saudaDealId}:${code}`);
    return code ? `provision_${code}` : "provisioned";
  }

  /**
   * Кабинет и разовая ссылка — в свои поля сделки Sauda ключом моста (до ответа): шаги set_field и шаблоны сообщений
   * Sauda переменных {ответ.*} не видят. Правка приходит вебхуком эхом и отбрасывается. Не вышло — 5xx, сценарий повторит шаг.
   */
  private async saveToDeal(saudaDealId: string, out: { clientUrl: string; accessLink: string }): Promise<void> {
    const f = (await this.settings()).mapping.dealFields;
    const values: Record<string, string> = { [f.cabinetUrl]: out.clientUrl, [f.accessLink]: out.accessLink };
    for (let i = 0; ; i++) {
      const cur = await this.api.getDeal(saudaDealId);
      if (!cur) return;
      const changed = Object.fromEntries(Object.entries(values).filter(([k, v]) => cur.custom[k] !== v));
      if (!Object.keys(changed).length) return;
      try {
        await this.api.updateDeal(cur.id, cur.version, { custom: changed }, `mybooks:provision:${cur.id}:${cur.version}`);
        return;
      } catch (e) {
        if (!isVersionConflict(e) || i >= 2) throw e;
      }
    }
  }
}

function parseDealId(raw: string): string | null {
  try {
    const v = JSON.parse(raw) as { dealId?: unknown };
    return typeof v?.dealId === "string" && /^[0-9a-f-]{36}$/i.test(v.dealId) ? v.dealId : null;
  } catch {
    return null;
  }
}

const FAILURE_TEXT: Record<string, string> = {
  several_accounts: "у этого номера несколько аккаунтов MyBooks — выберите клиента в CRM MyBooks",
  phone_on_other_account: "номер записан у другого клиента MyBooks (другой телефон или заказ) — проверьте, тот ли это человек",
  login_taken: "логин с этим номером в MyBooks занят — проверьте клиента в CRM MyBooks",
  no_plan: "в сделке не выбран тариф",
  no_phone: "у контакта сделки нет телефона",
  deal_not_found: "сделка не найдена",
  deal_not_mirrored: "сделку не удалось перенести в MyBooks",
};

/** Заметка в сделке Sauda: почему кабинет не заведён (сотрудникам). */
export function provisionFailureNote(code: string): string {
  return `Кабинет MyBooks не заведён: ${FAILURE_TEXT[code] ?? code}. Исправьте и снова запустите «Завести кабинет».`;
}
