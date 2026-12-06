import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Clock,
  Landmark,
  PiggyBank,
  Trash2,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { formatRwf, parseAmountValue } from '../shared/format.js';
import { formatKigaliDate, formatKigaliTime } from '../shared/timezone.js';
import type {
  WalletSummaryDTO,
  WalletTransactionDTO,
  WalletTransactionType,
} from '../shared/types.js';

type WalletActionMode =
  | 'deposit'
  | 'withdraw'
  | 'saving_withdraw'
  | 'to_saving'
  | 'to_wallet';

interface WalletSectionProps {
  summary: WalletSummaryDTO;
  transactions: WalletTransactionDTO[];
  isOnline: boolean;
  onCreateTransaction: (payload: {
    type: WalletActionMode;
    amount: number;
    note?: string;
  }) => Promise<void>;
  onDeleteTransaction: (id: string) => Promise<void>;
}

const ACTION_META: Record<
  WalletActionMode,
  {
    title: string;
    submitLabel: string;
    defaultNote: string;
    placeholder: string;
  }
> = {
  deposit: {
    title: 'Deposit onto Wallet',
    submitLabel: 'Confirm Deposit',
    defaultNote: '',
    placeholder: 'e.g. Top-up, Extra cash',
  },
  withdraw: {
    title: 'Withdraw from Wallet',
    submitLabel: 'Confirm Withdraw',
    defaultNote: 'Withdraw from wallet',
    placeholder: 'e.g. Cash out',
  },
  saving_withdraw: {
    title: 'Withdraw from Saving',
    submitLabel: 'Confirm Saving Withdraw',
    defaultNote: 'To saving bank',
    placeholder: 'e.g. To saving bank',
  },
  to_saving: {
    title: 'Transfer Wallet → Saving',
    submitLabel: 'Move to Saving',
    defaultNote: 'Moved to saving',
    placeholder: 'e.g. Moving extra money to saving',
  },
  to_wallet: {
    title: 'Transfer Saving → Wallet',
    submitLabel: 'Move to Wallet',
    defaultNote: 'Moved to wallet',
    placeholder: 'e.g. Needed for daily spending',
  },
};

function getTxDisplay(type: WalletTransactionType): {
  sign: '+' | '-' | '⇄';
  badge: string;
  colorClass: string;
  iconBgClass: string;
} {
  switch (type) {
    case 'deposit':
      return {
        sign: '+',
        badge: 'Wallet +',
        colorClass: 'text-green-700 dark:text-green-400',
        iconBgClass:
          'bg-green-50 text-green-600 dark:bg-green-950/60 dark:text-green-400',
      };
    case 'withdraw':
      return {
        sign: '-',
        badge: 'Wallet -',
        colorClass: 'text-slate-700 dark:text-slate-300',
        iconBgClass:
          'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400',
      };
    case 'daily_budget':
      return {
        sign: '-',
        badge: 'Wallet (Day End)',
        colorClass: 'text-slate-700 dark:text-slate-300',
        iconBgClass:
          'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
      };
    case 'daily_saving':
      return {
        sign: '+',
        badge: 'Saving +',
        colorClass: 'text-emerald-700 dark:text-emerald-400',
        iconBgClass:
          'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
      };
    case 'saving_withdraw':
      return {
        sign: '-',
        badge: 'Saving -',
        colorClass: 'text-slate-700 dark:text-slate-300',
        iconBgClass:
          'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400',
      };
    case 'to_saving':
      return {
        sign: '⇄',
        badge: 'Wallet → Saving',
        colorClass: 'text-emerald-700 dark:text-emerald-400',
        iconBgClass:
          'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
      };
    case 'to_wallet':
      return {
        sign: '⇄',
        badge: 'Saving → Wallet',
        colorClass: 'text-green-700 dark:text-green-400',
        iconBgClass:
          'bg-green-50 text-green-600 dark:bg-green-950/60 dark:text-green-400',
      };
  }
}

