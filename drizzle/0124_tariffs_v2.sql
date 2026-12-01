CREATE TABLE "book_entitlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"plan" text NOT NULL,
	"source" text NOT NULL,
	"deal_id" uuid,
	"invoice_id" uuid,
	"invoice_index" integer,
	"book_id" uuid,
	"used_at" timestamp with time zone,
	"issued_by" uuid,
	"note" text DEFAULT '' NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "plan" text;--> statement-breakpoint
ALTER TABLE "book_entitlements" ADD CONSTRAINT "book_entitlements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_entitlements" ADD CONSTRAINT "book_entitlements_deal_id_crm_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."crm_deals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_entitlements" ADD CONSTRAINT "book_entitlements_invoice_id_deal_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."deal_invoices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_entitlements" ADD CONSTRAINT "book_entitlements_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_entitlements" ADD CONSTRAINT "book_entitlements_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "book_entitlements_user_idx" ON "book_entitlements" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "book_entitlements_deal_idx" ON "book_entitlements" USING btree ("deal_id");--> statement-breakpoint
CREATE UNIQUE INDEX "book_entitlements_book_idx" ON "book_entitlements" USING btree ("book_id") WHERE "book_entitlements"."book_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "book_entitlements_invoice_idx" ON "book_entitlements" USING btree ("invoice_id","invoice_index") WHERE "book_entitlements"."invoice_id" is not null;