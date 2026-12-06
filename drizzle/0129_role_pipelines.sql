-- Воронки у роли (06.12.2026): роль видит сделки только своих воронок; null — все (как раньше у всех ролей).
-- «Отдел сервиса» ведёт купивших — от предоплаты до получения книги: воронка «Оплаченные: книга и заказ».
ALTER TABLE "crm_roles" ADD COLUMN "pipelines" text[];
--> statement-breakpoint
UPDATE "crm_roles" SET "pipelines" = ARRAY(SELECT "id"::text FROM "crm_pipelines" WHERE "name" LIKE 'Оплаченные%' ORDER BY "position")
WHERE "key" = 'service' AND EXISTS (SELECT 1 FROM "crm_pipelines" WHERE "name" LIKE 'Оплаченные%');
