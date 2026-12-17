import type { Logger, UnitOfWork } from "@/shared/application";
import { encryptSecret, decryptSecret } from "@/shared/crypto";
import { SaudaApiError } from "./sauda/application/api";
import { SaudaInbound } from "./sauda/application/inbound";
import { SaudaOrderPay } from "./sauda/application/orderpay";
import { SAUDA_CHANGED, SaudaOutbound, type SaudaChanged } from "./sauda/application/outbound";
import type { AsSauda, MyBooksWriter } from "./sauda/application/ports";
import { SaudaProvision } from "./sauda/application/provision";
import { SaudaPusher } from "./sauda/application/push";
import { SaudaReconcile } from "./sauda/application/reconcile";
import { settingsView, type SaudaSettingsView } from "./sauda/application/connection";
import { parseSettings, SAUDA_SETTING_KEYS, settingsReader, type SaudaSettingsSource } from "./sauda/application/settings";
import { SaudaHttpClient } from "./sauda/infrastructure/http";
import { DrizzleInboundLog, DrizzleLinkStore, DrizzleOutboundQueue, DrizzleProvisionStore, markSaudaOrigin } from "./sauda/infrastructure/persistence";
import { DrizzleMyBooksRecords } from "./sauda/infrastructure/records";

export { SAUDA_CHANGED, type SaudaChanged };
export type { MyBooksWriter } from "./sauda/application/ports";
export type { SaudaSettingKey } from "./sauda/application/settings";
export type { ReconcileReport } from "./sauda/application/reconcile";
export type { DrainReport } from "./sauda/application/outbound";
export { describe as describeDiscrepancies } from "./sauda/domain/reconcile";
export { describeStuck } from "./sauda/application/outbound";
export { connectionSettings, parseConnectionCode, SAUDA_CODE_PREFIX, switchValues, type SaudaConnection, type SaudaSettingsView } from "./sauda/application/connection";

export interface IntegrationsDeps {
  uow: UnitOfWork;
  logger: Logger;
  /** Настройки sauda.* («Интеграции», контекст «Рабочее пространство»). */
  settings: SaudaSettingsSource;
  /** Запись правок из Sauda в MyBooks — через фасады других модулей (корень композиции). */
  mybooks: MyBooksWriter;
}

/**
 * Мост MyBooks ↔ Sauda CRM (README.md в sauda/). Выключен по умолчанию (sauda.enabled = off): триггеры не пишут
 * события, вебхуки принимаются без применения, страница оплаты заказа работает через Kaspi MyBooks.
 */
export class SaudaBridge {
  readonly outbound: SaudaOutbound;
  readonly inbound: SaudaInbound;
  readonly provision: SaudaProvision;
  readonly orderPay: SaudaOrderPay;
  readonly reconcile: SaudaReconcile;
  readonly #inboundLog = new DrizzleInboundLog();
  readonly #settings: ReturnType<typeof settingsReader>;
  readonly #source: SaudaSettingsSource;

  constructor(deps: IntegrationsDeps) {
    this.#source = deps.settings;
    const settings = (this.#settings = settingsReader(deps.settings));
    const api = new SaudaHttpClient(async () => {
      const s = await settings();
      return { baseUrl: s.baseUrl, apiKey: s.apiKey };
    });
    const links = new DrizzleLinkStore();
    const records = new DrizzleMyBooksRecords();
    // Запись из Sauda — одной единицей работы (события агрегатов сохраняются) с пометкой origin='sauda'.
    const asSauda: AsSauda = (fn) =>
      deps.uow.run(async () => {
        await markSaudaOrigin();
        return fn();
      });
    const pusher = new SaudaPusher(api, links, records, settings, deps.logger);
    this.outbound = new SaudaOutbound(new DrizzleOutboundQueue(), pusher, settings, deps.logger);
    this.inbound = new SaudaInbound(api, links, this.#inboundLog, records, deps.mybooks, asSauda, settings, deps.logger);
    this.provision = new SaudaProvision(api, links, new DrizzleProvisionStore(), this.inbound, deps.mybooks, asSauda, { seal: encryptSecret, open: decryptSecret }, settings, deps.logger);
    this.inbound.provisionByTag = (d) => this.provision.byTag(d);
    this.inbound.provisionByPayment = (id) => this.provision.byPayment(id);
    this.orderPay = new SaudaOrderPay(api, pusher, records, settings);
    this.reconcile = new SaudaReconcile(api, records, settings);
  }

  /** Мост включён и настроен (флаг, адрес и ключ). */
  async enabled(): Promise<boolean> {
    return (await this.#settings()).enabled;
  }

  /** Настройки моста для «Интеграции → Sauda» (без кэша: сразу после сохранения). Секреты — маской. */
  async status(): Promise<SaudaSettingsView> {
    return settingsView(await this.#source.getMany([...SAUDA_SETTING_KEYS]));
  }

  /**
   * «Проверить соединение»: лёгкий GET публичного API Sauda ключом моста (статусы заказов) по только что сохранённым
   * настройкам, мимо кэша. Ошибка — текстом для владельца.
   */
  async checkConnection(): Promise<{ ok: true; orderStatuses: number } | { ok: false; error: string }> {
    const s = parseSettings(await this.#source.getMany([...SAUDA_SETTING_KEYS]));
    if (!s.baseUrl || !s.apiKey) return { ok: false, error: "Нет адреса Sauda или ключа API — вставьте код подключения" };
    try {
      const statuses = await new SaudaHttpClient(async () => ({ baseUrl: s.baseUrl, apiKey: s.apiKey })).listOrderStatuses();
      return { ok: true, orderStatuses: statuses.length };
    } catch (err) {
      return { ok: false, error: connectionError(err) };
    }
  }

  /** Чистка журнала принятых вебхуков (повторы Sauda приходят в пределах суток). */
  purgeInbound(olderThanDays = 30) {
    return this.#inboundLog.purge(olderThanDays);
  }
}

/** Публичный фасад контекста «Интеграции»: мосты с внешними системами (сейчас — Sauda CRM). */
export class IntegrationsModule {
  readonly sauda: SaudaBridge;

  constructor(deps: IntegrationsDeps) {
    this.sauda = new SaudaBridge(deps);
  }
}

function connectionError(err: unknown): string {
  if (SaudaApiError.is(err)) {
    if (err.status === 401) return "Sauda не принимает ключ API (отозван, истёк или скопирован не целиком)";
    if (err.status === 403) return "У ключа API нет прав на чтение заказов Sauda";
    if (err.status === 0) return err.message;
    return `Sauda ответила ${err.status} ${err.code}`;
  }
  return err instanceof Error ? err.message : String(err);
}
