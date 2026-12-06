import { deriveCsrfToken, getAuthenticatedSession } from '../_lib/auth.js';
import { sendJson, type ApiRequest, type ApiResponse } from '../_lib/http.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const session = getAuthenticatedSession(req);
    if (!session) {
      return sendJson(res, 200, { authenticated: false });
    }

    return sendJson(res, 200, {
      authenticated: true,
      csrfToken: deriveCsrfToken(session.sid),
      expiresAt: new Date(session.exp * 1000).toISOString(),
    });
  } catch (err) {
    console.error('GET /api/auth/session error:', err);
    return sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Session check failed.',
    });
  }
}
