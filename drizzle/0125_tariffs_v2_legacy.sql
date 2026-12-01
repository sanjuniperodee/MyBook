-- Тарифы v2 (docs/features/tariffs-v2.md §9): перенос того, что купили до новых тарифов. Новых ограничений никому не
-- добавляем: заказанные книги и сделки с оплатой получают прежний тариф (hardcover / digital — без ограничений, условия
-- как договорились). Черновики без оплаты остаются без тарифа (plan = null): писать можно, заказать — после того как
-- менеджер продаст тариф. Что перенесено — в журнал действий.

-- 1. Заказанные книги: тариф — из заказа книги (последнего не отменённого, иначе последнего).
WITH src AS (
  SELECT DISTINCT ON ("book_id") "book_id", "plan"
  FROM "orders"
  ORDER BY "book_id", ("status" = 'cancelled'), "created_at" DESC
),
upd AS (
  UPDATE "books" b SET "plan" = src."plan"
  FROM src
  WHERE src."book_id" = b."id" AND b."plan" IS NULL
  RETURNING b."id", b."plan"
)
INSERT INTO "crm_audit" ("actor_id", "action", "entity", "entity_id", "details")
SELECT NULL, 'tariffs.legacy_books', 'book', NULL,
  jsonb_build_object(
    'reason', 'тарифы v2: заказанным книгам — тариф их заказа (прежний, без ограничений)',
    'books', count(*),
    'byPlan', coalesce((SELECT jsonb_object_agg("plan", n) FROM (SELECT "plan", count(*) n FROM upd GROUP BY "plan") t), '{}'::jsonb)
  )
FROM upd;
--> statement-breakpoint

-- 2. Сделки с оплатой (за вычетом возвратов) без заказа: каждой — право на книгу по прежнему тарифу договорённости.
-- Право сразу привязывается к черновику клиента без тарифа (самые свежие черновики — к самым свежим сделкам); черновика
-- нет — право свободно, клиент начнёт книгу сам.
WITH paid AS (
  SELECT d."id" AS "deal_id", d."client_id",
    CASE WHEN d."agreed_plan" IN ('hardcover', 'digital') THEN d."agreed_plan" ELSE 'hardcover' END AS "plan",
    row_number() OVER (PARTITION BY d."client_id" ORDER BY d."created_at" DESC, d."id") AS "rn"
  FROM "crm_deals" d
  JOIN (
    SELECT "deal_id", sum(CASE WHEN "kind" = 'refund' THEN -"amount" ELSE "amount" END) AS "net"
    FROM "crm_payments" GROUP BY "deal_id"
  ) p ON p."deal_id" = d."id"
  WHERE p."net" > 0 AND d."order_id" IS NULL AND d."client_id" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "book_entitlements" e WHERE e."deal_id" = d."id")
),
drafts AS (
  SELECT b."id" AS "book_id", b."user_id",
    row_number() OVER (PARTITION BY b."user_id" ORDER BY b."updated_at" DESC, b."id") AS "rn"
  FROM "books" b
  WHERE b."status" = 'draft' AND b."plan" IS NULL
    AND NOT EXISTS (SELECT 1 FROM "orders" o WHERE o."book_id" = b."id")
),
ins AS (
  INSERT INTO "book_entitlements" ("user_id", "plan", "source", "deal_id", "book_id", "used_at", "note")
  SELECT p."client_id", p."plan", 'legacy', p."deal_id", d."book_id", CASE WHEN d."book_id" IS NOT NULL THEN now() END,
    'Перенос 0125: оплата по сделке до тарифов v2 — прежний тариф, условия как договорились'
  FROM paid p
  LEFT JOIN drafts d ON d."user_id" = p."client_id" AND d."rn" = p."rn"
  RETURNING "id", "book_id", "plan"
),
upd AS (
  UPDATE "books" b SET "plan" = ins."plan"
  FROM ins
  WHERE ins."book_id" = b."id"
  RETURNING b."id"
)
INSERT INTO "crm_audit" ("actor_id", "action", "entity", "entity_id", "details")
SELECT NULL, 'tariffs.legacy_entitlements', 'book_entitlement', NULL,
  jsonb_build_object(
    'reason', 'тарифы v2: сделкам с оплатой без заказа — право на книгу по прежнему тарифу',
    'entitlements', (SELECT count(*) FROM ins),
    'linkedToDrafts', (SELECT count(*) FROM upd),
    'free', (SELECT count(*) FROM ins WHERE "book_id" IS NULL)
  );
