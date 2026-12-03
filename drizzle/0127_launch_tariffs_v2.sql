-- Запуск тарифов v2 по просьбе владельца (03.12.2026): в «Ценах и тарифах» продаются Стандарт, Базовый и Премиум,
-- прежние «Твёрдая обложка» и «Электронная версия» сняты с продажи (их книги, заказы и договорённости остаются как были —
-- без ограничений, по прежним ценам). Только видимость: цены и остальные настройки владельца не меняются. Вернуть —
-- галочками «Продаётся» в «Ценах и тарифах». Что было — в журнал действий.
INSERT INTO "crm_settings" ("key", "value") VALUES ('catalog.overrides', '{}')
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
WITH old AS (
  SELECT "value"::jsonb -> 'plans' AS "plans" FROM "crm_settings" WHERE "key" = 'catalog.overrides'
),
upd AS (
  UPDATE "crm_settings" SET "updated_at" = now(), "value" = (
    SELECT jsonb_set(v, '{plans}', coalesce(v -> 'plans', '{}'::jsonb)
      || jsonb_build_object(
        'standard', coalesce(v -> 'plans' -> 'standard', '{}'::jsonb) || '{"hidden": false}',
        'basic', coalesce(v -> 'plans' -> 'basic', '{}'::jsonb) || '{"hidden": false}',
        'premium', coalesce(v -> 'plans' -> 'premium', '{}'::jsonb) || '{"hidden": false}',
        'hardcover', coalesce(v -> 'plans' -> 'hardcover', '{}'::jsonb) || '{"hidden": true}',
        'digital', coalesce(v -> 'plans' -> 'digital', '{}'::jsonb) || '{"hidden": true}'
      ))::text
    FROM (SELECT "value"::jsonb AS v) s
  )
  WHERE "key" = 'catalog.overrides'
  RETURNING "value"
)
INSERT INTO "crm_audit" ("actor_id", "action", "entity", "entity_id", "details")
SELECT NULL, 'pricing.launch_tariffs_v2', 'settings', 'catalog', jsonb_build_object('reason', 'запуск тарифов v2 по просьбе владельца 03.12.2026', 'before', old."plans", 'after', upd."value"::jsonb -> 'plans')
FROM old, upd;
