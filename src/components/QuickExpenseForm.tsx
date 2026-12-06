import { AlertTriangle, Check, Loader2, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { formatRwf, parseAmountValue } from '../shared/format.js';
import { evaluateLimitStatus, getLimitPeriodLabel } from '../shared/limits.js';
import type { SpendingLimitDTO } from '../shared/types.js';

interface QuickExpenseFormProps {
  onSaveExpense: (amount: number, reason: string) => Promise<{
    mode: 'synced' | 'offline';
    amount: number;
  }>;
  activeLimits?: SpendingLimitDTO[];
  walletDailyAllowance?: number | null;
  walletTodaySpent?: number;
  walletAvailableBalance?: number;
  autoFocusTrigger?: number;
}

export function QuickExpenseForm({
  onSaveExpense,
  activeLimits = [],
  walletDailyAllowance = null,
  walletTodaySpent = 0,
  walletAvailableBalance = 0,
  autoFocusTrigger = 0,
}: QuickExpenseFormProps) {
  const [amountInput, setAmountInput] = useState('');
  const [reasonInput, setReasonInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    text: string;
    mode: 'synced' | 'offline';
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submitLockRef = useRef(false);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      amountRef.current?.focus();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [autoFocusTrigger]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => {
      setFeedback(null);
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  function handleAmountChange(raw: string) {
    // Allow digits, commas, and optional single decimal point
    const sanitized = raw.replace(/[^\d.,]/g, '');
    setAmountInput(sanitized);
    if (error) setError(null);
  }

  const projectedLimitAlerts = useMemo(() => {
    if (activeLimits.length === 0) return [];
    const parsed = parseAmountValue(amountInput);
    const pendingAdd = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    if (pendingAdd <= 0) return [];

    const alerts: Array<{
      id: string;
      label: string;
      status: 'warning' | 'exceeded';
      projectedSpent: number;
      amountLimit: number;
      remainingAmount: number;
      overAmount: number;
      percentUsed: number;
    }> = [];

    for (const limit of activeLimits) {
      const projectedSpent = limit.spentAmount + pendingAdd;
      const evaluated = evaluateLimitStatus(
        projectedSpent,
        limit.amountLimit,
        limit.warningPercent
      );
      if (evaluated.status === 'warning' || evaluated.status === 'exceeded') {
        alerts.push({
          id: limit.id,
          label: getLimitPeriodLabel(limit.period, limit.fromDate, limit.toDate),
          status: evaluated.status,
          projectedSpent: evaluated.spentAmount,
          amountLimit: limit.amountLimit,
          remainingAmount: evaluated.remainingAmount,
          overAmount: evaluated.overAmount,
          percentUsed: evaluated.percentUsed,
        });
      }
    }

    return alerts;
  }, [activeLimits, amountInput]);

  const projectedDailyWalletNotice = useMemo(() => {
    if (walletDailyAllowance === null || walletDailyAllowance <= 0) return null;
    const parsed = parseAmountValue(amountInput);
    const pendingAdd = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    if (pendingAdd <= 0) return null;

    const projectedToday = walletTodaySpent + pendingAdd;
    if (projectedToday <= walletDailyAllowance) return null;

    const extraNeeded =
      Math.round((projectedToday - walletDailyAllowance) * 100) / 100;
    const prevOverspend = Math.max(0, walletTodaySpent - walletDailyAllowance);
    const prevWalletUsed = Math.min(walletAvailableBalance + prevOverspend, prevOverspend);
    const walletAfterPrev = walletAvailableBalance;
    const additionalFromWallet = Math.min(
      walletAfterPrev,
      Math.max(0, projectedToday - Math.max(walletTodaySpent, walletDailyAllowance))
    );
    const uncovered = Math.max(
      0,
      Math.round((extraNeeded - (prevWalletUsed + additionalFromWallet)) * 100) / 100
    );

    if (additionalFromWallet > 0 && uncovered <= 0) {
      return `Today's daily allowance (${formatRwf(walletDailyAllowance)}) will be exceeded — ${formatRwf(additionalFromWallet)} will be taken from your Wallet.`;
    }
    if (additionalFromWallet > 0 && uncovered > 0) {
      return `Exceeds today's allowance (${formatRwf(walletDailyAllowance)}) and empties your Wallet (${formatRwf(additionalFromWallet)} from wallet, ${formatRwf(uncovered)} over).`;
    }
    return `Exceeds today's daily allowance (${formatRwf(walletDailyAllowance)}) by ${formatRwf(extraNeeded)} (Wallet is empty).`;
  }, [
    amountInput,
    walletAvailableBalance,
    walletDailyAllowance,
    walletTodaySpent,
  ]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitLockRef.current || isSubmitting) return;

    const parsed = parseAmountValue(amountInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Enter an amount greater than 0.');
      amountRef.current?.focus();
      return;
    }

    const rounded = Math.round(parsed * 100) / 100;
    if (rounded <= 0) {
      setError('Enter an amount greater than 0.');
      amountRef.current?.focus();
      return;
    }

    const trimmedReason = reasonInput.trim();
    if (!trimmedReason) {
      setError('Enter a reason for this expense.');
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setError(null);
    setFeedback(null);

    try {
      const result = await onSaveExpense(rounded, trimmedReason);
      setAmountInput('');
      setReasonInput('');
      setFeedback({
        mode: result.mode,
        text:
          result.mode === 'synced'
            ? `Saved ${formatRwf(result.amount)}`
            : `Saved ${formatRwf(result.amount)} offline (pending sync)`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
      // Return focus to the amount field for fast consecutive entries
      window.requestAnimationFrame(() => {
        amountRef.current?.focus();
      });
    }
  }

  return (
    <section
      aria-label="Record an expense"
      className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Record Expense
        </h2>
        <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
          Fast entry
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        <div>
          <label
            htmlFor="expense-amount"
            className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
          >
            Amount (RWF)
          </label>
          <div className="relative">
            <input
              ref={amountRef}
              id="expense-amount"
              type="text"
              inputMode="numeric"
              enterKeyHint="next"
              autoComplete="off"
              placeholder="e.g. 2,000"
              value={amountInput}
              onChange={(e) => handleAmountChange(e.target.value)}
              disabled={isSubmitting}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 py-3.5 pr-16 pl-4 text-2xl font-bold tracking-tight text-slate-900 placeholder:text-lg placeholder:font-normal placeholder:text-slate-400 focus:border-green-600 focus:bg-white focus:ring-2 focus:ring-green-600/20 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-green-500 dark:focus:bg-slate-900"
            />
            <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm font-bold text-slate-500 dark:text-slate-400">
              RWF
            </span>
          </div>
        </div>

        <div>
          <label
            htmlFor="expense-reason"
            className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
          >
            Reason
          </label>
          <input
            id="expense-reason"
            type="text"
            enterKeyHint="done"
            autoComplete="off"
            maxLength={500}
            placeholder="What was this money spent on?"
            value={reasonInput}
            onChange={(e) => {
              setReasonInput(e.target.value);
              if (error) setError(null);
            }}
            disabled={isSubmitting}
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-green-600 focus:bg-white focus:ring-2 focus:ring-green-600/20 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-green-500 dark:focus:bg-slate-900"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {projectedLimitAlerts.map((alert) => (
          <div
            key={alert.id}
            role="status"
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              alert.status === 'exceeded'
                ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300'
                : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300'
            }`}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              {alert.status === 'exceeded'
                ? `Heads up: Saving this will exceed your ${alert.label} (${formatRwf(alert.amountLimit)}) by ${formatRwf(alert.overAmount)}.`
                : `Heads up: Saving this puts your ${alert.label} at ${alert.percentUsed}% (${formatRwf(alert.projectedSpent)} / ${formatRwf(alert.amountLimit)}, ${formatRwf(alert.remainingAmount)} left).`}
            </span>
          </div>
        ))}

        {projectedDailyWalletNotice && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{projectedDailyWalletNotice}</span>
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium ${
              feedback.mode === 'synced'
                ? 'border-green-200 bg-green-50 text-green-800 dark:border-green-900/50 dark:bg-green-950/40 dark:text-green-300'
                : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300'
            }`}
          >
            <Check className="h-4 w-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-green-600 px-5 py-4 text-base font-semibold text-white shadow-sm hover:bg-green-700 active:bg-green-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Plus className="h-5 w-5" />
              Save Expense
            </>
          )}
        </button>
      </form>
    </section>
  );
}
