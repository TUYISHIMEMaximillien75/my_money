import { and, asc, eq, gte, lt } from 'drizzle-orm';
import { getDb } from '../src/db/index.js';
import { expenses, spendingLimits, type SpendingLimitRow } from '../src/db/schema.js';
import { computeLimitBreakdown, evaluateLimitStatus } from '../src/shared/limits.js';
import {
  getKigaliDateKey,
  getKigaliPeriodBounds,
  isValidDateStr,
} from '../src/shared/timezone.js';
import type { LimitPeriod, SpendingLimitDTO } from '../src/shared/types.js';
import { requireAuth } from './_lib/auth.js';
import { UUID_RE } from './_lib/expenses.js';
import {
  readJsonBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';

const VALID_LIMIT_PERIODS = new Set<LimitPeriod>([
  'today',
  'week',
  'month',
  'custom',
]);

async function buildLimitDto(row: SpendingLimitRow): Promise<SpendingLimitDTO> {
  const period = row.period as LimitPeriod;
  const bounds = getKigaliPeriodBounds(period, row.fromDate, row.toDate);
  const db = getDb();

  const conditions = [];
  if (bounds.start) {
    conditions.push(gte(expenses.createdAt, bounds.start));
  }
  if (bounds.endExclusive) {
    conditions.push(lt(expenses.createdAt, bounds.endExclusive));
  }

  const periodExpenses = await db
    .select({
      amount: expenses.amount,
      createdAt: expenses.createdAt,
    })
    .from(expenses)
    .where(conditions.length > 0 ? and(...conditions) : undefined);

  let spentCents = 0;
  const spentByDate = new Map<string, number>();
  for (const exp of periodExpenses) {
    const val = Number(exp.amount);
    spentCents += Math.round(val * 100);
    const key = getKigaliDateKey(exp.createdAt);
    spentByDate.set(key, (spentByDate.get(key) ?? 0) + val);
  }

  const spentAmount = spentCents / 100;
  const amountLimit = Math.round(Number(row.amountLimit) * 100) / 100;
  const evaluated = evaluateLimitStatus(
    spentAmount,
    amountLimit,
    row.warningPercent
  );
  const breakdown = computeLimitBreakdown(
    period,
    amountLimit,
    bounds.fromDate,
    bounds.toDate,
    spentByDate
  );

  return {
    id: row.id,
    period,
    amountLimit,
    warningPercent: row.warningPercent,
    fromDate: bounds.fromDate,
    toDate: bounds.toDate,
    spentAmount: evaluated.spentAmount,
    remainingAmount: evaluated.remainingAmount,
    percentUsed: evaluated.percentUsed,
    status: evaluated.status,
    periodStartIso: bounds.start!.toISOString(),
    periodEndExclusiveIso: bounds.endExclusive!.toISOString(),
    createdAt: row.createdAt.toISOString(),
    breakdown,
  };
}

async function handleGet(req: ApiRequest, res: ApiResponse) {
  const session = requireAuth(req, res);
  if (!session) return;

  const db = getDb();
  const rows = await db
    .select()
    .from(spendingLimits)
    .orderBy(asc(spendingLimits.createdAt));

  const limits = await Promise.all(rows.map(buildLimitDto));
  return sendJson(res, 200, { limits });
}

async function handlePost(req: ApiRequest, res: ApiResponse) {
  const session = requireAuth(req, res, { requireCsrf: true });
  if (!session) return;

  const body = await readJsonBody<{
    id?: unknown;
    period?: unknown;
    amountLimit?: unknown;
    warningPercent?: unknown;
    fromDate?: unknown;
    toDate?: unknown;
  }>(req);

  if (!body) {
    return sendJson(res, 400, { error: 'Invalid JSON request body.' });
  }

  if (typeof body.period !== 'string' || !VALID_LIMIT_PERIODS.has(body.period as LimitPeriod)) {
    return sendJson(res, 400, {
      error: 'Period must be one of today, week, month, or custom.',
    });
  }
  const period = body.period as LimitPeriod;

  // Validate amountLimit
  let numericLimit: number;
  if (typeof body.amountLimit === 'number') {
    numericLimit = body.amountLimit;
  } else if (typeof body.amountLimit === 'string') {
    const cleaned = body.amountLimit.replace(/,/g, '').trim();
    if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
      return sendJson(res, 400, { error: 'Limit amount must be a valid number.' });
    }
    numericLimit = Number(cleaned);
  } else {
    return sendJson(res, 400, { error: 'Limit amount is required.' });
  }

  if (!Number.isFinite(numericLimit) || numericLimit <= 0) {
    return sendJson(res, 400, { error: 'Limit amount must be greater than zero.' });
  }

  const limitCents = Math.round(numericLimit * 100);
  if (limitCents <= 0 || numericLimit > 999999999999) {
    return sendJson(res, 400, { error: 'Limit amount is out of valid range.' });
  }
  const normalizedLimitStr = (limitCents / 100).toFixed(2);

  // Validate warningPercent (default 80)
  let warningPercent = 80;
  if (body.warningPercent !== undefined && body.warningPercent !== null) {
    const parsedWarn = Number(body.warningPercent);
    if (!Number.isInteger(parsedWarn) || parsedWarn < 1 || parsedWarn > 99) {
      return sendJson(res, 400, {
        error: 'Warning percentage must be an integer between 1 and 99.',
      });
    }
    warningPercent = parsedWarn;
  }

  // Validate custom dates
  let fromDate: string | null = null;
  let toDate: string | null = null;
  if (period === 'custom') {
    if (
      typeof body.fromDate !== 'string' ||
      typeof body.toDate !== 'string' ||
      !isValidDateStr(body.fromDate) ||
      !isValidDateStr(body.toDate)
    ) {
      return sendJson(res, 400, {
        error: 'Custom limit requires valid "fromDate" and "toDate" (YYYY-MM-DD).',
      });
    }
    fromDate = body.fromDate <= body.toDate ? body.fromDate : body.toDate;
    toDate = body.fromDate <= body.toDate ? body.toDate : body.fromDate;
  }

  const db = getDb();
  let savedRow: SpendingLimitRow;

  if (typeof body.id === 'string' && body.id.trim()) {
    if (!UUID_RE.test(body.id.trim())) {
      return sendJson(res, 400, { error: 'Invalid limit ID.' });
    }
    const [updated] = await db
      .update(spendingLimits)
      .set({
        period,
        amountLimit: normalizedLimitStr,
        warningPercent,
        fromDate,
        toDate,
        updatedAt: new Date(),
      })
      .where(eq(spendingLimits.id, body.id.trim().toLowerCase()))
      .returning();

    if (!updated) {
      return sendJson(res, 404, { error: 'Spending limit not found.' });
    }
    savedRow = updated;
  } else if (period !== 'custom') {
    const existing = await db
      .select()
      .from(spendingLimits)
      .where(eq(spendingLimits.period, period))
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await db
        .update(spendingLimits)
        .set({
          amountLimit: normalizedLimitStr,
          warningPercent,
          fromDate: null,
          toDate: null,
          updatedAt: new Date(),
        })
        .where(eq(spendingLimits.id, existing[0].id))
        .returning();
      savedRow = updated;
    } else {
      const [inserted] = await db
        .insert(spendingLimits)
        .values({
          period,
          amountLimit: normalizedLimitStr,
          warningPercent,
          fromDate: null,
          toDate: null,
        })
        .returning();
      savedRow = inserted;
    }
  } else {
    const [inserted] = await db
      .insert(spendingLimits)
      .values({
        period,
        amountLimit: normalizedLimitStr,
        warningPercent,
        fromDate,
        toDate,
      })
      .returning();
    savedRow = inserted;
  }

  const limit = await buildLimitDto(savedRow);
  return sendJson(res, 200, { limit });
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
    console.error(`${req.method} /api/limits error:`, err);
    return sendJson(res, 500, {
      error: 'Internal server error while processing spending limits.',
    });
  }
}
