/** Таблицы модуля integrations: мост MyBooks ↔ Sauda (src/modules/integrations/sauda, README там же). */
import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

/** Вид связанной записи: клиент, сделка, заметка, задача, платёж (сделки или заказа), заказ. */
export type SaudaEntity = "contact" | "deal" | "note" | "task" | "payment" | "order";

/**
 * Пары «запись MyBooks ↔ запись Sauda». mybooks_id — первичный ключ записи MyBooks строкой (как externalId в Sauda),
 * sauda_id — id записи в Sauda. Одна запись — одна пара в каждую сторону. origin — где запись родилась (у платежа одно
 * место рождения: деньги не сливаются), origin_version — версия записи Sauda после последней синхронизации (If-Match и
 * отсев устаревших вебхуков).
 */
export const saudaLinks = pgTable(
  "sauda_links",
  {
    entity: text("entity").$type<SaudaEntity>().notNull(),
    mybooksId: text("mybooks_id").notNull(),
    saudaId: uuid("sauda_id").notNull(),
    origin: text("origin").$type<"mybooks" | "sauda">().notNull().default("mybooks"),
    originVersion: integer("origin_version"),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.entity, t.mybooksId] }), uniqueIndex("sauda_links_sauda_idx").on(t.entity, t.saudaId)],
);

/**
 * Очередь отправки в Sauda: одна строка на запись (повторные правки склеиваются — отправляется состояние, а не разница).
 * event_id — id последнего события outbox по записи (ключ Idempotency-Key). Повторы — до успеха с растущей паузой.
 */
export const saudaOutbound = pgTable(
  "sauda_outbound",
  {
    entity: text("entity").$type<SaudaEntity>().notNull(),
    mybooksId: text("mybooks_id").notNull(),
    /** upsert — отправить состояние; delete — запись удалена в MyBooks (платёж — сторно в Sauda). */
    op: text("op").$type<"upsert" | "delete">().notNull().default("upsert"),
    eventId: uuid("event_id").notNull(),
    attempts: integer("attempts").notNull().default(0),
    availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.entity, t.mybooksId] }), index("sauda_outbound_due_idx").on(t.availableAt)],
);

/** Принятые вебхуки Sauda: повтор по X-Sauda-Event-Id отбрасывается; хранятся 30 дней. */
export const saudaInbound = pgTable(
  "sauda_inbound",
  {
    eventId: text("event_id").primaryKey(),
    type: text("type").notNull(),
    /** applied — применено; echo — правка самого моста; stale — проиграло более поздней правке; skipped — не наше. */
    outcome: text("outcome").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sauda_inbound_received_idx").on(t.receivedAt)],
);

/**
 * Итог сценария 1 (provision) по сделке Sauda: повтор вызова возвращает тот же ответ, пока ссылка «задайте пароль»
 * действует. Ссылка — секрет (encryptSecret), в ответах и журналах не печатается.
 */
export const saudaProvisions = pgTable("sauda_provisions", {
  saudaDealId: uuid("sauda_deal_id").primaryKey(),
  dealId: uuid("deal_id").notNull(),
  userId: uuid("user_id").notNull(),
  login: text("login").notNull(),
  locale: text("locale", { enum: ["ru", "kk"] }).notNull().default("ru"),
  accessLinkEnc: text("access_link_enc"),
  accessExpiresAt: timestamp("access_expires_at", { withTimezone: true }),
  rights: jsonb("rights").$type<{ plan: string; books: number; issued: number }>().notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
