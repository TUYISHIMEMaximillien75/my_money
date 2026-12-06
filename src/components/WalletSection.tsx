import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Landmark,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { formatRwf, parseAmountValue } from '../shared/format.js';
import { formatKigaliDate, formatKigaliTime } from '../shared/timezone.js';
import type { WalletSummaryDTO, WalletTransactionDTO } from '../shared/types.js';

interface WalletSectionProps {
  summary: WalletSummaryDTO;
  transactions: WalletTransactionDTO[];
  isOnline: boolean;
  onCreateTransaction: (payload: {
    type: 'deposit' | 'withdraw';
    amount: number;
    note?: string;
  }) => Promise<void>;
  onDeleteTransaction: (id: string) => Promise<void>;
}

export function WalletSection({
  summary,
  transactions,
  isOnline,
  onCreateTransaction,
  onDeleteTransaction,
}: WalletSectionProps) {
  const [actionMode, setActionMode] = useState<'deposit' | 'withdraw' | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function openAction(mode: 'deposit' | 'withdraw') {
    setActionMode(mode);
    setAmountInput('');
    setNoteInput(mode === 'withdraw' ? 'To saving bank' : '');
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!actionMode || isSubmitting) return;

    const parsed = parseAmountValue(amountInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }

    const rounded = Math.round(parsed * 100) / 100;
    if (rounded <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }

    if (actionMode === 'withdraw' && rounded > summary.availableBalance) {
      setError(
        `Insufficient wallet balance (${formatRwf(summary.availableBalance)} available).`
      );
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onCreateTransaction({
        type: actionMode,
        amount: rounded,
        note: noteInput.trim() || undefined,
      });
      setActionMode(null);
      setAmountInput('');
      setNoteInput('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save wallet transaction.'
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDelete(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    try {
      await onDeleteTransaction(id);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Wallet Hero Card */}
      <section
        aria-label="Wallet balance"
        className="rounded-3xl border border-green-200/80 bg-gradient-to-br from-green-600 to-green-700 p-5 text-white shadow-sm dark:border-green-800/60 dark:from-green-700 dark:to-green-800"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-green-100" />
            <span className="text-xs font-semibold tracking-wide text-green-100 uppercase">
              Wallet Balance
            </span>
          </div>
          {summary.activeLimitLabel && (
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-green-50">
              {summary.activeLimitLabel}
            </span>
          )}
        </div>

        <p className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
          {formatRwf(summary.availableBalance)}
        </p>

        {summary.todayDailyLimit !== null && (
          <div className="mt-3 space-y-1.5 rounded-2xl bg-black/15 p-3 text-xs text-green-50">
            <div className="flex items-center justify-between">
              <span>Today&apos;s daily allowance:</span>
              <span className="font-bold">
                {formatRwf(summary.todayDailyLimit)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Spent today:</span>
              <span className="font-semibold">
                {formatRwf(summary.todaySpent)}
              </span>
            </div>
            {summary.todayRemaining > 0 ? (
              <div className="flex items-center gap-1.5 pt-1 text-green-200">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {formatRwf(summary.todayRemaining)} left today — unspent amount moves to wallet after midnight.
                </span>
              </div>
            ) : summary.todayOverspend > 0 ? (
              <div className="flex items-center gap-1.5 pt-1 text-amber-200">
                <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {summary.todayWalletUsed > 0
                    ? `Using ${formatRwf(summary.todayWalletUsed)} from wallet for today's extra spending.`
                    : `Exceeded today's allowance by ${formatRwf(summary.todayOverspend)}.`}
                </span>
              </div>
            ) : null}
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={!isOnline}
            onClick={() => openAction('deposit')}
            className="flex items-center justify-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm font-bold text-green-700 shadow-xs hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <ArrowDownLeft className="h-4 w-4" />
            Deposit
          </button>
          <button
            type="button"
            disabled={!isOnline || summary.availableBalance <= 0}
            onClick={() => openAction('withdraw')}
            className="flex items-center justify-center gap-2 rounded-2xl bg-white/15 px-4 py-3 text-sm font-bold text-white ring-1 ring-white/30 hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Landmark className="h-4 w-4" />
            Withdraw
          </button>
        </div>
      </section>

      {/* Deposit / Withdraw Form */}
      {actionMode && (
        <section
          aria-label={actionMode === 'deposit' ? 'Deposit to wallet' : 'Withdraw from wallet'}
          className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {actionMode === 'deposit'
                ? 'Deposit onto Wallet'
                : 'Withdraw from Wallet'}
            </h3>
            {actionMode === 'withdraw' && (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Max: {formatRwf(summary.availableBalance)}
              </span>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label
                htmlFor="wallet-tx-amount"
                className="mb-1 block text-xs font-semibold text-slate-500 uppercase dark:text-slate-400"
              >
                Amount (RWF)
              </label>
              <div className="relative">
                <input
                  id="wallet-tx-amount"
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  placeholder="e.g. 10,000"
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value.replace(/[^\d.,]/g, ''));
                    if (error) setError(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-14 pl-3 text-lg font-bold text-slate-900 placeholder:text-slate-400 focus:border-green-600 focus:bg-white focus:ring-2 focus:ring-green-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-green-500 dark:focus:bg-slate-900"
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-bold text-slate-400">
                  RWF
                </span>
              </div>
              {actionMode === 'withdraw' && summary.availableBalance > 0 && (
                <button
                  type="button"
                  onClick={() => setAmountInput(String(summary.availableBalance))}
                  className="mt-1.5 text-xs font-semibold text-green-700 hover:underline dark:text-green-400"
                >
                  Withdraw all ({formatRwf(summary.availableBalance)})
                </button>
              )}
            </div>

            <div>
              <label
                htmlFor="wallet-tx-note"
                className="mb-1 block text-xs font-semibold text-slate-500 uppercase dark:text-slate-400"
              >
                Note
              </label>
              <input
                id="wallet-tx-note"
                type="text"
                maxLength={500}
                placeholder={
                  actionMode === 'deposit'
                    ? 'e.g. Top-up, Extra cash'
                    : 'e.g. To saving bank'
                }
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-green-600 focus:bg-white focus:ring-2 focus:ring-green-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-green-500 dark:focus:bg-slate-900"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setActionMode(null)}
                className="rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="rounded-xl bg-green-600 py-2.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-60"
              >
                {isSubmitting
                  ? 'Saving...'
                  : actionMode === 'deposit'
                    ? 'Confirm Deposit'
                    : 'Confirm Withdraw'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Wallet Activity History */}
      <section aria-label="Wallet history" className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Wallet Activity
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Rollovers, deposits &amp; withdrawals
          </span>
        </div>

        {transactions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            No wallet activity yet. Unspent daily money rolls in automatically after midnight, or tap Deposit to add funds.
          </div>
        ) : (
          <div className="space-y-2">
            {transactions.map((tx) => {
              const isInflow = tx.type === 'deposit' || tx.type === 'rollover';
              const isManual = tx.type === 'deposit' || tx.type === 'withdraw';

              return (
                <article
                  key={tx.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isInflow
                          ? 'bg-green-50 text-green-600 dark:bg-green-950/60 dark:text-green-400'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400'
                      }`}
                    >
                      {tx.type === 'deposit' ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : tx.type === 'withdraw' ? (
                        <ArrowUpRight className="h-4 w-4" />
                      ) : tx.type === 'rollover' ? (
                        <TrendingUp className="h-4 w-4" />
                      ) : (
                        <TrendingDown className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {tx.note}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatKigaliDate(tx.createdAt)} • {formatKigaliTime(tx.createdAt)}
                        {!isManual ? ' • Auto' : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`text-sm font-bold ${
                        isInflow
                          ? 'text-green-700 dark:text-green-400'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {isInflow ? '+' : '-'}
                      {formatRwf(tx.amount)}
                    </span>

                    {isManual && isOnline && (
                      <button
                        type="button"
                        disabled={deletingId === tx.id}
                        onClick={() => void handleDelete(tx.id)}
                        aria-label={`Delete ${tx.note}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
