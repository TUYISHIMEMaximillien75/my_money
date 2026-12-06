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
  period: LimitPeriod;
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
    period: chosen.period,
    fromDate: chosen.fromDate,
    toDate: chosen.toDate,
    dailyAllowance: breakdown.dailyAllowance,
    label: getLimitPeriodLabel(chosen.period, chosen.fromDate, chosen.toDate),
  };
}

function applyTransactionToBalances(
  tx: { type: string; amount: string | number },
  state: { walletCents: number; savingCents: number }
): void {
  const cents = Math.round(Number(tx.amount) * 100);
  switch (tx.type as WalletTransactionType) {
    case 'deposit':
      state.walletCents += cents;
      break;
    case 'withdraw':
    case 'daily_budget':
      state.walletCents = Math.max(0, state.walletCents - cents);
      break;
    case 'daily_saving':
      state.savingCents += cents;
      break;
    case 'saving_withdraw':
      state.savingCents = Math.max(0, state.savingCents - cents);
      break;
    case 'to_saving': {
      const moved = Math.min(state.walletCents, cents);
      state.walletCents -= moved;
      state.savingCents += moved;
      break;
    }
    case 'to_wallet': {
      const moved = Math.min(state.savingCents, cents);
      state.savingCents -= moved;
      state.walletCents += moved;
      break;
    }
  }
}

async function upsertAutoDayTx(
  refDate: string,
  type: 'daily_budget' | 'daily_saving',
  amountCents: number,
  note: string,
  settledAt: Date
): Promise<void> {
  const db = getDb();
  if (amountCents <= 0) {
    await db
      .delete(walletTransactions)
      .where(
        and(
          eq(walletTransactions.refDate, refDate),
          eq(walletTransactions.type, type)
        )
      );
    return;
  }

  const amountStr = (amountCents / 100).toFixed(2);
  await db
    .insert(walletTransactions)
    .values({
      type,
      amount: amountStr,
      note,
      refDate,
      createdAt: settledAt,
    })
    .onConflictDoUpdate({
      target: [walletTransactions.refDate, walletTransactions.type],
      set: {
        amount: amountStr,
        note,
        createdAt: settledAt,
      },
    });
}

