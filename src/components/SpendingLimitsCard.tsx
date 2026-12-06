import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Gauge,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { formatRwf, parseAmountValue } from '../shared/format.js';
import { getLimitPeriodLabel } from '../shared/limits.js';
import { getKigaliDateInfo } from '../shared/timezone.js';
import type { LimitPeriod, SpendingLimitDTO } from '../shared/types.js';

interface SpendingLimitsCardProps {
  limits: SpendingLimitDTO[];
  isOnline: boolean;
  onSaveLimit: (payload: {
    id?: string;
    period: LimitPeriod;
    amountLimit: number;
    warningPercent: number;
    fromDate?: string | null;
    toDate?: string | null;
  }) => Promise<void>;
  onDeleteLimit: (id: string) => Promise<void>;
}

const PERIOD_CHOICES: Array<{ id: LimitPeriod; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'custom', label: 'Custom' },
];

const WARN_PERCENT_CHOICES = [70, 80, 90];

export function SpendingLimitsCard({
  limits,
  isOnline,
  onSaveLimit,
  onDeleteLimit,
}: SpendingLimitsCardProps) {
  const todayKigali = getKigaliDateInfo().dateStr;

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [period, setPeriod] = useState<LimitPeriod>('month');
  const [amountInput, setAmountInput] = useState('');
  const [warningPercent, setWarningPercent] = useState<number>(80);
  const [fromDate, setFromDate] = useState(todayKigali);
  const [toDate, setToDate] = useState(todayKigali);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [expandedWeekIds, setExpandedWeekIds] = useState<Record<string, boolean>>({});

  function toggleWeekBreakdown(id: string) {
    setExpandedWeekIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function openNewForm() {
    setEditingId(undefined);
    setPeriod('month');
    setAmountInput('');
    setWarningPercent(80);
    setFromDate(todayKigali);
    setToDate(todayKigali);
    setError(null);
    setIsFormOpen(true);
  }

  function openEditForm(limit: SpendingLimitDTO) {
    setEditingId(limit.id);
    setPeriod(limit.period);
    setAmountInput(String(limit.amountLimit));
    setWarningPercent(limit.warningPercent);
    setFromDate(limit.fromDate ?? todayKigali);
    setToDate(limit.toDate ?? todayKigali);
    setError(null);
    setIsFormOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSaving) return;

    const parsed = parseAmountValue(amountInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError('Enter a limit amount greater than 0.');
      return;
    }

    const rounded = Math.round(parsed * 100) / 100;
    if (rounded <= 0) {
      setError('Enter a limit amount greater than 0.');
      return;
    }

    if (period === 'custom' && (!fromDate || !toDate)) {
      setError('Select both start and end dates.');
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      await onSaveLimit({
        id: editingId,
        period,
        amountLimit: rounded,
        warningPercent,
        fromDate: period === 'custom' ? fromDate : null,
        toDate: period === 'custom' ? toDate : null,
      });
      setIsFormOpen(false);
      setEditingId(undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save spending limit.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRemove(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    try {
      await onDeleteLimit(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete spending limit.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section
      aria-label="Spending limits"
      className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Gauge className="h-4 w-4 text-green-600 dark:text-green-400" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Spending Limits
          </h2>
        </div>

        {!isFormOpen ? (
          <button
            type="button"
            disabled={!isOnline}
            onClick={openNewForm}
            className="inline-flex items-center gap-1 rounded-xl bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-100 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-green-950/60 dark:text-green-300 dark:hover:bg-green-900/60"
          >
            <Plus className="h-3.5 w-3.5" />
            Set Limit
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIsFormOpen(false)}
            aria-label="Close limit form"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {isFormOpen && (
        <form
          onSubmit={handleSubmit}
          className="mt-3.5 space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50"
        >
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-500 uppercase dark:text-slate-400">
              Time Period
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {PERIOD_CHOICES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriod(opt.id)}
                  className={`rounded-xl px-2 py-2 text-xs font-semibold transition-colors ${
                    period === opt.id
                      ? 'bg-green-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {period === 'custom' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="limit-from-date"
                  className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  From
                </label>
                <input
                  id="limit-from-date"
                  type="date"
                  value={fromDate}
                  max={toDate || undefined}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-green-600 focus:ring-2 focus:ring-green-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-green-500 dark:focus:bg-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="limit-to-date"
                  className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  To
                </label>
                <input
                  id="limit-to-date"
                  type="date"
                  value={toDate}
                  min={fromDate || undefined}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-green-600 focus:ring-2 focus:ring-green-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-green-500 dark:focus:bg-slate-900"
                />
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="limit-amount-input"
              className="mb-1 block text-xs font-semibold text-slate-500 uppercase dark:text-slate-400"
            >
              Max Amount Not to Exceed (RWF)
            </label>
            <div className="relative">
              <input
                id="limit-amount-input"
                type="text"
                inputMode="numeric"
                placeholder="e.g. 50,000"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value.replace(/[^\d.,]/g, ''));
                  if (error) setError(null);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-14 pl-3 text-base font-bold text-slate-900 placeholder:text-slate-400 focus:border-green-600 focus:ring-2 focus:ring-green-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-green-500 dark:focus:bg-slate-900"
              />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-bold text-slate-400">
                RWF
              </span>
            </div>
          </div>

          <div>
            <span className="mb-1 block text-xs font-semibold text-slate-500 uppercase dark:text-slate-400">
              Warn Me When Spending Reaches
            </span>
            <div className="grid grid-cols-3 gap-2">
              {WARN_PERCENT_CHOICES.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setWarningPercent(pct)}
                  className={`rounded-xl py-1.5 text-xs font-semibold ${
                    warningPercent === pct
                      ? 'bg-amber-500 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {pct}% of limit
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="flex-1 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 rounded-xl bg-green-600 py-2.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-60"
            >
              {isSaving ? 'Saving...' : editingId ? 'Update Limit' : 'Save Limit'}
            </button>
          </div>
        </form>
      )}

      {limits.length === 0 && !isFormOpen ? (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Set a spending limit for today, this week, this month, or custom dates to get warned before you exceed it.
        </p>
      ) : (
        <div className="mt-3 space-y-2.5">
          {limits.map((limit) => {
            const label = getLimitPeriodLabel(
              limit.period,
              limit.fromDate,
              limit.toDate
            );
            const barWidth = Math.min(100, Math.max(0, limit.percentUsed));
            const overAmount = Math.max(
              0,
              Math.round((limit.spentAmount - limit.amountLimit) * 100) / 100
            );

            const barColor =
              limit.status === 'exceeded'
                ? 'bg-red-600'
                : limit.status === 'warning'
                  ? 'bg-amber-500'
                  : 'bg-green-600';

            return (
              <div
                key={limit.id}
                className={`rounded-2xl border p-3 ${
                  limit.status === 'exceeded'
                    ? 'border-red-200 bg-red-50/60 dark:border-red-900/50 dark:bg-red-950/20'
                    : limit.status === 'warning'
                      ? 'border-amber-200 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-950/20'
                      : 'border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {label}
                      </span>
                      {limit.status === 'exceeded' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700 dark:bg-red-900/50 dark:text-red-300">
                          <AlertTriangle className="h-3 w-3" />
                          Exceeded
                        </span>
                      ) : limit.status === 'warning' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                          <AlertTriangle className="h-3 w-3" />
                          Near Limit ({limit.percentUsed}%)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-semibold text-green-700 dark:bg-green-900/50 dark:text-green-300">
                          <CheckCircle2 className="h-3 w-3" />
                          {limit.percentUsed}%
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                      {formatRwf(limit.spentAmount)} / {formatRwf(limit.amountLimit)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={!isOnline}
                      onClick={() => openEditForm(limit)}
                      aria-label={`Edit ${label}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-slate-700 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!isOnline || deletingId === limit.id}
                      onClick={() => void handleRemove(limit.id)}
                      aria-label={`Delete ${label}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-red-100 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950/60 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${barColor}`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>

                {/* Daily & Weekly Breakdown */}
                {limit.breakdown && (
                  <div className="mt-2.5 space-y-1.5 rounded-xl bg-white/80 p-2.5 text-[11px] dark:bg-slate-900/70">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-slate-500 dark:text-slate-400">
                        Daily target ({limit.breakdown.daysCount}{' '}
                        {limit.breakdown.daysCount === 1 ? 'day' : 'days'}):
                      </span>
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {formatRwf(limit.breakdown.dailyAllowance)} / day
                      </span>
                    </div>

                    {limit.breakdown.weeklyAllowance !== null &&
                      limit.period !== 'week' && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-slate-500 dark:text-slate-400">
                            Weekly target (~{limit.breakdown.weeksCount} weeks):
                          </span>
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {formatRwf(limit.breakdown.weeklyAllowance)} / week
                          </span>
                        </div>
                      )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                      <span className="font-medium text-slate-500 dark:text-slate-400">
                        Today: {formatRwf(limit.breakdown.todaySpent)} /{' '}
                        {formatRwf(limit.breakdown.dailyAllowance)}
                      </span>
                      {limit.breakdown.todayOverspend > 0 ? (
                        <span className="font-semibold text-red-600 dark:text-red-400">
                          {formatRwf(limit.breakdown.todayOverspend)} over today
                        </span>
                      ) : (
                        <span className="font-semibold text-green-700 dark:text-green-400">
                          {formatRwf(limit.breakdown.todayRemaining)} left today
                        </span>
                      )}
                    </div>

                    {limit.breakdown.weekSlices.length > 0 && (
                      <div className="border-t border-slate-100 pt-1.5 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => toggleWeekBreakdown(limit.id)}
                          className="flex w-full items-center justify-between font-semibold text-green-700 hover:underline dark:text-green-400"
                        >
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="h-3.5 w-3.5" />
                            Weekly breakdown ({limit.breakdown.weekSlices.length} weeks)
                          </span>
                          {expandedWeekIds[limit.id] ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>

                        {expandedWeekIds[limit.id] && (
                          <div className="mt-2 space-y-1.5">
                            {limit.breakdown.weekSlices.map((slice) => {
                              const overSlice =
                                slice.spentAmount > slice.allocatedAmount;
                              return (
                                <div
                                  key={slice.label}
                                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-800/70"
                                >
                                  <span className="text-slate-600 dark:text-slate-300">
                                    {slice.label}
                                  </span>
                                  <span
                                    className={`font-semibold ${
                                      overSlice
                                        ? 'text-red-600 dark:text-red-400'
                                        : 'text-slate-800 dark:text-slate-100'
                                    }`}
                                  >
                                    {formatRwf(slice.spentAmount)} /{' '}
                                    {formatRwf(slice.allocatedAmount)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <p className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {limit.status === 'exceeded'
                    ? `${formatRwf(overAmount)} over your ${limit.amountLimit.toLocaleString()} RWF limit`
                    : `${formatRwf(limit.remainingAmount)} left (warns at ${limit.warningPercent}%)`}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
