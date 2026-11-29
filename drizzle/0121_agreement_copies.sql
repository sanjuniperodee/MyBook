ALTER TABLE "crm_deals" ADD COLUMN "agreed_copies" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "deal_invoices" ADD COLUMN "copies" integer DEFAULT 1 NOT NULL;