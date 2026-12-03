-- Тарифы v2: код «premium» теперь у нового Премиума (49 900, допэкземпляр 19 000). В «Ценах и тарифах» на проде остались
-- сохранённые цены прежнего скрытого «Премиума» (35 000, 24 900) — они перекрыли бы новые. Убираем только их; остальные
-- цены владельца (твёрдая обложка, допы, пакеты) не трогаем. Что было — в журнал действий.
WITH old AS (
  SELECT "value"::jsonb -> 'plans' -> 'premium' AS "premium"
  FROM "crm_settings"
  WHERE "key" = 'catalog.overrides' AND ("value"::jsonb -> 'plans') ? 'premium'
),
upd AS (
  UPDATE "crm_settings" SET "value" = ("value"::jsonb #- '{plans,premium}')::text
  WHERE "key" = 'catalog.overrides' AND ("value"::jsonb -> 'plans') ? 'premium'
  RETURNING "key"
)
INSERT INTO "crm_audit" ("actor_id", "action", "entity", "entity_id", "details")
SELECT NULL, 'pricing.drop_old_premium', 'settings', 'catalog', jsonb_build_object('reason', 'тарифы v2: цены прежнего «Премиума» не переносятся на новый', 'before', old."premium")
FROM old, upd;
