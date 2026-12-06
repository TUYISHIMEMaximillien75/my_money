import { and, asc, eq, gte, lt } from 'drizzle-orm';
import { getDb } from '../../src/db/index.js';
import {
  expenses,
  spendingLimits,
  walletTransactions,
  type SpendingLimitRow,
  type WalletTransactionRow,
} from '../../src/db/schema.js';
import { computeLimitBreakdown, getLimitPeriodLabel } from '../../src/shared/limits.js';
import {
  formatKigaliDate,
  getKigaliDateInfo,
  getKigaliDateKey,
  getKigaliPeriodBounds,
  shiftDateStr,
} from '../../src/shared/timezone.js';
import type {
  LimitPeriod,
  WalletResponseDTO,
  WalletSummaryDTO,
  WalletTransactionDTO,
  WalletTransactionType,
} from '../../src/shared/types.js';

const PERIOD_PRIORITY: Record<LimitPeriod, number> = {
  today: 1,
  week: 2,
  month: 3,
  custom: 4,
};

function serializeWalletTx(row: WalletTransactionRow): WalletTransactionDTO {
  return {
    id: row.id,
    type: row.type as WalletTransactionType,
    amount: Math.round(Number(row.amount) * 100) / 100,
    note: row.note,
    refDate: row.refDate ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function pickActiveDailyLimit(
  rows: SpendingLimitRow[],
  todayStr: string
): {
  row: SpendingLimitRow;
  fromDate: string;
  toDate: string;
  dailyAllowance: number;
  label: string;
} | null {
  const candidates = rows
    .map((row) => {
      const period = row.period as LimitPeriod;
      const bounds = getKigaliPeriodBounds(period, row.fromDate, row.toDate);
      const fromDate = bounds.fromDate ?? todayStr;
      const toDate = bounds.toDate ?? todayStr;
      return { row, period, fromDate, toDate };
    })
    .filter((c) => c.fromDate <= todayStr && todayStr <= c.toDate)
    .sort((a, b) => PERIOD_PRIORITY[a.period] - PERIOD_PRIORITY[b.period]);

  if (candidates.length === 0) {
    return null;
  }

  const chosen = candidates[0];
  const amountLimit = Math.round(Number(chosen.row.amountLimit) * 100) / 100;
  const breakdown = computeLimitBreakdown(
    chosen.period,
    amountLimit,
    chosen.fromDate,
    chosen.toDate,
    new Map(),
    todayStr
  );

  return {
    row: chosen.row,
    fromDate: chosen.fromDate,
    toDate: chosen.toDate,
    dailyAllowance: breakdown.dailyAllowance,
    label: getLimitPeriodLabel(chosen.period, chosen.fromDate, chosen.toDate),
  };
}

export async function reconcileAndBuildWallet(): Promise<WalletResponseDTO> {
  const db = getDb();
  const { dateStr: todayStr } = getKigaliDateInfo();
  const yesterdayStr = shiftDateStr(todayStr, -1);

  const limitRows = await db.select().from(spendingLimits);
  const activeLimit = pickActiveDailyLimit(limitRows, todayStr);

  // Settle completed past days within the active limit window
  if (activeLimit) {
    const createdDay = getKigaliDateKey(activeLimit.row.createdAt);
    const earliestAllowed = shiftDateStr(todayStr, -60);
    let trackingStart =
      activeLimit.fromDate > createdDay ? activeLimit.fromDate : createdDay;
    if (trackingStart < earliestAllowed) {
      trackingStart = earliestAllowed;
    }

    if (trackingStart <= yesterdayStr) {
      const rangeStart = new Date(`${trackingStart}T00:00:00+02:00`);
      const rangeEndExclusive = new Date(`${todayStr}T00:00:00+02:00`);

      const pastExpenses = await db
        .select({
          amount: expenses.amount,
          createdAt: expenses.createdAt,
        })
        .from(expenses)
        .where(
          and(
            gte(expenses.createdAt, rangeStart),
            lt(expenses.createdAt, rangeEndExclusive)
          )
        );

      const spentByDate = new Map<string, number>();
      for (const exp of pastExpenses) {
        const key = getKigaliDateKey(exp.createdAt);
        spentByDate.set(key, (spentByDate.get(key) ?? 0) + Number(exp.amount));
      }

      let cursor = trackingStart;
      while (cursor <= yesterdayStr) {
        const spent = spentByDate.get(cursor) ?? 0;
        const diffCents = Math.round((activeLimit.dailyAllowance - spent) * 100);
        const dayLabel = formatKigaliDate(`${cursor}T12:00:00+02:00`);

        if (diffCents === 0) {
          await db
            .delete(walletTransactions)
            .where(eq(walletTransactions.refDate, cursor));
        } else {
          const type: WalletTransactionType =
            diffCents > 0 ? 'rollover' : 'overspend';
          const amountStr = (Math.abs(diffCents) / 100).toFixed(2);
          const note =
            type === 'rollover'
              ? `Unspent daily limit (${dayLabel})`
              : `Used for daily overspend (${dayLabel})`;
          const settledAt = new Date(`${cursor}T23:59:59+02:00`);

          await db
            .insert(walletTransactions)
            .values({
              type,
              amount: amountStr,
              note,
              refDate: cursor,
              createdAt: settledAt,
            })
            .onConflictDoUpdate({
              target: walletTransactions.refDate,
              set: {
                type,
                amount: amountStr,
                note,
                createdAt: settledAt,
              },
            });
        }

        cursor = shiftDateStr(cursor, 1);
      }
    }
  }

  // Fetch all wallet transactions chronologically to compute settled balance
  const txRows = await db
    .select()
    .from(walletTransactions)
    .orderBy(asc(walletTransactions.createdAt));

  let settledCents = 0;
  for (const tx of txRows) {
    const cents = Math.round(Number(tx.amount) * 100);
    if (tx.type === 'deposit' || tx.type === 'rollover') {
      settledCents += cents;
    } else {
      settledCents = Math.max(0, settledCents - cents);
    }
  }
  const settledBalance = settledCents / 100;

  // Compute today's live spending against active daily allowance
  const todayBounds = getKigaliPeriodBounds('today');
  const todayExpenses = await db
    .select({ amount: expenses.amount })
    .from(expenses)
    .where(
      and(
        gte(expenses.createdAt, todayBounds.start!),
        lt(expenses.createdAt, todayBounds.endExclusive!)
      )
    );

  let todayCents = 0;
  for (const exp of todayExpenses) {
    todayCents += Math.round(Number(exp.amount) * 100);
  }
  const todaySpent = todayCents / 100;

  let todayDailyLimit: number | null = null;
  let todayRemaining = 0;
  let todayOverspend = 0;
  let todayWalletUsed = 0;
  let availableBalance = settledBalance;
  let activeLimitLabel: string | null = null;

  if (activeLimit) {
    todayDailyLimit = activeLimit.dailyAllowance;
    activeLimitLabel = activeLimit.label;
    const limitCents = Math.round(todayDailyLimit * 100);
    const remCents = Math.max(0, limitCents - todayCents);
    const overCents = Math.max(0, todayCents - limitCents);
    const walletUsedCents = Math.min(settledCents, overCents);

    todayRemaining = remCents / 100;
    todayOverspend = overCents / 100;
    todayWalletUsed = walletUsedCents / 100;
    availableBalance = Math.max(0, settledCents - walletUsedCents) / 100;
  }

  const summary: WalletSummaryDTO = {
    settledBalance,
    availableBalance,
    todayDailyLimit,
    todaySpent,
    todayRemaining,
    todayOverspend,
    todayWalletUsed,
    activeLimitLabel,
  };

  const transactions = [...txRows].reverse().map(serializeWalletTx);

  return { summary, transactions };
}
