import type { Logger, UnitOfWork } from "@/shared/application";
import { encryptSecret, decryptSecret } from "@/shared/crypto";
import { SaudaInbound } from "./sauda/application/inbound";
import { SaudaOrderPay } from "./sauda/application/orderpay";
import { SAUDA_CHANGED, SaudaOutbound, type SaudaChanged } from "./sauda/application/outbound";
import type { AsSauda, MyBooksWriter } from "./sauda/application/ports";
import { SaudaProvision } from "./sauda/application/provision";
import { SaudaPusher } from "./sauda/application/push";
import { SaudaReconcile } from "./sauda/application/reconcile";
import { settingsReader, type SaudaSettingsSource } from "./sauda/application/settings";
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

  constructor(deps: IntegrationsDeps) {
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
    this.orderPay = new SaudaOrderPay(api, pusher, records, settings);
    this.reconcile = new SaudaReconcile(api, records, settings);
  }

  /** Мост включён и настроен (флаг, адрес и ключ). */
  async enabled(): Promise<boolean> {
    return (await this.#settings()).enabled;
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
