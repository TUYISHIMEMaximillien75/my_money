import type { FilterPeriod } from './timezone.js';

export interface ExpenseDTO {
  id: string;
  amount: number;
  reason: string;
  createdAt: string;
}

export interface ExpenseSummaryDTO {
  totalAmount: number;
  count: number;
  averageAmount: number;
}

export interface ExpensesResponseDTO {
  expenses: ExpenseDTO[];
  summary: ExpenseSummaryDTO;
  period: FilterPeriod;
  fromDate: string | null;
  toDate: string | null;
}

export type PendingSyncStatus = 'pending' | 'failed';

export interface PendingExpenseRecord {
  id: string;
  amount: number;
  reason: string;
  createdAtLocal: string;
  syncStatus: PendingSyncStatus;
  attempts: number;
  lastError?: string;
}

export type GlobalSyncState = 'synced' | 'pending' | 'syncing' | 'failed' | 'offline';
