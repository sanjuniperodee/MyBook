-- Счётчики непрочитанных, накопившиеся до 12ba8fac (30.11.2026, 12:03 UTC): сообщения клиента читали на телефоне
-- магазина, а квитанцию WhatsApp «прочитано» (read-self) CRM выбрасывала, и счётчик не снимался. По уже прочитанным
-- сообщениям новых квитанций не будет — сбрасываем у диалогов, где последнее сообщение пришло до исправления. «Ждёт
-- ответа» (awaiting_since) не трогаем: неотвеченные остаются в «Ждут ответа». Что сброшено — в журнал действий.
WITH reset AS (
  UPDATE "crm_conversations" c SET "unread" = 0
  FROM (SELECT "id", "unread" FROM "crm_conversations" WHERE "unread" > 0 AND "last_message_at" < '2026-11-30T12:03:00Z'::timestamptz FOR UPDATE) old
  WHERE c."id" = old."id"
  RETURNING c."id", old."unread" AS "was"
)
INSERT INTO "crm_audit" ("actor_id", "action", "entity", "entity_id", "details")
SELECT NULL, 'chats.unread_reset', 'conversation', NULL,
  jsonb_build_object(
    'reason', 'счётчики, накопившиеся до исправления квитанций WhatsApp «прочитано на телефоне магазина» (12ba8fac)',
    'before', '2026-11-30T12:03:00Z',
    'conversations', count(*),
    'messages', coalesce(sum("was"), 0),
    'items', coalesce(jsonb_agg(jsonb_build_object('id', "id", 'unread', "was")), '[]'::jsonb)
  )
FROM reset;
