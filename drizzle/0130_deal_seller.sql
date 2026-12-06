ALTER TABLE "crm_deals" ADD COLUMN "seller_id" uuid;--> statement-breakpoint
ALTER TABLE "crm_deals" ADD CONSTRAINT "crm_deals_seller_id_users_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Выручка, планы и аналитика — за продавцом: после передачи купившего клиента отделу сервиса ответственный другой.
CREATE OR REPLACE VIEW "revenue_events" AS
  SELECT o."paid_at" AS "at", o."amount" AS "amount", 'order'::text AS "kind", o."user_id" AS "client_id", d."id" AS "deal_id", COALESCE(d."seller_id", d."assignee_id", o."assignee_id") AS "manager_id", o."plan" AS "plan", o."id" AS "sale_id", o."id" AS "ref_id"
  FROM "orders" o LEFT JOIN "crm_deals" d ON d."order_id" = o."id"
  WHERE o."paid_at" IS NOT NULL AND o."status" <> 'cancelled'
  UNION ALL
  SELECT p."paid_at", CASE WHEN p."kind" = 'refund' THEN -p."amount" ELSE p."amount" END, CASE WHEN p."kind" = 'refund' THEN 'refund' ELSE 'payment' END::text, COALESCE(p."client_id", d."client_id"), p."deal_id", COALESCE(d."seller_id", d."assignee_id"), 'manual'::text, COALESCE(d."order_id", p."deal_id"), p."id"
  FROM "crm_payments" p JOIN "crm_deals" d ON d."id" = p."deal_id"
  UNION ALL
  SELECT d."closed_at", d."amount", 'deal'::text, d."client_id", d."id", COALESCE(d."seller_id", d."assignee_id"), 'manual'::text, d."id", d."id"
  FROM "crm_deals" d JOIN "crm_stages" s ON s."id" = d."stage_id"
  WHERE s."kind" = 'won' AND d."order_id" IS NULL AND d."closed_at" IS NOT NULL AND d."amount" > 0
    AND NOT EXISTS (SELECT 1 FROM "crm_payments" p WHERE p."deal_id" = d."id");
--> statement-breakpoint
-- Сделки, которые отдел сервиса уже забрал (с 06.12): продавец — кто принял первую оплату по сделке.
UPDATE "crm_deals" d SET "seller_id" = p."created_by_id"
FROM (
  SELECT DISTINCT ON ("deal_id") "deal_id", "created_by_id" FROM "crm_payments"
  WHERE "created_by_id" IS NOT NULL AND "kind" <> 'refund' ORDER BY "deal_id", "paid_at"
) p
WHERE p."deal_id" = d."id" AND d."seller_id" IS NULL AND p."created_by_id" IS DISTINCT FROM d."assignee_id"
  AND EXISTS (SELECT 1 FROM "crm_notes" n WHERE n."deal_id" = d."id" AND n."text" LIKE 'Ответственный — отдел сервиса:%');
