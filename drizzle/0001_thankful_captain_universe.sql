CREATE TABLE "spending_limits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"period" text NOT NULL,
	"amount_limit" numeric(14, 2) NOT NULL,
	"warning_percent" integer DEFAULT 80 NOT NULL,
	"from_date" text,
	"to_date" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "spending_limits_amount_positive" CHECK ("spending_limits"."amount_limit" > 0),
	CONSTRAINT "spending_limits_warning_range" CHECK ("spending_limits"."warning_percent" >= 1 AND "spending_limits"."warning_percent" <= 99),
	CONSTRAINT "spending_limits_period_valid" CHECK ("spending_limits"."period" IN ('today', 'week', 'month', 'custom'))
);
