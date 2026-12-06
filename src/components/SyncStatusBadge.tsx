import { AlertCircle, CheckCircle2, Clock, RefreshCw, WifiOff } from 'lucide-react';
import type { GlobalSyncState } from '../shared/types.js';

interface SyncStatusBadgeProps {
  state: GlobalSyncState;
  pendingCount: number;
  failedCount: number;
  onSyncNow: () => void;
}

export function SyncStatusBadge({
  state,
  pendingCount,
  failedCount,
  onSyncNow,
}: SyncStatusBadgeProps) {
  if (state === 'syncing') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700 ring-1 ring-green-600/20 dark:bg-green-950/60 dark:text-green-300 dark:ring-green-500/30">
        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
        Syncing...
      </span>
    );
  }

  if (state === 'failed') {
    return (
      <button
        type="button"
        onClick={onSyncNow}
        className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 ring-1 ring-red-600/20 hover:bg-red-100 dark:bg-red-950/60 dark:text-red-300 dark:ring-red-500/30"
      >
        <AlertCircle className="h-3.5 w-3.5" />
        Sync Failed ({failedCount})
      </button>
    );
  }

  if (state === 'offline') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-600/20 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-500/30">
        <WifiOff className="h-3.5 w-3.5" />
        Offline{pendingCount > 0 ? ` • ${pendingCount} Pending` : ''}
      </span>
    );
  }

  if (state === 'pending') {
    return (
      <button
        type="button"
        onClick={onSyncNow}
        className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-600/20 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-500/30"
      >
        <Clock className="h-3.5 w-3.5" />
        Pending Sync ({pendingCount})
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700 ring-1 ring-green-600/20 dark:bg-green-950/60 dark:text-green-300 dark:ring-green-500/30">
      <CheckCircle2 className="h-3.5 w-3.5" />
      Synced
    </span>
  );
}
