import type { FilterPeriod } from './timezone.js';

export type LimitPeriod = Exclude<FilterPeriod, 'all'>;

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

export type LimitAlertStatus = 'ok' | 'warning' | 'exceeded';

export interface WeekSliceBreakdown {
  label: string;
  fromDate: string;
  toDate: string;
  daysCount: number;
  allocatedAmount: number;
  spentAmount: number;
}

export interface LimitBreakdownDTO {
  daysCount: number;
  weeksCount: number;
  dailyAllowance: number;
  weeklyAllowance: number | null;
  todaySpent: number;
  todayRemaining: number;
  todayOverspend: number;
  weekSlices: WeekSliceBreakdown[];
}

export interface SpendingLimitDTO {
  id: string;
  period: LimitPeriod;
  amountLimit: number;
  warningPercent: number;
  fromDate: string | null;
  toDate: string | null;
  spentAmount: number;
  remainingAmount: number;
  percentUsed: number;
  status: LimitAlertStatus;
  periodStartIso: string;
  periodEndExclusiveIso: string;
  createdAt: string;
  breakdown: LimitBreakdownDTO;
}

export interface LimitsResponseDTO {
  limits: SpendingLimitDTO[];
}

export type WalletTransactionType =
  | 'deposit'
  | 'withdraw'
  | 'saving_withdraw'
  | 'to_saving'
  | 'to_wallet'
  | 'daily_budget'
  | 'daily_saving';

export interface WalletTransactionDTO {
  id: string;
  type: WalletTransactionType;
  amount: number;
  note: string;
  refDate: string | null;
  createdAt: string;
}

export interface WalletSummaryDTO {
  settledBalance: number;
  availableBalance: number;
  savingBalance: number;
  todayDailyLimit: number | null;
  todaySpent: number;
  todayRemaining: number;
  todayPendingSaving: number;
  todayOverspend: number;
  activeLimitLabel: string | null;
}

export interface WalletResponseDTO {
  summary: WalletSummaryDTO;
  transactions: WalletTransactionDTO[];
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
