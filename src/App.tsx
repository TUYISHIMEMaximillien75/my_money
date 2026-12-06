import {
  AlertTriangle,
  History,
  Home,
  Lock,
  Moon,
  Sun,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ExpenseList } from './components/ExpenseList.tsx';
import { LockScreen } from './components/LockScreen.tsx';
import { PeriodFilters } from './components/PeriodFilters.tsx';
import { QuickExpenseForm } from './components/QuickExpenseForm.tsx';
import { SpendingLimitsCard } from './components/SpendingLimitsCard.tsx';
import { SpendingSummary } from './components/SpendingSummary.tsx';
import { SyncStatusBadge } from './components/SyncStatusBadge.tsx';
import { WalletSection } from './components/WalletSection.tsx';
import {
  ApiError,
  checkSession,
  createExpense,
  createWalletTransaction,
  deleteExpense,
  deleteLimit,
  deleteWalletTransaction,
  fetchExpenses,
  fetchLimits,
  fetchWallet,
  login,
  logout,
  saveLimit,
} from './lib/api.ts';
import {
  addPendingExpense,
  clearAllOfflineData,
  getCachedExpenses,
  getCachedLimits,
  getCachedWallet,
  getPendingExpenses,
  hasValidOfflineUnlockHint,
  mergeCachedExpenses,
  removeCachedExpense,
  removePendingExpense,
  replaceCachedExpenses,
  replaceCachedLimits,
  saveCachedWallet,
  setOfflineUnlockHint,
  updatePendingExpense,
} from './lib/offlineDb.ts';
import { formatRwf } from './shared/format.js';
import { evaluateLimitStatus, getLimitPeriodLabel } from './shared/limits.js';
import {
  getKigaliDateInfo,
  getKigaliPeriodBounds,
  type FilterPeriod,
} from './shared/timezone.ts';
import type {
  ExpenseDTO,
  ExpenseSummaryDTO,
  GlobalSyncState,
  LimitPeriod,
  PendingExpenseRecord,
  SpendingLimitDTO,
  WalletResponseDTO,
} from './shared/types.js';

type AuthState = 'checking' | 'locked' | 'authenticated';
type ActiveTab = 'home' | 'wallet' | 'history';

const EMPTY_WALLET: WalletResponseDTO = {
  summary: {
    settledBalance: 0,
    availableBalance: 0,
    savingBalance: 0,
    todayDailyLimit: null,
    todaySpent: 0,
    todayRemaining: 0,
    todayPendingSaving: 0,
    todayOverspend: 0,
    activeLimitLabel: null,
  },
  transactions: [],
};

function computeLocalSummary(items: ExpenseDTO[]): ExpenseSummaryDTO {
  const count = items.length;
  if (count === 0) {
    return { totalAmount: 0, count: 0, averageAmount: 0 };
  }
  let totalCents = 0;
  for (const item of items) {
    totalCents += Math.round(item.amount * 100);
  }
  return {
    totalAmount: totalCents / 100,
    count,
    averageAmount: Math.round(totalCents / count) / 100,
  };
}

function isWithinBounds(
  isoTimestamp: string,
  start: Date | null,
  endExclusive: Date | null
): boolean {
  const ts = new Date(isoTimestamp).getTime();
  if (start && ts < start.getTime()) return false;
  if (endExclusive && ts >= endExclusive.getTime()) return false;
  return true;
}

