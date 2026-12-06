import type { FilterPeriod } from '../shared/timezone.js';
import type {
  ExpenseDTO,
  ExpensesResponseDTO,
  LimitPeriod,
  LimitsResponseDTO,
  SpendingLimitDTO,
  WalletResponseDTO,
} from '../shared/types.js';

export class ApiError extends Error {
  readonly status: number;
  readonly isNetworkError: boolean;

  constructor(message: string, status = 0, isNetworkError = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

// Held exclusively in memory — never persisted to localStorage
let csrfToken: string | null = null;

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

export function getCsrfToken(): string | null {
  return csrfToken;
}

async function requestJson<T>(
  input: string,
  init: RequestInit = {},
  includeCsrf = false
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (includeCsrf && csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }

  let response: Response;
  try {
    response = await fetch(input, {
      ...init,
      headers,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError('Network unavailable', 0, true);
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error) ||
      `Request failed (${response.status})`;
    throw new ApiError(message, response.status, false);
  }

  return data as T;
}

export interface SessionStatusResponse {
  authenticated: boolean;
  csrfToken?: string;
  expiresAt?: string;
}

export async function checkSession(): Promise<SessionStatusResponse> {
  const data = await requestJson<SessionStatusResponse>('/api/auth/session');
  if (data.authenticated && data.csrfToken) {
    setCsrfToken(data.csrfToken);
  } else {
    setCsrfToken(null);
  }
  return data;
}

export async function login(passcode: string): Promise<SessionStatusResponse> {
  const data = await requestJson<SessionStatusResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ passcode }),
  });
  if (data.authenticated && data.csrfToken) {
    setCsrfToken(data.csrfToken);
  }
  return data;
}

export async function logout(): Promise<void> {
  try {
    await requestJson<{ authenticated: boolean }>(
      '/api/auth/logout',
      { method: 'POST' },
      true
    );
  } finally {
    setCsrfToken(null);
  }
}

export async function fetchExpenses(
  period: FilterPeriod,
  fromDate?: string,
  toDate?: string
): Promise<ExpensesResponseDTO> {
  const params = new URLSearchParams({ period });
  if (period === 'custom') {
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
  }
  return requestJson<ExpensesResponseDTO>(`/api/expenses?${params.toString()}`);
}

export async function createExpense(payload: {
  id: string;
  amount: number;
  reason: string;
}): Promise<{ expense: ExpenseDTO; deduplicated: boolean }> {
  return requestJson<{ expense: ExpenseDTO; deduplicated: boolean }>(
    '/api/expenses',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    true
  );
}

export async function deleteExpense(id: string): Promise<{ deleted: boolean; id: string }> {
  return requestJson<{ deleted: boolean; id: string }>(
    `/api/expenses/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    },
    true
  );
}

export async function fetchLimits(): Promise<LimitsResponseDTO> {
  return requestJson<LimitsResponseDTO>('/api/limits');
}

export async function saveLimit(payload: {
  id?: string;
  period: LimitPeriod;
  amountLimit: number;
  warningPercent: number;
  fromDate?: string | null;
  toDate?: string | null;
}): Promise<{ limit: SpendingLimitDTO }> {
  return requestJson<{ limit: SpendingLimitDTO }>(
    '/api/limits',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    true
  );
}

export async function deleteLimit(id: string): Promise<{ deleted: boolean; id: string }> {
  return requestJson<{ deleted: boolean; id: string }>(
    `/api/limits/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    },
    true
  );
}

export async function fetchWallet(): Promise<WalletResponseDTO> {
  return requestJson<WalletResponseDTO>('/api/wallet');
}

export async function createWalletTransaction(payload: {
  type: 'deposit' | 'withdraw' | 'saving_withdraw' | 'to_saving' | 'to_wallet';
  amount: number;
  note?: string;
}): Promise<WalletResponseDTO> {
  return requestJson<WalletResponseDTO>(
    '/api/wallet',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    true
  );
}

export async function deleteWalletTransaction(
  id: string
): Promise<{ deleted: boolean; id: string }> {
  return requestJson<{ deleted: boolean; id: string }>(
    `/api/wallet/${encodeURIComponent(id)}`,
    {
      method: 'DELETE',
    },
    true
  );
}
