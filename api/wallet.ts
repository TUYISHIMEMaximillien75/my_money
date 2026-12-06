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

type ManualWalletTxType =
  | 'deposit'
  | 'withdraw'
  | 'saving_withdraw'
  | 'to_saving'
  | 'to_wallet';

const ALLOWED_MANUAL_TYPES = new Set<ManualWalletTxType>([
  'deposit',
  'withdraw',
  'saving_withdraw',
  'to_saving',
  'to_wallet',
]);

const DEFAULT_NOTES: Record<ManualWalletTxType, string> = {
  deposit: 'Deposit to wallet',
  withdraw: 'Withdraw from wallet',
  saving_withdraw: 'Withdraw from saving',
  to_saving: 'Transfer from wallet to saving',
  to_wallet: 'Transfer from saving to wallet',
};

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

  if (
    typeof body.type !== 'string' ||
    !ALLOWED_MANUAL_TYPES.has(body.type as ManualWalletTxType)
  ) {
    return sendJson(res, 400, {
      error:
        'Transaction type must be deposit, withdraw, saving_withdraw, to_saving, or to_wallet.',
    });
  }
  const txType = body.type as ManualWalletTxType;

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

  let note = typeof body.note === 'string' ? body.note.trim() : '';
  if (!note) {
    note = DEFAULT_NOTES[txType];
  }
  if (note.length > 500) {
    return sendJson(res, 400, { error: 'Note must be 500 characters or fewer.' });
  }

  if (txType !== 'deposit') {
    const current = await reconcileAndBuildWallet();
    if (txType === 'withdraw' || txType === 'to_saving') {
      if (normalizedAmount > current.summary.availableBalance) {
        return sendJson(res, 400, {
          error: `Insufficient wallet balance (${formatRwf(current.summary.availableBalance)} available).`,
        });
      }
    } else if (txType === 'saving_withdraw' || txType === 'to_wallet') {
      if (normalizedAmount > current.summary.savingBalance) {
        return sendJson(res, 400, {
          error: `Insufficient saving balance (${formatRwf(current.summary.savingBalance)} available).`,
        });
      }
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
