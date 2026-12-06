import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const expenses = pgTable(
  'expenses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('expenses_created_at_idx').on(table.createdAt),
    check('expenses_amount_positive', sql`${table.amount} > 0`),
    check('expenses_reason_not_empty', sql`length(btrim(${table.reason})) > 0`),
  ]
);

export const spendingLimits = pgTable(
  'spending_limits',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    period: text('period').notNull(),
    amountLimit: numeric('amount_limit', { precision: 14, scale: 2 }).notNull(),
    warningPercent: integer('warning_percent').default(80).notNull(),
    fromDate: text('from_date'),
    toDate: text('to_date'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    check('spending_limits_amount_positive', sql`${table.amountLimit} > 0`),
    check(
      'spending_limits_warning_range',
      sql`${table.warningPercent} >= 1 AND ${table.warningPercent} <= 99`
    ),
    check(
      'spending_limits_period_valid',
      sql`${table.period} IN ('today', 'week', 'month', 'custom')`
    ),
  ]
);

export const walletTransactions = pgTable(
  'wallet_transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: text('type').notNull(), // 'deposit' | 'withdraw' | 'saving_withdraw' | 'to_saving' | 'to_wallet' | 'daily_budget' | 'daily_saving'
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    note: text('note').notNull(),
    refDate: text('ref_date'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('wallet_transactions_created_at_idx').on(table.createdAt),
    uniqueIndex('wallet_transactions_ref_date_type_uidx').on(
      table.refDate,
      table.type
    ),
    check('wallet_tx_amount_positive', sql`${table.amount} > 0`),
    check(
      'wallet_tx_type_valid',
      sql`${table.type} IN ('deposit', 'withdraw', 'saving_withdraw', 'to_saving', 'to_wallet', 'daily_budget', 'daily_saving')`
    ),
    check('wallet_tx_note_not_empty', sql`length(btrim(${table.note})) > 0`),
  ]
);

export type ExpenseRow = typeof expenses.$inferSelect;
export type NewExpenseRow = typeof expenses.$inferInsert;
export type SpendingLimitRow = typeof spendingLimits.$inferSelect;
export type NewSpendingLimitRow = typeof spendingLimits.$inferInsert;
export type WalletTransactionRow = typeof walletTransactions.$inferSelect;
export type NewWalletTransactionRow = typeof walletTransactions.$inferInsert;
