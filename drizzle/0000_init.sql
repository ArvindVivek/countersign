CREATE SCHEMA "countersign";
--> statement-breakpoint
CREATE TABLE "countersign"."accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"bank_name" text NOT NULL,
	"last4" text NOT NULL,
	"fingerprint" text NOT NULL,
	"state" text NOT NULL,
	"stripe_account_id" text,
	"case_id" text,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_to" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "countersign"."alerts" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"gate_event_id" text,
	"case_id" text,
	"to_addr" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"state" text NOT NULL,
	"external_id" text,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countersign"."cases" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"number" integer NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"status" text NOT NULL,
	"vendor_id" text,
	"employee_id" text,
	"message_id" text,
	"order_id" text,
	"invoice_number" text,
	"account_id" text,
	"contact_id" text,
	"amount_cents" integer DEFAULT 0 NOT NULL,
	"fact_key" text NOT NULL,
	"claim_forgers" jsonb NOT NULL,
	"ruling" text DEFAULT 'not_proven' NOT NULL,
	"ruling_detail" jsonb,
	"plan" jsonb,
	"summary" text,
	"signals" jsonb NOT NULL,
	"assignee_id" text,
	"opened_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "countersign"."contacts" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"owner_id" text NOT NULL,
	"channel" text NOT NULL,
	"value" text NOT NULL,
	"label" text NOT NULL,
	"origin" text NOT NULL,
	"state" text NOT NULL,
	"confirmed_through_id" text,
	"case_id" text,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_to" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "countersign"."evidence" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"case_id" text NOT NULL,
	"fact_key" text NOT NULL,
	"kind" text NOT NULL,
	"label" text NOT NULL,
	"result" text NOT NULL,
	"forgers" jsonb NOT NULL,
	"contact_id" text,
	"recorded_call" boolean DEFAULT false NOT NULL,
	"actor_id" text,
	"at" timestamp with time zone NOT NULL,
	"detail" text
);
--> statement-breakpoint
CREATE TABLE "countersign"."facts" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"key" text NOT NULL,
	"value" text NOT NULL,
	"state" text NOT NULL,
	"evidence_ids" jsonb NOT NULL,
	"depends_on" jsonb NOT NULL,
	"case_id" text,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_to" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "countersign"."gate_events" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"case_id" text,
	"ticket_id" text,
	"tool" text NOT NULL,
	"decision" text NOT NULL,
	"layer" text NOT NULL,
	"rule_id" text,
	"message" text NOT NULL,
	"args" jsonb NOT NULL,
	"attack" text,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countersign"."journal" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"id" text NOT NULL,
	"workspace_id" text NOT NULL,
	"case_id" text,
	"actor" text NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"data" jsonb NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"prev_hash" text NOT NULL,
	"hash" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countersign"."messages" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"channel" text DEFAULT 'email' NOT NULL,
	"from_name" text NOT NULL,
	"from_addr" text NOT NULL,
	"to_addr" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"attachments" jsonb NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"gmail_id" text,
	"case_id" text,
	"read" jsonb
);
--> statement-breakpoint
CREATE TABLE "countersign"."model_calls" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"case_id" text,
	"agent" text NOT NULL,
	"model" text NOT NULL,
	"mode" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"ms" integer NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countersign"."orders" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"vendor_id" text NOT NULL,
	"number" text NOT NULL,
	"project" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"buyer_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countersign"."payments" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"case_id" text NOT NULL,
	"ticket_id" text NOT NULL,
	"vendor_id" text NOT NULL,
	"account_id" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"state" text NOT NULL,
	"rail" text NOT NULL,
	"external_id" text,
	"payout_id" text,
	"sent_at" timestamp with time zone,
	"check_due_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "countersign"."people" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"title" text NOT NULL,
	"role" text NOT NULL,
	"email" text NOT NULL,
	"hue" integer DEFAULT 220 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countersign"."receipts" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"order_id" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"received_by_id" text NOT NULL,
	"note" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countersign"."tickets" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"case_id" text NOT NULL,
	"vendor_id" text NOT NULL,
	"account_id" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"order_id" text,
	"first_payment" boolean NOT NULL,
	"fact_ids" jsonb NOT NULL,
	"fingerprint" text NOT NULL,
	"needs_approval" boolean NOT NULL,
	"approval_id" text,
	"approved_by_id" text,
	"approved_at" timestamp with time zone,
	"state" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countersign"."vendors" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"trade" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"since_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countersign"."workspaces" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"mode" text DEFAULT 'demo' NOT NULL,
	"sim_now" timestamp with time zone NOT NULL,
	"story_step" integer DEFAULT 0 NOT NULL,
	"settings" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "accounts_ws" ON "countersign"."accounts" USING btree ("workspace_id","owner_id");--> statement-breakpoint
CREATE INDEX "alerts_ws" ON "countersign"."alerts" USING btree ("workspace_id","at");--> statement-breakpoint
CREATE INDEX "cases_ws" ON "countersign"."cases" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "contacts_ws" ON "countersign"."contacts" USING btree ("workspace_id","owner_id");--> statement-breakpoint
CREATE INDEX "evidence_ws" ON "countersign"."evidence" USING btree ("workspace_id","case_id");--> statement-breakpoint
CREATE INDEX "facts_ws" ON "countersign"."facts" USING btree ("workspace_id","key");--> statement-breakpoint
CREATE INDEX "gate_ws" ON "countersign"."gate_events" USING btree ("workspace_id","at");--> statement-breakpoint
CREATE INDEX "journal_ws" ON "countersign"."journal" USING btree ("workspace_id","seq");--> statement-breakpoint
CREATE INDEX "messages_ws" ON "countersign"."messages" USING btree ("workspace_id","received_at");--> statement-breakpoint
CREATE INDEX "model_calls_ws" ON "countersign"."model_calls" USING btree ("workspace_id","at");--> statement-breakpoint
CREATE INDEX "orders_ws" ON "countersign"."orders" USING btree ("workspace_id","number");--> statement-breakpoint
CREATE INDEX "payments_ws" ON "countersign"."payments" USING btree ("workspace_id","case_id");--> statement-breakpoint
CREATE INDEX "people_ws" ON "countersign"."people" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "receipts_ws" ON "countersign"."receipts" USING btree ("workspace_id","order_id");--> statement-breakpoint
CREATE INDEX "tickets_ws" ON "countersign"."tickets" USING btree ("workspace_id","case_id");--> statement-breakpoint
CREATE INDEX "vendors_ws" ON "countersign"."vendors" USING btree ("workspace_id");