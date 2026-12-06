ALTER TABLE "wallet_transactions" DROP CONSTRAINT "wallet_tx_type_valid";--> statement-breakpoint
DROP INDEX "wallet_transactions_ref_date_uidx";--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_transactions_ref_date_type_uidx" ON "wallet_transactions" USING btree ("ref_date","type");--> statement-breakpoint
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_tx_type_valid" CHECK ("wallet_transactions"."type" IN ('deposit', 'withdraw', 'saving_withdraw', 'to_saving', 'to_wallet', 'daily_budget', 'daily_saving'));