export default function App() {
  const todayKigali = useMemo(() => getKigaliDateInfo().dateStr, []);

  const [isDark, setIsDark] = useState<boolean>(() =>
    document.documentElement.classList.contains('dark')
  );
  const [authState, setAuthState] = useState<AuthState>('checking');
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [isOnline, setIsOnline] = useState<boolean>(() => navigator.onLine);

  const [period, setPeriod] = useState<FilterPeriod>('today');
  const [customFrom, setCustomFrom] = useState<string>(todayKigali);
  const [customTo, setCustomTo] = useState<string>(todayKigali);

  const [expenses, setExpenses] = useState<ExpenseDTO[]>([]);
  const [summary, setSummary] = useState<ExpenseSummaryDTO>({
    totalAmount: 0,
    count: 0,
    averageAmount: 0,
  });
  const [boundsInfo, setBoundsInfo] = useState<{
    fromDate: string | null;
    toDate: string | null;
  }>({ fromDate: todayKigali, toDate: todayKigali });

  const [pendingExpenses, setPendingExpenses] = useState<PendingExpenseRecord[]>([]);
  const [limits, setLimits] = useState<SpendingLimitDTO[]>([]);
  const [wallet, setWallet] = useState<WalletResponseDTO>(EMPTY_WALLET);
  const [isLoadingExpenses, setIsLoadingExpenses] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [autoFocusCounter, setAutoFocusCounter] = useState<number>(0);

  const syncInFlightRef = useRef(false);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      try {
        localStorage.setItem('my_money_theme', next ? 'dark' : 'light');
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  const loadPendingFromDb = useCallback(async () => {
    try {
      const items = await getPendingExpenses();
      setPendingExpenses(items);
      return items;
    } catch {
      return [];
    }
  }, []);

  const loadLimitsFromServer = useCallback(async () => {
    try {
      const res = await fetchLimits();
      setLimits(res.limits);
      await replaceCachedLimits(res.limits);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await setOfflineUnlockHint(null);
        setAuthState('locked');
        return;
      }
      if (err instanceof ApiError && err.isNetworkError) {
        const cached = await getCachedLimits();
        setLimits(cached);
      }
    }
  }, []);

  const loadWalletFromServer = useCallback(async () => {
    try {
      const res = await fetchWallet();
      setWallet(res);
      await saveCachedWallet(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await setOfflineUnlockHint(null);
        setAuthState('locked');
        return;
      }
      if (err instanceof ApiError && err.isNetworkError) {
        const cached = await getCachedWallet();
        if (cached) {
          setWallet(cached);
        }
      }
    }
  }, []);

  const loadExpensesForPeriod = useCallback(
    async (
      targetPeriod: FilterPeriod,
      fromDate: string,
      toDate: string
    ) => {
      setIsLoadingExpenses(true);
      setLoadError(null);

      try {
        const res = await fetchExpenses(targetPeriod, fromDate, toDate);
        setExpenses(res.expenses);
        setSummary(res.summary);
        setBoundsInfo({ fromDate: res.fromDate, toDate: res.toDate });
        setIsOnline(true);

        if (targetPeriod === 'all') {
          await replaceCachedExpenses(res.expenses);
        } else {
          await mergeCachedExpenses(res.expenses);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await setOfflineUnlockHint(null);
          setAuthState('locked');
          return;
        }

        if (err instanceof ApiError && err.isNetworkError) {
          setIsOnline(false);
          // Fallback to IndexedDB cached synced expenses filtered by Africa/Kigali bounds
          const cached = await getCachedExpenses();
          const bounds = getKigaliPeriodBounds(targetPeriod, fromDate, toDate);
          const filtered = cached.filter((item) =>
            isWithinBounds(item.createdAt, bounds.start, bounds.endExclusive)
          );
          setExpenses(filtered);
          setSummary(computeLocalSummary(filtered));
          setBoundsInfo({ fromDate: bounds.fromDate, toDate: bounds.toDate });
        } else {
          setLoadError(
            err instanceof Error ? err.message : 'Unable to load expenses.'
          );
        }
      } finally {
        setIsLoadingExpenses(false);
      }
    },
    []
  );

  const syncPendingExpenses = useCallback(async () => {
    if (syncInFlightRef.current || !navigator.onLine || authState !== 'authenticated') {
      return;
    }

    syncInFlightRef.current = true;
    setIsSyncing(true);

    try {
      const queued = await getPendingExpenses();
      if (queued.length === 0) {
        return;
      }

      // Sync oldest first to preserve chronological insertion order
      const chronological = [...queued].reverse();
      let syncedAny = false;

      for (const record of chronological) {
        try {
          const result = await createExpense({
            id: record.id,
            amount: record.amount,
            reason: record.reason,
          });
          await removePendingExpense(record.id);
          await mergeCachedExpenses([result.expense]);
          syncedAny = true;
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            await setOfflineUnlockHint(null);
            setAuthState('locked');
            break;
          }
          if (err instanceof ApiError && err.isNetworkError) {
            setIsOnline(false);
            break;
          }
          await updatePendingExpense({
            ...record,
            syncStatus: 'failed',
            attempts: record.attempts + 1,
            lastError:
              err instanceof Error ? err.message : 'Server rejected this expense.',
          });
        }
      }

      await loadPendingFromDb();
      if (syncedAny) {
        await Promise.all([
          loadExpensesForPeriod(period, customFrom, customTo),
          loadLimitsFromServer(),
          loadWalletFromServer(),
        ]);
      }
    } finally {
      syncInFlightRef.current = false;
      setIsSyncing(false);
    }
  }, [
    authState,
    customFrom,
    customTo,
    loadExpensesForPeriod,
    loadLimitsFromServer,
    loadPendingFromDb,
    loadWalletFromServer,
    period,
  ]);

  // Initial session check
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      await loadPendingFromDb();
      try {
        const session = await checkSession();
        if (!active) return;

        if (session.authenticated) {
          await setOfflineUnlockHint(
            session.expiresAt ??
              new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
          );
          setAuthState('authenticated');
          setAutoFocusCounter((c) => c + 1);
        } else {
          await setOfflineUnlockHint(null);
          setAuthState('locked');
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.isNetworkError) {
          setIsOnline(false);
          const hasHint = await hasValidOfflineUnlockHint();
          if (hasHint) {
            setAuthState('authenticated');
            setAutoFocusCounter((c) => c + 1);
          } else {
            setAuthState('locked');
          }
        } else {
          setAuthState('locked');
        }
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, [loadPendingFromDb]);

  // Load expenses whenever authenticated or filter changes
  useEffect(() => {
    if (authState !== 'authenticated') return;
    void loadExpensesForPeriod(period, customFrom, customTo);
  }, [authState, period, customFrom, customTo, loadExpensesForPeriod]);

  // Load spending limits and wallet on authentication
  useEffect(() => {
    if (authState !== 'authenticated') return;
    void Promise.all([loadLimitsFromServer(), loadWalletFromServer()]);
  }, [authState, loadLimitsFromServer, loadWalletFromServer]);

  // Trigger sync when authenticated and online
  useEffect(() => {
    if (authState !== 'authenticated' || !isOnline) return;
    void syncPendingExpenses();
  }, [authState, isOnline, syncPendingExpenses]);

  // Listen to online/offline & visibility changes
  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
      void syncPendingExpenses();
    }
    function handleOffline() {
      setIsOnline(false);
    }
    function handleVisibilityChange() {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        setIsOnline(true);
        void syncPendingExpenses();
      }
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [syncPendingExpenses]);

  async function handleUnlock(passcode: string) {
    const res = await login(passcode);
    if (res.authenticated) {
      await setOfflineUnlockHint(
        res.expiresAt ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
      );
      setIsOnline(true);
      setAuthState('authenticated');
      setAutoFocusCounter((c) => c + 1);
    }
  }

  async function handleLockApp() {
    try {
      await logout();
    } catch {
      // Ignore network errors when locking
    }
    await clearAllOfflineData();
    setExpenses([]);
    setLimits([]);
    setWallet(EMPTY_WALLET);
    setSummary({ totalAmount: 0, count: 0, averageAmount: 0 });
    setAuthState('locked');
  }

  async function handleSaveExpense(
    amount: number,
    reason: string
  ): Promise<{ mode: 'synced' | 'offline'; amount: number }> {
    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    if (!navigator.onLine) {
      const pending: PendingExpenseRecord = {
        id,
        amount,
        reason,
        createdAtLocal: nowIso,
        syncStatus: 'pending',
        attempts: 0,
      };
      await addPendingExpense(pending);
      await loadPendingFromDb();
      return { mode: 'offline', amount };
    }

    try {
      const result = await createExpense({ id, amount, reason });
      await mergeCachedExpenses([result.expense]);
      await Promise.all([
        loadExpensesForPeriod(period, customFrom, customTo),
        loadLimitsFromServer(),
        loadWalletFromServer(),
      ]);
      return { mode: 'synced', amount: result.expense.amount };
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        // Persist locally so entry is never lost when session expires
        await addPendingExpense({
          id,
          amount,
          reason,
          createdAtLocal: nowIso,
          syncStatus: 'pending',
          attempts: 0,
        });
        await loadPendingFromDb();
        await setOfflineUnlockHint(null);
        setAuthState('locked');
        throw new Error('Session expired. Expense saved locally; unlock to sync.');
      }

      if (err instanceof ApiError && err.isNetworkError) {
        setIsOnline(false);
        await addPendingExpense({
          id,
          amount,
          reason,
          createdAtLocal: nowIso,
          syncStatus: 'pending',
          attempts: 0,
        });
        await loadPendingFromDb();
        return { mode: 'offline', amount };
      }

      throw err;
    }
  }

  async function handleDeleteSynced(id: string) {
    await deleteExpense(id);
    await removeCachedExpense(id);
    setExpenses((prev) => {
      const next = prev.filter((item) => item.id !== id);
      setSummary(computeLocalSummary(next));
      return next;
    });
    void Promise.all([loadLimitsFromServer(), loadWalletFromServer()]);
  }

  async function handleDeletePending(id: string) {
    await removePendingExpense(id);
    await loadPendingFromDb();
  }

  async function handleSaveLimit(payload: {
    id?: string;
    period: LimitPeriod;
    amountLimit: number;
    warningPercent: number;
    fromDate?: string | null;
    toDate?: string | null;
  }) {
    await saveLimit(payload);
    await Promise.all([loadLimitsFromServer(), loadWalletFromServer()]);
  }

  async function handleDeleteLimit(id: string) {
    await deleteLimit(id);
    await Promise.all([loadLimitsFromServer(), loadWalletFromServer()]);
  }

  async function handleWalletTransaction(payload: {
    type: 'deposit' | 'withdraw' | 'saving_withdraw' | 'to_saving' | 'to_wallet';
    amount: number;
    note?: string;
  }) {
    const updated = await createWalletTransaction(payload);
    setWallet(updated);
    await saveCachedWallet(updated);
  }

  async function handleDeleteWalletTransaction(id: string) {
    await deleteWalletTransaction(id);
    await loadWalletFromServer();
  }

  // Filter pending expenses for the currently selected Africa/Kigali period
  const filteredPending = useMemo(() => {
    const bounds = getKigaliPeriodBounds(period, customFrom, customTo);
    return pendingExpenses.filter((item) =>
      isWithinBounds(item.createdAtLocal, bounds.start, bounds.endExclusive)
    );
  }, [pendingExpenses, period, customFrom, customTo]);

  const pendingTotalsForPeriod = useMemo(() => {
    let totalCents = 0;
    for (const item of filteredPending) {
      totalCents += Math.round(item.amount * 100);
    }
    return {
      totalAmount: totalCents / 100,
      count: filteredPending.length,
    };
  }, [filteredPending]);

  // Sum today's pending offline expenses (Africa/Kigali)
  const pendingTodayAmount = useMemo(() => {
    const todayBounds = getKigaliPeriodBounds('today');
    let cents = 0;
    for (const p of pendingExpenses) {
      if (
        isWithinBounds(
          p.createdAtLocal,
          todayBounds.start,
          todayBounds.endExclusive
        )
      ) {
        cents += Math.round(p.amount * 100);
      }
    }
    return cents / 100;
  }, [pendingExpenses]);

  // Include local pending offline expenses in active limit evaluation
  const effectiveLimits = useMemo(() => {
    return limits.map((limit) => {
      const start = new Date(limit.periodStartIso);
      const end = new Date(limit.periodEndExclusiveIso);
      let pendingCents = 0;
      for (const p of pendingExpenses) {
        if (isWithinBounds(p.createdAtLocal, start, end)) {
          pendingCents += Math.round(p.amount * 100);
        }
      }
      if (pendingCents === 0 && pendingTodayAmount === 0) {
        return limit;
      }
      const combinedSpent = limit.spentAmount + pendingCents / 100;
      const evaluated = evaluateLimitStatus(
        combinedSpent,
        limit.amountLimit,
        limit.warningPercent
      );
      const updatedTodaySpent =
        Math.round((limit.breakdown.todaySpent + pendingTodayAmount) * 100) / 100;
      const updatedTodayRemaining = Math.max(
        0,
        Math.round(
          (limit.breakdown.dailyAllowance - updatedTodaySpent) * 100
        ) / 100
      );
      const updatedTodayOverspend = Math.max(
        0,
        Math.round(
          (updatedTodaySpent - limit.breakdown.dailyAllowance) * 100
        ) / 100
      );

      return {
        ...limit,
        spentAmount: evaluated.spentAmount,
        remainingAmount: evaluated.remainingAmount,
        percentUsed: evaluated.percentUsed,
        status: evaluated.status,
        breakdown: {
          ...limit.breakdown,
          todaySpent: updatedTodaySpent,
          todayRemaining: updatedTodayRemaining,
          todayOverspend: updatedTodayOverspend,
        },
      };
    });
  }, [limits, pendingExpenses, pendingTodayAmount]);

  const effectiveWallet = useMemo(() => {
    if (pendingTodayAmount <= 0) {
      return wallet;
    }
    const todaySpent =
      Math.round((wallet.summary.todaySpent + pendingTodayAmount) * 100) / 100;
    const availableBalance = Math.max(
      0,
      Math.round((wallet.summary.availableBalance - pendingTodayAmount) * 100) / 100
    );
    const dailyLimit = wallet.summary.todayDailyLimit;
    const todayRemaining =
      dailyLimit !== null
        ? Math.max(0, Math.round((dailyLimit - todaySpent) * 100) / 100)
        : 0;
    const todayOverspend =
      dailyLimit !== null
        ? Math.max(0, Math.round((todaySpent - dailyLimit) * 100) / 100)
        : 0;
    const todayPendingSaving = Math.min(availableBalance, todayRemaining);

    return {
      ...wallet,
      summary: {
        ...wallet.summary,
        todaySpent,
        todayRemaining,
        todayPendingSaving,
        todayOverspend,
        availableBalance,
      },
    };
  }, [pendingTodayAmount, wallet]);

  const activeAlerts = useMemo(
    () =>
      effectiveLimits.filter(
        (l) => l.status === 'warning' || l.status === 'exceeded'
      ),
    [effectiveLimits]
  );

  const globalSyncState: GlobalSyncState = useMemo(() => {
    if (isSyncing) return 'syncing';
    const failedCount = pendingExpenses.filter((p) => p.syncStatus === 'failed').length;
    if (failedCount > 0) return 'failed';
    if (!isOnline) return 'offline';
    if (pendingExpenses.length > 0) return 'pending';
    return 'synced';
  }, [isOnline, isSyncing, pendingExpenses]);

  const failedCount = useMemo(
    () => pendingExpenses.filter((p) => p.syncStatus === 'failed').length,
    [pendingExpenses]
  );

  if (authState === 'checking') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-green-600 text-white shadow-sm">
            <Wallet className="h-6 w-6" />
          </div>
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            Loading My Money...
          </p>
        </div>
      </div>
    );
  }

  if (authState === 'locked') {
    return (
      <LockScreen
        onUnlock={handleUnlock}
        isDark={isDark}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 pb-24 sm:pb-8 dark:bg-slate-950">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-green-600 text-white shadow-xs">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base leading-tight font-bold text-slate-900 dark:text-slate-100">
                My Money
              </h1>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Personal RWF Tracker
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <SyncStatusBadge
              state={globalSyncState}
              pendingCount={pendingExpenses.length}
              failedCount={failedCount}
              onSyncNow={() => void syncPendingExpenses()}
            />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => void handleLockApp()}
              aria-label="Lock app"
              title="Lock app"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Lock className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Desktop tab bar */}
        <div className="mx-auto hidden max-w-2xl px-4 pb-2.5 sm:block">
          <nav aria-label="Main navigation" className="flex items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('home');
                  setAutoFocusCounter((c) => c + 1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-semibold ${
                  activeTab === 'home'
                    ? 'bg-green-50 text-green-700 dark:bg-green-950/60 dark:text-green-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <Home className="h-4 w-4" />
                Home
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('wallet')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-semibold ${
                  activeTab === 'wallet'
                    ? 'bg-green-50 text-green-700 dark:bg-green-950/60 dark:text-green-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <Wallet className="h-4 w-4" />
                Wallet
                <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-800 dark:bg-green-900/50 dark:text-green-200">
                  {formatRwf(effectiveWallet.summary.availableBalance)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-sm font-semibold ${
                  activeTab === 'history'
                    ? 'bg-green-50 text-green-700 dark:bg-green-950/60 dark:text-green-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <History className="h-4 w-4" />
                History
                {filteredPending.length + expenses.length > 0 && (
                  <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {filteredPending.length + expenses.length}
                  </span>
                )}
              </button>
            </div>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-2xl space-y-5 px-4 pt-4">
        {loadError && (
          <div
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
          >
            {loadError}
          </div>
        )}

        {activeTab === 'home' ? (
          <>
            {activeAlerts.map((alert) => {
              const label = getLimitPeriodLabel(
                alert.period,
                alert.fromDate,
                alert.toDate
              );
              const overAmount = Math.max(
                0,
                Math.round((alert.spentAmount - alert.amountLimit) * 100) / 100
              );
              const isExceeded = alert.status === 'exceeded';
              return (
                <div
                  key={`alert-${alert.id}`}
                  role="alert"
                  className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm font-medium shadow-xs ${
                    isExceeded
                      ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-200'
                      : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/50 dark:text-amber-200'
                  }`}
                >
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
                  <div>
                    <p className="font-bold">
                      {isExceeded
                        ? `${label} Exceeded!`
                        : `Approaching ${label} (${alert.percentUsed}%)`}
                    </p>
                    <p className="mt-0.5 text-xs opacity-90">
                      {isExceeded
                        ? `You have spent ${formatRwf(alert.spentAmount)} (${formatRwf(overAmount)} over your ${formatRwf(alert.amountLimit)} limit).`
                        : `You have spent ${formatRwf(alert.spentAmount)} of ${formatRwf(alert.amountLimit)} — only ${formatRwf(alert.remainingAmount)} left.`}
                    </p>
                  </div>
                </div>
              );
            })}

            {/* Quick Wallet & Saving Balance strip on Home */}
            <button
              type="button"
              onClick={() => setActiveTab('wallet')}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left shadow-xs hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/70"
            >
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-green-50 text-green-600 dark:bg-green-950/60 dark:text-green-400">
                  <Wallet className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Wallet • Saving: {formatRwf(effectiveWallet.summary.savingBalance)}
                  </p>
                  {effectiveWallet.summary.todayDailyLimit !== null && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {effectiveWallet.summary.todayRemaining > 0
                        ? `${formatRwf(effectiveWallet.summary.todayRemaining)} left of today's budget`
                        : effectiveWallet.summary.todayOverspend > 0
                          ? `${formatRwf(effectiveWallet.summary.todayOverspend)} over today's budget`
                          : 'Daily budget reached'}
                    </p>
                  )}
                </div>
              </div>
              <span className="text-base font-bold text-green-700 dark:text-green-400">
                {formatRwf(effectiveWallet.summary.availableBalance)}
              </span>
            </button>

            {/* Prioritize Total Spending & Quick Expense Entry above everything else */}
            <QuickExpenseForm
              onSaveExpense={handleSaveExpense}
              activeLimits={effectiveLimits}
              walletDailyAllowance={effectiveWallet.summary.todayDailyLimit}
              walletTodaySpent={effectiveWallet.summary.todaySpent}
              walletAvailableBalance={effectiveWallet.summary.availableBalance}
              autoFocusTrigger={autoFocusCounter}
            />

            <PeriodFilters
              period={period}
              customFrom={customFrom}
              customTo={customTo}
              onPeriodChange={setPeriod}
              onCustomRangeChange={(from, to) => {
                setCustomFrom(from);
                setCustomTo(to);
              }}
            />

            <SpendingSummary
              summary={summary}
              period={period}
              fromDate={boundsInfo.fromDate}
              toDate={boundsInfo.toDate}
              pendingTotalAmount={pendingTotalsForPeriod.totalAmount}
              pendingCount={pendingTotalsForPeriod.count}
              isLoading={isLoadingExpenses}
            />

            <SpendingLimitsCard
              limits={effectiveLimits}
              isOnline={isOnline}
              onSaveLimit={handleSaveLimit}
              onDeleteLimit={handleDeleteLimit}
            />

            <section aria-label="Recent expenses" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Recent Expenses
                </h2>
                {filteredPending.length + expenses.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('history')}
                    className="text-xs font-semibold text-green-700 hover:underline dark:text-green-400"
                  >
                    See all
                  </button>
                )}
              </div>

              <ExpenseList
                expenses={expenses}
                pendingExpenses={filteredPending}
                isLoading={isLoadingExpenses}
                onDeleteSynced={handleDeleteSynced}
                onDeletePending={handleDeletePending}
                onRetrySync={() => void syncPendingExpenses()}
                limit={5}
                onViewAllClick={() => setActiveTab('history')}
              />
            </section>
          </>
        ) : activeTab === 'wallet' ? (
          <>
            <WalletSection
              summary={effectiveWallet.summary}
              transactions={effectiveWallet.transactions}
              isOnline={isOnline}
              onCreateTransaction={handleWalletTransaction}
              onDeleteTransaction={handleDeleteWalletTransaction}
            />

            <SpendingLimitsCard
              limits={effectiveLimits}
              isOnline={isOnline}
              onSaveLimit={handleSaveLimit}
              onDeleteLimit={handleDeleteLimit}
            />
          </>
        ) : (
          <>
            <PeriodFilters
              period={period}
              customFrom={customFrom}
              customTo={customTo}
              onPeriodChange={setPeriod}
              onCustomRangeChange={(from, to) => {
                setCustomFrom(from);
                setCustomTo(to);
              }}
            />

            <SpendingSummary
              summary={summary}
              period={period}
              fromDate={boundsInfo.fromDate}
              toDate={boundsInfo.toDate}
              pendingTotalAmount={pendingTotalsForPeriod.totalAmount}
              pendingCount={pendingTotalsForPeriod.count}
              isLoading={isLoadingExpenses}
            />

            <section aria-label="Expense history" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Expense History
                </h2>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Newest first
                </span>
              </div>

              <ExpenseList
                expenses={expenses}
                pendingExpenses={filteredPending}
                isLoading={isLoadingExpenses}
                onDeleteSynced={handleDeleteSynced}
                onDeletePending={handleDeletePending}
                onRetrySync={() => void syncPendingExpenses()}
              />
            </section>
          </>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        <div className="mx-auto grid max-w-md grid-cols-3">
          <button
            type="button"
            onClick={() => {
              setActiveTab('home');
              setAutoFocusCounter((c) => c + 1);
            }}
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-xs font-semibold ${
              activeTab === 'home'
                ? 'text-green-600 dark:text-green-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Home className="h-5 w-5" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('wallet')}
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-xs font-semibold ${
              activeTab === 'wallet'
                ? 'text-green-600 dark:text-green-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Wallet className="h-5 w-5" />
            <span>Wallet</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-xs font-semibold ${
              activeTab === 'history'
                ? 'text-green-600 dark:text-green-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <History className="h-5 w-5" />
            <span>History</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
