ALTER TABLE "crm_deals" ADD COLUMN "expected_amount" integer;--> statement-breakpoint
ALTER TABLE "crm_deals" ADD COLUMN "expected_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "crm_stages" ADD COLUMN "task_title" text;--> statement-breakpoint
ALTER TABLE "crm_stages" ADD COLUMN "task_days" integer;--> statement-breakpoint
ALTER TABLE "crm_stages" ADD COLUMN "hint" text DEFAULT '' NOT NULL;