export function WalletSection({
  summary,
  transactions,
  isOnline,
  onCreateTransaction,
  onDeleteTransaction,
}: WalletSectionProps) {
  const [actionMode, setActionMode] = useState<WalletActionMode | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function getMaxForAction(mode: WalletActionMode): number | null {
    if (mode === 'deposit') return null;
    if (mode === 'withdraw' || mode === 'to_saving') {
      return summary.availableBalance;
    }
    return summary.savingBalance;
  }

  function openAction(mode: WalletActionMode) {
    setActionMode(mode);
    setAmountInput('');
    setNoteInput(ACTION_META[mode].defaultNote);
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

    const maxAvailable = getMaxForAction(actionMode);
    if (maxAvailable !== null && rounded > maxAvailable) {
      const sourceName =
        actionMode === 'withdraw' || actionMode === 'to_saving'
          ? 'wallet'
          : 'saving';
      setError(
        `Insufficient ${sourceName} balance (${formatRwf(maxAvailable)} available).`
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

  const maxForCurrent = actionMode ? getMaxForAction(actionMode) : null;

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
              Wallet Balance (Daily Use)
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
              <span>Today&apos;s daily budget:</span>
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
                  {summary.todayPendingSaving > 0
                    ? `${formatRwf(summary.todayPendingSaving)} unused today moves to Saving at midnight (remaining budget is deducted from Wallet).`
                    : `${formatRwf(summary.todayRemaining)} left in today's budget (deposit to Wallet to track daily savings).`}
                </span>
              </div>
            ) : summary.todayOverspend > 0 ? (
              <div className="flex items-center gap-1.5 pt-1 text-amber-200">
                <TrendingDown className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Exceeded today&apos;s budget by{' '}
                  {formatRwf(summary.todayOverspend)} (deducted from Wallet).
                </span>
              </div>
            ) : null}
          </div>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={!isOnline}
            onClick={() => openAction('deposit')}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-white px-3 py-2.5 text-xs font-bold text-green-700 shadow-xs hover:bg-green-50 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
          >
            <ArrowDownLeft className="h-4 w-4" />
            Deposit
          </button>
          <button
            type="button"
            disabled={!isOnline || summary.availableBalance <= 0}
            onClick={() => openAction('to_saving')}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-white/15 px-3 py-2.5 text-xs font-bold text-white ring-1 ring-white/30 hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
          >
            <ArrowLeftRight className="h-4 w-4" />
            To Saving
          </button>
          <button
            type="button"
            disabled={!isOnline || summary.availableBalance <= 0}
            onClick={() => openAction('withdraw')}
            className="flex items-center justify-center gap-1.5 rounded-2xl bg-white/15 px-3 py-2.5 text-xs font-bold text-white ring-1 ring-white/30 hover:bg-white/25 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
          >
            <ArrowUpRight className="h-4 w-4" />
            Withdraw
          </button>
        </div>
      </section>

      {/* Saving Balance Card */}
      <section
        aria-label="Saving balance"
        className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <PiggyBank className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Saving Balance
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Unused daily money saved automatically
              </p>
            </div>
          </div>

          <p className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400">
            {formatRwf(summary.savingBalance)}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={!isOnline || summary.savingBalance <= 0}
            onClick={() => openAction('to_wallet')}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <ArrowLeftRight className="h-4 w-4 text-green-600 dark:text-green-400" />
            Move to Wallet
          </button>
          <button
            type="button"
            disabled={!isOnline || summary.savingBalance <= 0}
            onClick={() => openAction('saving_withdraw')}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <Landmark className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Withdraw Saving
          </button>
        </div>
      </section>

      {/* Deposit / Withdraw / Transfer Form */}
      {actionMode && (
        <section
          aria-label={ACTION_META[actionMode].title}
          className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {ACTION_META[actionMode].title}
            </h3>
            {maxForCurrent !== null && (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Available: {formatRwf(maxForCurrent)}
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
              {maxForCurrent !== null && maxForCurrent > 0 && (
                <button
                  type="button"
                  onClick={() => setAmountInput(String(maxForCurrent))}
                  className="mt-1.5 text-xs font-semibold text-green-700 hover:underline dark:text-green-400"
                >
                  Use all ({formatRwf(maxForCurrent)})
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
                placeholder={ACTION_META[actionMode].placeholder}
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
                {isSubmitting ? 'Saving...' : ACTION_META[actionMode].submitLabel}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Wallet & Saving Activity History */}
      <section aria-label="Wallet and saving activity" className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Wallet &amp; Saving Activity
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Newest first
          </span>
        </div>

        {transactions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            No activity yet. Deposit money into Wallet, and unused daily allowances will move into Saving automatically after midnight.
          </div>
        ) : (
          <div className="space-y-2">
            {transactions.map((tx) => {
              const display = getTxDisplay(tx.type);
              const isAuto =
                tx.type === 'daily_budget' || tx.type === 'daily_saving';

              return (
                <article
                  key={tx.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${display.iconBgClass}`}
                    >
                      {tx.type === 'deposit' ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : tx.type === 'withdraw' || tx.type === 'saving_withdraw' ? (
                        <ArrowUpRight className="h-4 w-4" />
                      ) : tx.type === 'to_saving' || tx.type === 'to_wallet' ? (
                        <ArrowLeftRight className="h-4 w-4" />
                      ) : tx.type === 'daily_saving' ? (
                        <PiggyBank className="h-4 w-4" />
                      ) : (
                        <Clock className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {tx.note}
                        </p>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {display.badge}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatKigaliDate(tx.createdAt)} •{' '}
                        {formatKigaliTime(tx.createdAt)}
                        {isAuto ? ' • Auto' : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className={`text-sm font-bold ${display.colorClass}`}>
                      {display.sign === '⇄' ? '' : display.sign}
                      {formatRwf(tx.amount)}
                    </span>

                    {!isAuto && isOnline && (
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
