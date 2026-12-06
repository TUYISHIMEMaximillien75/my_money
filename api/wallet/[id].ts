import { eq } from 'drizzle-orm';
import { getDb } from '../../src/db/index.js';
import { walletTransactions } from '../../src/db/schema.js';
import { requireAuth } from '../_lib/auth.js';
import { UUID_RE } from '../_lib/expenses.js';
import { sendJson, type ApiRequest, type ApiResponse } from '../_lib/http.js';

function extractTxId(req: ApiRequest): string | null {
  const queryId = req.query?.id;
  if (typeof queryId === 'string' && queryId) {
    return queryId;
  }
  if (Array.isArray(queryId) && queryId[0]) {
    return queryId[0];
  }

  const urlPath = (req.url ?? '').split('?')[0];
  const match = urlPath.match(/\/api\/wallet\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'DELETE') {
    res.setHeader('Allow', 'DELETE');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const session = requireAuth(req, res, { requireCsrf: true });
  if (!session) return;

  try {
    const id = extractTxId(req);
    if (!id || !UUID_RE.test(id.trim())) {
      return sendJson(res, 400, { error: 'Invalid wallet transaction ID.' });
    }

    const normalizedId = id.trim().toLowerCase();
    const db = getDb();

    const existing = await db
      .select()
      .from(walletTransactions)
      .where(eq(walletTransactions.id, normalizedId))
      .limit(1);

    if (existing.length === 0) {
      return sendJson(res, 404, { error: 'Wallet transaction not found.' });
    }

    if (
      existing[0].type === 'daily_budget' ||
      existing[0].type === 'daily_saving'
    ) {
      return sendJson(res, 400, {
        error: 'Automatic daily settlement entries cannot be manually deleted.',
      });
    }

    await db
      .delete(walletTransactions)
      .where(eq(walletTransactions.id, normalizedId));

    return sendJson(res, 200, { deleted: true, id: normalizedId });
  } catch (err) {
    console.error('DELETE /api/wallet/:id error:', err);
    return sendJson(res, 500, {
      error: 'Internal server error while deleting wallet transaction.',
    });
  }
}
