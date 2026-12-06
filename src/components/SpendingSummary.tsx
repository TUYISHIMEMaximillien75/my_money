import { Clock, Hash, TrendingUp } from 'lucide-react';
import { formatRwf } from '../shared/format.js';
import type { FilterPeriod } from '../shared/timezone.js';
import type { ExpenseSummaryDTO } from '../shared/types.js';

interface SpendingSummaryProps {
  summary: ExpenseSummaryDTO;
  period: FilterPeriod;
  fromDate: string | null;
  toDate: string | null;
  pendingTotalAmount: number;
  pendingCount: number;
  isLoading: boolean;
}

function getPeriodTitle(
  period: FilterPeriod,
  fromDate: string | null,
  toDate: string | null
): string {
  switch (period) {
    case 'today':
      return "Today's Spending";
    case 'week':
      return "This Week's Spending";
    case 'month':
      return "This Month's Spending";
    case 'all':
      return 'All-Time Spending';
    case 'custom':
      if (fromDate && toDate) {
        return fromDate === toDate ? `Spending on ${fromDate}` : `${fromDate} to ${toDate}`;
      }
      return 'Custom Range Spending';
  }
}

export function SpendingSummary({
  summary,
  period,
  fromDate,
  toDate,
  pendingTotalAmount,
  pendingCount,
  isLoading,
}: SpendingSummaryProps) {
  const title = getPeriodTitle(period, fromDate, toDate);

  return (
    <section aria-label="Spending summary" className="space-y-3">
      <div className="rounded-3xl border border-green-200/80 bg-gradient-to-br from-green-600 to-green-700 p-5 text-white shadow-sm dark:border-green-800/60 dark:from-green-700 dark:to-green-800">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold tracking-wide text-green-100 uppercase">
            {title}
          </span>
          <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-green-50">
            Africa/Kigali
          </span>
        </div>

        <div className="mt-2 flex items-baseline gap-2">
          <p className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            {isLoading && summary.count === 0 ? '...' : formatRwf(summary.totalAmount)}
          </p>
        </div>

        {pendingCount > 0 && (
          <div className="mt-3 flex items-center gap-1.5 rounded-xl bg-black/15 px-3 py-1.5 text-xs font-medium text-amber-100">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>
              + {formatRwf(pendingTotalAmount)} pending sync ({pendingCount}{' '}
              {pendingCount === 1 ? 'entry' : 'entries'} saved locally)
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Hash className="h-3.5 w-3.5 text-green-600 dark:text-green-400" />
            <span>Expenses</span>
          </div>
          <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
            {summary.count}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <TrendingUp className="h-3.5 w-3.5 text-green-600 dark:text-green-400" />
            <span>Average</span>
          </div>
          <p className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
            {formatRwf(summary.averageAmount)}
          </p>
        </div>
      </div>
    </section>
  );
}