export async function reconcileAndBuildWallet(): Promise<WalletResponseDTO> {
  const db = getDb();
  const { dateStr: todayStr } = getKigaliDateInfo();
  const yesterdayStr = shiftDateStr(todayStr, -1);

  const limitRows = await db.select().from(spendingLimits);
  const activeLimit = pickActiveDailyLimit(limitRows, todayStr);

  // Settle completed past days chronologically
  if (activeLimit) {
    const createdDay = getKigaliDateKey(activeLimit.row.createdAt);
    const earliestAllowed = shiftDateStr(todayStr, -60);

    // Recurring limits (today/week/month) reconcile from limit creation across week/month boundaries
    let trackingStart =
      activeLimit.period === 'custom'
        ? activeLimit.fromDate > createdDay
          ? activeLimit.fromDate
          : createdDay
        : createdDay;

    if (trackingStart < earliestAllowed) {
      trackingStart = earliestAllowed;
    }

    const trackingEnd =
      activeLimit.period === 'custom' && activeLimit.toDate < yesterdayStr
        ? activeLimit.toDate
        : yesterdayStr;

    if (trackingStart <= trackingEnd) {
      const rangeStart = new Date(`${trackingStart}T00:00:00+02:00`);
      const dayAfterEnd = shiftDateStr(trackingEnd, 1);
      const rangeEndExclusive = new Date(`${dayAfterEnd}T00:00:00+02:00`);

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

      // Load manual transactions + transactions strictly before trackingStart to track exact running wallet balance
      const allTxBeforeReconcile = await db
        .select()
        .from(walletTransactions)
        .orderBy(asc(walletTransactions.createdAt));

      const nonReconciledTx = allTxBeforeReconcile.filter(
        (tx) =>
          !tx.refDate ||
          tx.refDate < trackingStart ||
          (tx.type !== 'daily_budget' && tx.type !== 'daily_saving')
      );

      const state = { walletCents: 0, savingCents: 0 };
      let txIdx = 0;

      // Apply all transactions before trackingStart
      while (
        txIdx < nonReconciledTx.length &&
        nonReconciledTx[txIdx].createdAt < rangeStart
      ) {
        applyTransactionToBalances(nonReconciledTx[txIdx], state);
        txIdx += 1;
      }

      const dailyBudgetCents = Math.round(activeLimit.dailyAllowance * 100);
      let cursor = trackingStart;

      while (cursor <= trackingEnd) {
        const dayEndExclusive = new Date(
          `${shiftDateStr(cursor, 1)}T00:00:00+02:00`
        );
        // Apply any manual deposits/withdrawals/transfers that happened during day `cursor`
        while (
          txIdx < nonReconciledTx.length &&
          nonReconciledTx[txIdx].createdAt < dayEndExclusive
        ) {
          applyTransactionToBalances(nonReconciledTx[txIdx], state);
          txIdx += 1;
        }

        const spentCents = Math.round((spentByDate.get(cursor) ?? 0) * 100);
        const walletBeforeSettlement = state.walletCents;

        // End-of-day rule:
        // 1. Remove today's budgeted amount (or total spent if overspent) from Wallet, up to available Wallet balance.
        // 2. Any unused portion of the Wallet-funded daily budget moves into Saving.
        const budgetBackedCents = Math.min(walletBeforeSettlement, dailyBudgetCents);
        const neededFromWalletCents = Math.max(dailyBudgetCents, spentCents);
        const walletDeductionCents = Math.min(
          walletBeforeSettlement,
          neededFromWalletCents
        );
        const savingAdditionCents = Math.max(0, budgetBackedCents - spentCents);

        const dayLabel = formatKigaliDate(`${cursor}T12:00:00+02:00`);
        const settledAtBudget = new Date(`${cursor}T23:59:58+02:00`);
        const settledAtSaving = new Date(`${cursor}T23:59:59+02:00`);

        await upsertAutoDayTx(
          cursor,
          'daily_budget',
          walletDeductionCents,
          `Daily budget settled (${dayLabel})`,
          settledAtBudget
        );
        await upsertAutoDayTx(
          cursor,
          'daily_saving',
          savingAdditionCents,
          `Unused daily budget saved (${dayLabel})`,
          settledAtSaving
        );

        state.walletCents = Math.max(
          0,
          state.walletCents - walletDeductionCents
        );
        state.savingCents += savingAdditionCents;

        cursor = shiftDateStr(cursor, 1);
      }
    }
  }

  // Recompute final settled Wallet & Saving balances from full chronological ledger
  const txRows = await db
    .select()
    .from(walletTransactions)
    .orderBy(asc(walletTransactions.createdAt));

  const finalState = { walletCents: 0, savingCents: 0 };
  for (const tx of txRows) {
    applyTransactionToBalances(tx, finalState);
  }

  const settledBalance = finalState.walletCents / 100;
  const savingBalance = finalState.savingCents / 100;

  // Compute today's live spending against Wallet and daily allowance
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

  // During today, money already spent today reduces live Wallet balance
  const availableWalletCents = Math.max(0, finalState.walletCents - todayCents);
  const availableBalance = availableWalletCents / 100;

  let todayDailyLimit: number | null = null;
  let todayRemaining = 0;
  let todayPendingSaving = 0;
  let todayOverspend = 0;
  let activeLimitLabel: string | null = null;

  if (activeLimit) {
    todayDailyLimit = activeLimit.dailyAllowance;
    activeLimitLabel = activeLimit.label;
    const limitCents = Math.round(todayDailyLimit * 100);
    const remCents = Math.max(0, limitCents - todayCents);
    const overCents = Math.max(0, todayCents - limitCents);
    const pendingSaveCents = Math.min(availableWalletCents, remCents);

    todayRemaining = remCents / 100;
    todayPendingSaving = pendingSaveCents / 100;
    todayOverspend = overCents / 100;
  }

  const summary: WalletSummaryDTO = {
    settledBalance,
    availableBalance,
    savingBalance,
    todayDailyLimit,
    todaySpent,
    todayRemaining,
    todayPendingSaving,
    todayOverspend,
    activeLimitLabel,
  };

  const transactions = [...txRows].reverse().map(serializeWalletTx);

  return { summary, transactions };
}
