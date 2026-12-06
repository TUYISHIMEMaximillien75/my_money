import {
  clearSessionCookie,
  getAuthenticatedSession,
  verifyCsrfRequest,
} from '../_lib/auth.js';
import { sendJson, type ApiRequest, type ApiResponse } from '../_lib/http.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const session = getAuthenticatedSession(req);
  if (session && !verifyCsrfRequest(req, session)) {
    return sendJson(res, 403, { error: 'Invalid or missing CSRF token.' });
  }

  clearSessionCookie(req, res);
  return sendJson(res, 200, { authenticated: false });
}
