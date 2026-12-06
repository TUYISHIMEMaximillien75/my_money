import {
  checkLoginRateLimit,
  clearLoginAttempts,
  createSessionToken,
  deriveCsrfToken,
  getClientIp,
  recordFailedLoginAttempt,
  setSessionCookie,
  verifyPasscode,
} from '../_lib/auth.js';
import { readJsonBody, sendJson, type ApiRequest, type ApiResponse } from '../_lib/http.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  try {
    const ip = getClientIp(req);
    const rate = checkLoginRateLimit(ip);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      return sendJson(res, 429, {
        error: `Too many failed attempts. Try again in ${rate.retryAfterSeconds}s.`,
      });
    }

    const body = await readJsonBody<{ passcode?: unknown }>(req);
    if (!body || typeof body.passcode !== 'string' || body.passcode.length === 0) {
      return sendJson(res, 400, { error: 'Passcode is required.' });
    }

    const valid = verifyPasscode(body.passcode);
    if (!valid) {
      recordFailedLoginAttempt(ip);
      return sendJson(res, 401, { error: 'Incorrect PIN or password.' });
    }

    clearLoginAttempts(ip);
    const { token, payload } = createSessionToken();
    setSessionCookie(req, res, token);

    return sendJson(res, 200, {
      authenticated: true,
      csrfToken: deriveCsrfToken(payload.sid),
      expiresAt: new Date(payload.exp * 1000).toISOString(),
    });
  } catch (err) {
    console.error('POST /api/auth/login error:', err);
    return sendJson(res, 500, {
      error: err instanceof Error ? err.message : 'Authentication error.',
    });
  }
}
