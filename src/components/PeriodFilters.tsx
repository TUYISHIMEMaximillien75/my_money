import { Calendar } from 'lucide-react';
import type { FilterPeriod } from '../shared/timezone.js';

interface PeriodFiltersProps {
  period: FilterPeriod;
  customFrom: string;
  customTo: string;
  onPeriodChange: (period: FilterPeriod) => void;
  onCustomRangeChange: (from: string, to: string) => void;
}

const PERIOD_OPTIONS: Array<{ id: FilterPeriod; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom' },
];

export function PeriodFilters({
  period,
  customFrom,
  customTo,
  onPeriodChange,
  onCustomRangeChange,
}: PeriodFiltersProps) {
  return (
    <section aria-label="Expense period filters" className="space-y-3">
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {PERIOD_OPTIONS.map((option) => {
          const active = period === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onPeriodChange(option.id)}
              className={`flex-1 rounded-xl px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
                active
                  ? 'bg-green-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {period === 'custom' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Calendar className="h-3.5 w-3.5 text-green-600 dark:text-green-400" />
            <span>Custom Date Range (Africa/Kigali)</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="filter-from-date"
                className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                From
              </label>
              <input
                id="filter-from-date"
                type="date"
                value={customFrom}
                max={customTo || undefined}
                onChange={(e) => onCustomRangeChange(e.target.value, customTo)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-green-600 focus:bg-white focus:ring-2 focus:ring-green-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-green-500 dark:focus:bg-slate-900"
              />
            </div>
            <div>
              <label
                htmlFor="filter-to-date"
                className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                To
              </label>
              <input
                id="filter-to-date"
                type="date"
                value={customTo}
                min={customFrom || undefined}
                onChange={(e) => onCustomRangeChange(customFrom, e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-green-600 focus:bg-white focus:ring-2 focus:ring-green-600/20 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-green-500 dark:focus:bg-slate-900"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
