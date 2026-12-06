CREATE TABLE "wallet_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"note" text NOT NULL,
	"ref_date" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_tx_amount_positive" CHECK ("wallet_transactions"."amount" > 0),
	CONSTRAINT "wallet_tx_type_valid" CHECK ("wallet_transactions"."type" IN ('deposit', 'withdraw', 'rollover', 'overspend')),
	CONSTRAINT "wallet_tx_note_not_empty" CHECK (length(btrim("wallet_transactions"."note")) > 0)
);
--> statement-breakpoint
CREATE INDEX "wallet_transactions_created_at_idx" ON "wallet_transactions" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_transactions_ref_date_uidx" ON "wallet_transactions" USING btree ("ref_date");