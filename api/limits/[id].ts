import { eq } from 'drizzle-orm';
import { getDb } from '../../src/db/index.js';
import { spendingLimits } from '../../src/db/schema.js';
import { requireAuth } from '../_lib/auth.js';
import { UUID_RE } from '../_lib/expenses.js';
import { sendJson, type ApiRequest, type ApiResponse } from '../_lib/http.js';

function extractLimitId(req: ApiRequest): string | null {
  const queryId = req.query?.id;
  if (typeof queryId === 'string' && queryId) {
    return queryId;
  }
  if (Array.isArray(queryId) && queryId[0]) {
    return queryId[0];
  }

  const urlPath = (req.url ?? '').split('?')[0];
  const match = urlPath.match(/\/api\/limits\/([^/]+)\/?$/);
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
    const id = extractLimitId(req);
    if (!id || !UUID_RE.test(id.trim())) {
      return sendJson(res, 400, { error: 'Invalid limit ID.' });
    }

    const normalizedId = id.trim().toLowerCase();
    const db = getDb();
    const deleted = await db
      .delete(spendingLimits)
      .where(eq(spendingLimits.id, normalizedId))
      .returning({ id: spendingLimits.id });

    if (deleted.length === 0) {
      return sendJson(res, 404, { error: 'Spending limit not found.' });
    }

    return sendJson(res, 200, { deleted: true, id: deleted[0].id });
  } catch (err) {
    console.error('DELETE /api/limits/:id error:', err);
    return sendJson(res, 500, {
      error: 'Internal server error while deleting spending limit.',
    });
  }
}
