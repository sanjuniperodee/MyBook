CREATE TABLE "sauda_inbound" (
	"event_id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"outcome" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sauda_links" (
	"entity" text NOT NULL,
	"mybooks_id" text NOT NULL,
	"sauda_id" uuid NOT NULL,
	"origin" text DEFAULT 'mybooks' NOT NULL,
	"origin_version" integer,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sauda_links_entity_mybooks_id_pk" PRIMARY KEY("entity","mybooks_id")
);
--> statement-breakpoint
CREATE TABLE "sauda_outbound" (
	"entity" text NOT NULL,
	"mybooks_id" text NOT NULL,
	"op" text DEFAULT 'upsert' NOT NULL,
	"event_id" uuid NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_until" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sauda_outbound_entity_mybooks_id_pk" PRIMARY KEY("entity","mybooks_id")
);
--> statement-breakpoint
CREATE TABLE "sauda_provisions" (
	"sauda_deal_id" uuid PRIMARY KEY NOT NULL,
	"deal_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"login" text NOT NULL,
	"locale" text DEFAULT 'ru' NOT NULL,
	"access_link_enc" text,
	"access_expires_at" timestamp with time zone,
	"rights" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sauda_inbound_received_idx" ON "sauda_inbound" USING btree ("received_at");--> statement-breakpoint
CREATE UNIQUE INDEX "sauda_links_sauda_idx" ON "sauda_links" USING btree ("entity","sauda_id");--> statement-breakpoint
CREATE INDEX "sauda_outbound_due_idx" ON "sauda_outbound" USING btree ("available_at");--> statement-breakpoint
-- Мост MyBooks → Sauda (src/modules/integrations/sauda/README.md): изменения клиентов, сделок, заметок, задач, платежей
-- и заказов попадают в outbox в той же транзакции, что и запись, — любым путём записи (сервисы, crm-actions, SQL).
-- Пока флаг sauda.enabled не 'on', триггеры ничего не пишут. Записи самого моста (транзакция с
-- set_config('mybooks.origin', 'sauda', true)) в outbox не попадают — так правки из Sauda не уходят обратно эхом.
CREATE OR REPLACE FUNCTION "sauda_capture"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  row_id text;
BEGIN
  IF coalesce(current_setting('mybooks.origin', true), '') = 'sauda' THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM "crm_settings" WHERE "key" = 'sauda.enabled' AND "value" = 'on') THEN RETURN NULL; END IF;
  IF TG_OP = 'DELETE' THEN row_id := OLD.id::text; ELSE row_id := NEW.id::text; END IF;
  INSERT INTO "outbox_events" ("type", "payload", "occurred_at")
  VALUES ('integrations.sauda.changed', jsonb_build_object('entity', TG_ARGV[0], 'id', row_id, 'op', CASE WHEN TG_OP = 'DELETE' THEN 'delete' ELSE 'upsert' END), now());
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER "sauda_users_ins" AFTER INSERT ON "users" FOR EACH ROW WHEN (NEW.role = 'user') EXECUTE FUNCTION "sauda_capture"('contact');
--> statement-breakpoint
CREATE TRIGGER "sauda_users_upd" AFTER UPDATE ON "users" FOR EACH ROW
  WHEN (NEW.role = 'user' AND (OLD.name, OLD.phone, OLD.email, OLD.extra_phones, OLD.locale, OLD.deleted_at) IS DISTINCT FROM (NEW.name, NEW.phone, NEW.email, NEW.extra_phones, NEW.locale, NEW.deleted_at))
  EXECUTE FUNCTION "sauda_capture"('contact');
--> statement-breakpoint
CREATE TRIGGER "sauda_deals_ins" AFTER INSERT ON "crm_deals" FOR EACH ROW EXECUTE FUNCTION "sauda_capture"('deal');
--> statement-breakpoint
CREATE TRIGGER "sauda_deals_upd" AFTER UPDATE ON "crm_deals" FOR EACH ROW
  WHEN ((OLD.title, OLD.stage_id, OLD.amount, OLD.assignee_id, OLD.client_id, OLD.custom_fields, OLD.tags, OLD.agreed_plan, OLD.agreed_copies, OLD.agreed_gifts, OLD.batch_size, OLD.lost_reason, OLD.order_id, OLD.contact_name, OLD.contact_phone)
    IS DISTINCT FROM (NEW.title, NEW.stage_id, NEW.amount, NEW.assignee_id, NEW.client_id, NEW.custom_fields, NEW.tags, NEW.agreed_plan, NEW.agreed_copies, NEW.agreed_gifts, NEW.batch_size, NEW.lost_reason, NEW.order_id, NEW.contact_name, NEW.contact_phone))
  EXECUTE FUNCTION "sauda_capture"('deal');
--> statement-breakpoint
CREATE TRIGGER "sauda_notes_ins" AFTER INSERT ON "crm_notes" FOR EACH ROW
  WHEN (NEW.kind IN ('note', 'system') AND (NEW.deal_id IS NOT NULL OR NEW.client_id IS NOT NULL))
  EXECUTE FUNCTION "sauda_capture"('note');
--> statement-breakpoint
CREATE TRIGGER "sauda_tasks_ins" AFTER INSERT ON "crm_tasks" FOR EACH ROW
  WHEN (NEW.deal_id IS NOT NULL OR NEW.client_id IS NOT NULL)
  EXECUTE FUNCTION "sauda_capture"('task');
--> statement-breakpoint
CREATE TRIGGER "sauda_tasks_upd" AFTER UPDATE ON "crm_tasks" FOR EACH ROW
  WHEN ((NEW.deal_id IS NOT NULL OR NEW.client_id IS NOT NULL)
    AND (OLD.title, OLD.due_at, OLD.assignee_id, OLD.done_at, OLD.result, OLD.deal_id, OLD.client_id, OLD.archived_at)
      IS DISTINCT FROM (NEW.title, NEW.due_at, NEW.assignee_id, NEW.done_at, NEW.result, NEW.deal_id, NEW.client_id, NEW.archived_at))
  EXECUTE FUNCTION "sauda_capture"('task');
--> statement-breakpoint
CREATE TRIGGER "sauda_payments_ins" AFTER INSERT ON "crm_payments" FOR EACH ROW EXECUTE FUNCTION "sauda_capture"('payment');
--> statement-breakpoint
CREATE TRIGGER "sauda_payments_upd" AFTER UPDATE ON "crm_payments" FOR EACH ROW
  WHEN ((OLD.amount, OLD.kind, OLD.pay_form, OLD.paid_at, OLD.deal_id, OLD.client_id) IS DISTINCT FROM (NEW.amount, NEW.kind, NEW.pay_form, NEW.paid_at, NEW.deal_id, NEW.client_id))
  EXECUTE FUNCTION "sauda_capture"('payment');
--> statement-breakpoint
CREATE TRIGGER "sauda_payments_del" AFTER DELETE ON "crm_payments" FOR EACH ROW EXECUTE FUNCTION "sauda_capture"('payment');
--> statement-breakpoint
CREATE TRIGGER "sauda_order_payments_ins" AFTER INSERT ON "order_payments" FOR EACH ROW EXECUTE FUNCTION "sauda_capture"('payment');
--> statement-breakpoint
CREATE TRIGGER "sauda_order_payments_upd" AFTER UPDATE ON "order_payments" FOR EACH ROW
  WHEN ((OLD.amount, OLD.kind, OLD.pay_form, OLD.paid_at, OLD.voided_at) IS DISTINCT FROM (NEW.amount, NEW.kind, NEW.pay_form, NEW.paid_at, NEW.voided_at))
  EXECUTE FUNCTION "sauda_capture"('payment');
--> statement-breakpoint
CREATE TRIGGER "sauda_orders_ins" AFTER INSERT ON "orders" FOR EACH ROW EXECUTE FUNCTION "sauda_capture"('order');
--> statement-breakpoint
CREATE TRIGGER "sauda_orders_upd" AFTER UPDATE ON "orders" FOR EACH ROW
  WHEN ((OLD.status, OLD.tracking_number, OLD.amount, OLD.received_amount, OLD.prepaid_amount, OLD.plan, OLD.quantity, OLD.addons, OLD.delivery_method, OLD.city, OLD.address, OLD.contact_name, OLD.contact_phone, OLD.assignee_id)
    IS DISTINCT FROM (NEW.status, NEW.tracking_number, NEW.amount, NEW.received_amount, NEW.prepaid_amount, NEW.plan, NEW.quantity, NEW.addons, NEW.delivery_method, NEW.city, NEW.address, NEW.contact_name, NEW.contact_phone, NEW.assignee_id))
  EXECUTE FUNCTION "sauda_capture"('order');
