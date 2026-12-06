import { eq } from 'drizzle-orm';
import { getDb } from '../../src/db/index.js';
import { expenses } from '../../src/db/schema.js';
import { requireAuth } from '../_lib/auth.js';
import { UUID_RE } from '../_lib/expenses.js';
import { sendJson, type ApiRequest, type ApiResponse } from '../_lib/http.js';

function extractExpenseId(req: ApiRequest): string | null {
  const queryId = req.query?.id;
  if (typeof queryId === 'string' && queryId) {
    return queryId;
  }
  if (Array.isArray(queryId) && queryId[0]) {
    return queryId[0];
  }

  const urlPath = (req.url ?? '').split('?')[0];
  const match = urlPath.match(/\/api\/expenses\/([^/]+)\/?$/);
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
    const id = extractExpenseId(req);
    if (!id || !UUID_RE.test(id.trim())) {
      return sendJson(res, 400, { error: 'Invalid expense ID.' });
    }

    const normalizedId = id.trim().toLowerCase();
    const db = getDb();
    const deleted = await db
      .delete(expenses)
      .where(eq(expenses.id, normalizedId))
      .returning({ id: expenses.id });

    if (deleted.length === 0) {
      return sendJson(res, 404, { error: 'Expense not found.' });
    }

    return sendJson(res, 200, { deleted: true, id: deleted[0].id });
  } catch (err) {
    console.error('DELETE /api/expenses/:id error:', err);
    return sendJson(res, 500, {
      error: 'Internal server error while deleting expense.',
    });
  }
}
