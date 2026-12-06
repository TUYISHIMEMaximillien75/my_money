import { getDb } from '../src/db/index.js';
import { walletTransactions } from '../src/db/schema.js';
import { formatRwf } from '../src/shared/format.js';
import { requireAuth } from './_lib/auth.js';
import {
  readJsonBody,
  sendJson,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';
import { reconcileAndBuildWallet } from './_lib/wallet.js';

async function handleGet(req: ApiRequest, res: ApiResponse) {
  const session = requireAuth(req, res);
  if (!session) return;

  const wallet = await reconcileAndBuildWallet();
  return sendJson(res, 200, wallet);
}

async function handlePost(req: ApiRequest, res: ApiResponse) {
  const session = requireAuth(req, res, { requireCsrf: true });
  if (!session) return;

  const body = await readJsonBody<{
    type?: unknown;
    amount?: unknown;
    note?: unknown;
  }>(req);

  if (!body) {
    return sendJson(res, 400, { error: 'Invalid JSON request body.' });
  }

  if (body.type !== 'deposit' && body.type !== 'withdraw') {
    return sendJson(res, 400, {
      error: 'Transaction type must be "deposit" or "withdraw".',
    });
  }
  const txType = body.type;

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
  const normalizedAmount = cents / 100;
  const normalizedAmountStr = normalizedAmount.toFixed(2);

  let note =
    typeof body.note === 'string' ? body.note.trim() : '';
  if (!note) {
    note =
      txType === 'deposit'
        ? 'Deposit to wallet'
        : 'Withdraw to saving bank';
  }
  if (note.length > 500) {
    return sendJson(res, 400, { error: 'Note must be 500 characters or fewer.' });
  }

  if (txType === 'withdraw') {
    const current = await reconcileAndBuildWallet();
    if (normalizedAmount > current.summary.availableBalance) {
      return sendJson(res, 400, {
        error: `Insufficient wallet balance (${formatRwf(current.summary.availableBalance)} available).`,
      });
    }
  }

  const db = getDb();
  await db.insert(walletTransactions).values({
    type: txType,
    amount: normalizedAmountStr,
    note,
    refDate: null,
  });

  const updatedWallet = await reconcileAndBuildWallet();
  return sendJson(res, 201, updatedWallet);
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
    console.error(`${req.method} /api/wallet error:`, err);
    return sendJson(res, 500, {
      error: 'Internal server error while processing wallet.',
    });
  }
}
