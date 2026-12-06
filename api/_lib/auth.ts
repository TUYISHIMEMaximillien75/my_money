import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isSecureRequest, parseCookies, sendJson, type ApiResponse } from './http.js';

export const SESSION_COOKIE_NAME = 'my_money_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

interface SessionPayload {
  sid: string;
  iat: number;
  exp: number;
}

// Best-effort in-memory rate limiting per serverless instance
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('SESSION_SECRET environment variable must be set (min 16 characters).');
  }
  return secret;
}

function getPasscodeHash(): string {
  const hash = process.env.APP_PASSCODE_HASH;
  if (!hash) {
    throw new Error('APP_PASSCODE_HASH environment variable is not configured.');
  }
  return hash;
}

export function verifyPasscode(candidate: string): boolean {
  const stored = getPasscodeHash();
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    throw new Error('APP_PASSCODE_HASH must be in format "scrypt:<salt>:<hex>".');
  }

  const [, salt, expectedHex] = parts;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derivedBuf = crypto.scryptSync(candidate, salt, expectedBuf.length);

  if (derivedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

function signToken(payloadB64: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');
}

export function createSessionToken(): { token: string; payload: SessionPayload } {
  const secret = getSessionSecret();
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sid: crypto.randomUUID(),
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signToken(payloadB64, secret);
  return {
    token: `${payloadB64}.${signature}`,
    payload,
  };
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!payloadB64 || !providedSig) return null;

  const secret = getSessionSecret();
  const expectedSig = signToken(payloadB64, secret);

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as SessionPayload;

    if (
      !decoded ||
      typeof decoded.sid !== 'string' ||
      typeof decoded.exp !== 'number'
    ) {
      return null;
    }

    const now = Math.floor(Date.now() / 1000);
    if (decoded.exp <= now) {
      return null;
    }

    return decoded;
  } catch {
    return null;
  }
}

export function deriveCsrfToken(sessionId: string): string {
  const secret = getSessionSecret();
  return crypto
    .createHmac('sha256', secret)
    .update(`csrf:${sessionId}`)
    .digest('hex');
}

export function setSessionCookie(
  req: IncomingMessage,
  res: ServerResponse,
  token: string
): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: IncomingMessage, res: ServerResponse): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function getAuthenticatedSession(req: IncomingMessage): SessionPayload | null {
  const cookies = parseCookies(req);
  return verifySessionToken(cookies[SESSION_COOKIE_NAME]);
}

export function verifyCsrfRequest(
  req: IncomingMessage,
  session: SessionPayload
): boolean {
  // Check Origin / Referer against Host when present
  const host = req.headers.host;
  const origin = req.headers.origin;
  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host !== host) {
        return false;
      }
    } catch {
      return false;
    }
  }

  const headerToken = req.headers['x-csrf-token'];
  if (typeof headerToken !== 'string' || !headerToken) {
    return false;
  }

  const expected = deriveCsrfToken(session.sid);
  const providedBuf = Buffer.from(headerToken, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export function requireAuth(
  req: IncomingMessage,
  res: ApiResponse,
  options: { requireCsrf?: boolean } = {}
): SessionPayload | null {
  const session = getAuthenticatedSession(req);
  if (!session) {
    sendJson(res, 401, { error: 'Unauthorized. Please unlock the app.' });
    return null;
  }

  if (options.requireCsrf && !verifyCsrfRequest(req, session)) {
    sendJson(res, 403, { error: 'Invalid or missing CSRF token.' });
    return null;
  }

  return session;
}

export function getClientIp(req: IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress ?? 'unknown';
}

export function checkLoginRateLimit(ip: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (entry.count >= 8) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordFailedLoginAttempt(ip: string): void {
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const existing = loginAttempts.get(ip);
  if (!existing || existing.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + windowMs });
    return;
  }
  existing.count += 1;
}

export function clearLoginAttempts(ip: string): void {
  loginAttempts.delete(ip);
}
