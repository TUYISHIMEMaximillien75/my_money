import {
  AlertCircle,
  Clock,
  Receipt,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { formatRwf } from '../shared/format.js';
import { formatKigaliDate, formatKigaliTime } from '../shared/timezone.js';
import type { ExpenseDTO, PendingExpenseRecord } from '../shared/types.js';

interface ExpenseListProps {
  expenses: ExpenseDTO[];
  pendingExpenses: PendingExpenseRecord[];
  isLoading: boolean;
  onDeleteSynced: (id: string) => Promise<void>;
  onDeletePending: (id: string) => Promise<void>;
  onRetrySync: () => void;
  limit?: number;
  onViewAllClick?: () => void;
}

type ConfirmTarget =
  | { kind: 'synced'; item: ExpenseDTO }
  | { kind: 'pending'; item: PendingExpenseRecord };

export function ExpenseList({
  expenses,
  pendingExpenses,
  isLoading,
  onDeleteSynced,
  onDeletePending,
  onRetrySync,
  limit,
  onViewAllClick,
}: ExpenseListProps) {
  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const visiblePending =
    limit !== undefined ? pendingExpenses.slice(0, limit) : pendingExpenses;
  const remainingLimit =
    limit !== undefined ? Math.max(0, limit - visiblePending.length) : undefined;
  const visibleSynced =
    remainingLimit !== undefined ? expenses.slice(0, remainingLimit) : expenses;

  const totalCount = pendingExpenses.length + expenses.length;
  const hasMore = limit !== undefined && totalCount > limit;

  async function handleConfirmDelete() {
    if (!confirmTarget || deletingId) return;

    const targetId = confirmTarget.item.id;
    setDeletingId(targetId);
    setDeleteError(null);

    try {
      if (confirmTarget.kind === 'synced') {
        await onDeleteSynced(targetId);
      } else {
        await onDeletePending(targetId);
      }
      setConfirmTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete expense.');
    } finally {
      setDeletingId(null);
    }
  }

  if (isLoading && totalCount === 0) {
    return (
      <div className="space-y-2.5">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-18 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
          />
        ))}
      </div>
    );
  }

  if (totalCount === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-slate-200 bg-white px-6 py-10 text-center dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
          <Receipt className="h-6 w-6" />
        </div>
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
          No expenses recorded for this period
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Enter an amount and reason above to record your first expense.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-2.5">
        {visiblePending.map((item) => {
          const isFailed = item.syncStatus === 'failed';
          return (
            <article
              key={`pending-${item.id}`}
              className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 shadow-xs ${
                isFailed
                  ? 'border-red-200 bg-red-50/50 dark:border-red-900/50 dark:bg-red-950/20'
                  : 'border-amber-200 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/20'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                    {item.reason}
                  </p>
                  {isFailed ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-900/50 dark:text-red-300">
                      <AlertCircle className="h-3 w-3" />
                      Sync Failed
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                      <Clock className="h-3 w-3" />
                      Pending Sync
                    </span>
                  )}
                </div>

                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {formatKigaliDate(item.createdAtLocal)} •{' '}
                  {formatKigaliTime(item.createdAtLocal)} (local time)
                </p>

                {isFailed && item.lastError && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                    {item.lastError}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span className="text-base font-bold text-slate-900 sm:text-lg dark:text-slate-100">
                  {formatRwf(item.amount)}
                </span>
                {isFailed && (
                  <button
                    type="button"
                    onClick={onRetrySync}
                    aria-label="Retry sync"
                    title="Retry sync"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-red-600 hover:bg-red-100 dark:text-red-400 dark:hover:bg-red-950/60"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setConfirmTarget({ kind: 'pending', item });
                  }}
                  aria-label={`Delete pending expense ${item.reason}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </article>
          );
        })}

        {visibleSynced.map((item) => (
          <article
            key={item.id}
            className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                {item.reason}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {formatKigaliDate(item.createdAt)} • {formatKigaliTime(item.createdAt)}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span className="text-base font-bold text-green-700 sm:text-lg dark:text-green-400">
                {formatRwf(item.amount)}
              </span>
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setConfirmTarget({ kind: 'synced', item });
                }}
                aria-label={`Delete expense ${item.reason}`}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </article>
        ))}

        {hasMore && onViewAllClick && (
          <button
            type="button"
            onClick={onViewAllClick}
            className="w-full rounded-2xl border border-slate-200 bg-white py-3 text-sm font-semibold text-green-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-green-400 dark:hover:bg-slate-800"
          >
            View all {totalCount} expenses in History
          </button>
        )}
      </div>

      {confirmTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-4 sm:items-center"
        >
          <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3
              id="delete-dialog-title"
              className="text-lg font-bold text-slate-900 dark:text-slate-100"
            >
              Delete Expense?
            </h3>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Remove{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {confirmTarget.item.reason}
              </span>{' '}
              (
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {formatRwf(confirmTarget.item.amount)}
              </span>
              )? This action cannot be undone.
            </p>

            {deleteError && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {deleteError}
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setConfirmTarget(null)}
                className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={handleConfirmDelete}
                className="rounded-2xl bg-red-600 px-4 py-3 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingId ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
