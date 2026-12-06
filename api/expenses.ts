import crypto from 'node:crypto';
import { and, desc, eq, gte, lt, type SQL } from 'drizzle-orm';
import { getDb } from '../src/db/index.js';
import { expenses } from '../src/db/schema.js';
import {
  getKigaliPeriodBounds,
  isValidDateStr,
  type FilterPeriod,
} from '../src/shared/timezone.js';
import { requireAuth } from './_lib/auth.js';
import { computeSummary, serializeExpense, UUID_RE } from './_lib/expenses.js';
import {
  getQueryParams,
  readJsonBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';

const VALID_PERIODS = new Set<FilterPeriod>([
  'today',
  'week',
  'month',
  'all',
  'custom',
]);

async function handleGet(req: ApiRequest, res: ApiResponse) {
  const session = requireAuth(req, res);
  if (!session) return;

  const params = getQueryParams(req);
  const rawPeriod = (params.get('period') ?? 'today') as FilterPeriod;
  if (!VALID_PERIODS.has(rawPeriod)) {
    return sendJson(res, 400, { error: 'Invalid filter period.' });
  }

  const fromParam = params.get('from');
  const toParam = params.get('to');

  if (rawPeriod === 'custom') {
    if (fromParam && !isValidDateStr(fromParam)) {
      return sendJson(res, 400, { error: 'Invalid "from" date. Expected YYYY-MM-DD.' });
    }
    if (toParam && !isValidDateStr(toParam)) {
      return sendJson(res, 400, { error: 'Invalid "to" date. Expected YYYY-MM-DD.' });
    }
  }

  const bounds = getKigaliPeriodBounds(rawPeriod, fromParam, toParam);
  const conditions: SQL[] = [];
  if (bounds.start) {
    conditions.push(gte(expenses.createdAt, bounds.start));
  }
  if (bounds.endExclusive) {
    conditions.push(lt(expenses.createdAt, bounds.endExclusive));
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(expenses)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(expenses.createdAt));

  const serialized = rows.map(serializeExpense);
  const summary = computeSummary(serialized);

  return sendJson(res, 200, {
    expenses: serialized,
    summary,
    period: rawPeriod,
    fromDate: bounds.fromDate,
    toDate: bounds.toDate,
  });
}

async function handlePost(req: ApiRequest, res: ApiResponse) {
  const session = requireAuth(req, res, { requireCsrf: true });
  if (!session) return;

  const body = await readJsonBody<{
    id?: unknown;
    amount?: unknown;
    reason?: unknown;
  }>(req);

  if (!body) {
    return sendJson(res, 400, { error: 'Invalid JSON request body.' });
  }

  let expenseId: string;
  if (body.id === undefined || body.id === null || body.id === '') {
    expenseId = crypto.randomUUID();
  } else if (typeof body.id === 'string' && UUID_RE.test(body.id.trim())) {
    expenseId = body.id.trim().toLowerCase();
  } else {
    return sendJson(res, 400, { error: 'Invalid expense id. Must be a valid UUID.' });
  }

  // Validate amount
  let numericAmount: number;
  if (typeof body.amount === 'number') {
    numericAmount = body.amount;
  } else if (typeof body.amount === 'string') {
    const cleaned = body.amount.replace(/,/g, '').trim();
    if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
      return sendJson(res, 400, { error: 'Amount must be a valid number.' });
    }
    numericAmount = Number(cleaned);
  } else {
    return sendJson(res, 400, { error: 'Amount is required.' });
  }

  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return sendJson(res, 400, { error: 'Amount must be greater than zero.' });
  }

  const cents = Math.round(numericAmount * 100);
  if (cents <= 0 || numericAmount > 999999999999) {
    return sendJson(res, 400, { error: 'Amount is out of valid range.' });
  }

  const normalizedAmountStr = (cents / 100).toFixed(2);

  // Validate reason
  if (typeof body.reason !== 'string') {
    return sendJson(res, 400, { error: 'Reason is required.' });
  }

  const trimmedReason = body.reason.trim();
  if (trimmedReason.length === 0) {
    return sendJson(res, 400, { error: 'Reason cannot be empty.' });
  }
  if (trimmedReason.length > 500) {
    return sendJson(res, 400, { error: 'Reason must be 500 characters or fewer.' });
  }

  const db = getDb();
  const inserted = await db
    .insert(expenses)
    .values({
      id: expenseId,
      amount: normalizedAmountStr,
      reason: trimmedReason,
    })
    .onConflictDoNothing({ target: expenses.id })
    .returning();

  if (inserted.length > 0) {
    return sendJson(res, 201, {
      expense: serializeExpense(inserted[0]),
      deduplicated: false,
    });
  }

  // Idempotent replay: return existing record
  const existing = await db
    .select()
    .from(expenses)
    .where(eq(expenses.id, expenseId))
    .limit(1);

  if (existing.length === 0) {
    return sendJson(res, 500, { error: 'Failed to persist expense.' });
  }

  return sendJson(res, 200, {
    expense: serializeExpense(existing[0]),
    deduplicated: true,
  });
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  try {
    if (req.method === 'GET') {
      return await handleGet(req, res);
    }
    if (req.method === 'POST') {
      return await handlePost(req, res);
    }
    res.setHeader('Allow', 'GET, POST');
    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    console.error(`${req.method} /api/expenses error:`, err);
    return sendJson(res, 500, {
      error: 'Internal server error while processing expenses.',
    });
  }
}
