CREATE TABLE "crm_assignee_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_id" uuid NOT NULL,
	"from_assignee_id" uuid,
	"to_assignee_id" uuid,
	"reason" text NOT NULL,
	"actor_id" uuid,
	"stage_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "crm_assignee_history" ADD CONSTRAINT "crm_assignee_history_deal_id_crm_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."crm_deals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_assignee_history" ADD CONSTRAINT "crm_assignee_history_from_assignee_id_users_id_fk" FOREIGN KEY ("from_assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_assignee_history" ADD CONSTRAINT "crm_assignee_history_to_assignee_id_users_id_fk" FOREIGN KEY ("to_assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_assignee_history" ADD CONSTRAINT "crm_assignee_history_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crm_assignee_history" ADD CONSTRAINT "crm_assignee_history_stage_id_crm_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."crm_stages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "crm_assignee_hist_deal_idx" ON "crm_assignee_history" USING btree ("deal_id","created_at");--> statement-breakpoint
-- Отдел сервиса видит только своих купивших клиентов (решение владельца, 13.12.2026): сделку за ним закрепляет
-- автоматика после оплаты (и кнопка «Передать в сервис»), чужих сделок в воронке и чатах больше нет.
UPDATE "crm_roles" SET "scope" = 'own' WHERE "key" = 'service';
