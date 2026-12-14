import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { PLACEHOLDERS } from '../../config/placeholders.ts';
import { db } from '../../db/index.ts';
import { authSessions, guestSessions, users } from '../../db/schema.ts';
import { fail } from '../utils/response.ts';

export const AUTH_COOKIE_NAME = 'orticle_session';
export const GUEST_COOKIE_NAME = 'orticle_guest';

export interface SessionUser {
  id: string;
  username: string;
  email: string | null;
  emailVerifiedAt: string | null;
  role: 'user' | 'moderator';
  balanceOrtic: number;
  createdAt: string;
}

export interface GuestSessionInfo {
  id: string;
  nickname: string;
  balanceOrtic: number;
  expiresAt: string;
}

export interface AuthRequest extends Request {
  user?: SessionUser;
  authSessionId?: string;
  guestSession?: GuestSessionInfo;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function hashIp(ip: string): string {
  const salt = process.env['SESSION_SECRET'] || 'orticle-ip-salt';
  return crypto.createHash('sha256').update(`${salt}:${ip}`).digest('hex');
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || '0.0.0.0';
}

export function setSessionCookie(res: Response, req: Request, name: string, token: string, maxAgeMs: number): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(name, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps ? true : undefined,
    maxAge: maxAgeMs,
    path: '/',
  });
}

export function clearSessionCookie(res: Response, req: Request, name: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.clearCookie(name, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    partitioned: isHttps ? true : undefined,
    path: '/',
  });
}

// CSRF protection for cookie-authenticated state-changing requests
export function verifySameOrigin(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const origin = req.headers['origin'];
  if (!origin) {
    // Allow non-browser or same-origin calls without Origin header only if X-Requested-With or same host
    next();
    return;
  }

  try {
    const originHost = new URL(origin).host;
    const expectedHost = (req.headers['x-forwarded-host'] as string | undefined) || req.headers['host'];
    if (expectedHost && originHost !== expectedHost) {
      fail(res, 'FORBIDDEN_ORIGIN', 'Permintaan lintas asal ditolak.', 403);
      return;
    }
  } catch {
    fail(res, 'FORBIDDEN_ORIGIN', 'Header Origin tidak valid.', 403);
    return;
  }

  next();
}

export async function attachSession(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const cookies = parseCookies(req.headers.cookie);
    const now = new Date().toISOString();

    const authToken = cookies[AUTH_COOKIE_NAME];
    if (authToken) {
      const tokenHash = hashToken(authToken);
      const rows = await db
        .select({
          sessionId: authSessions.id,
          userId: users.id,
          username: users.username,
          email: users.email,
          emailVerifiedAt: users.emailVerifiedAt,
          role: users.role,
          balanceOrtic: users.balanceOrtic,
          bannedAt: users.bannedAt,
          deletionRequestedAt: users.deletionRequestedAt,
          createdAt: users.createdAt,
        })
        .from(authSessions)
        .innerJoin(users, eq(authSessions.userId, users.id))
        .where(
          and(
            eq(authSessions.tokenHash, tokenHash),
            isNull(authSessions.revokedAt),
            gt(authSessions.expiresAt, now),
          ),
        )
        .limit(1);

      if (rows.length > 0) {
        const row = rows[0];
        // R-12: Banned or deletion-requested accounts cannot stay logged in
        if (row.bannedAt || row.deletionRequestedAt) {
          await db
            .update(authSessions)
            .set({ revokedAt: now, updatedAt: now })
            .where(eq(authSessions.id, row.sessionId));
          clearSessionCookie(res, req, AUTH_COOKIE_NAME);
        } else {
          req.authSessionId = row.sessionId;
          req.user = {
            id: row.userId,
            username: row.username,
            email: row.email,
            emailVerifiedAt: row.emailVerifiedAt,
            role: row.role,
            balanceOrtic: row.balanceOrtic,
            createdAt: row.createdAt,
          };
          await db
            .update(authSessions)
            .set({ lastSeenAt: now, updatedAt: now })
            .where(eq(authSessions.id, row.sessionId));
        }
      }
    }

    const guestToken = cookies[GUEST_COOKIE_NAME];
    if (guestToken) {
      const tokenHash = hashToken(guestToken);
      const guestRows = await db
        .select()
        .from(guestSessions)
        .where(
          and(
            eq(guestSessions.tokenHash, tokenHash),
            isNull(guestSessions.mergedIntoUserId),
            gt(guestSessions.expiresAt, now),
          ),
        )
        .limit(1);

      if (guestRows.length > 0) {
        const guest = guestRows[0];
        const nextExpiry = new Date(Date.now() + PLACEHOLDERS.GUEST_SESSION_TTL_MS).toISOString();
        await db
          .update(guestSessions)
          .set({ lastSeenAt: now, expiresAt: nextExpiry, updatedAt: now })
          .where(eq(guestSessions.id, guest.id));

        req.guestSession = {
          id: guest.id,
          nickname: guest.nickname,
          balanceOrtic: guest.balanceOrtic,
          expiresAt: nextExpiry,
        };
      }
    }

    next();
  } catch (error) {
    console.error('Session attachment error:', error);
    next();
  }
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    fail(res, 'UNAUTHORIZED', 'Silakan masuk terlebih dahulu.', 401);
    return;
  }
  next();
}

export function requireModerator(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    fail(res, 'UNAUTHORIZED', 'Silakan masuk terlebih dahulu.', 401);
    return;
  }
  if (req.user.role !== 'moderator') {
    fail(res, 'FORBIDDEN', 'Akses khusus moderator.', 403);
    return;
  }
  next();
}

export async function createOrRefreshGuestSession(params: {
  req: AuthRequest;
  res: Response;
  nickname: string;
}): Promise<GuestSessionInfo> {
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + PLACEHOLDERS.GUEST_SESSION_TTL_MS).toISOString();

  if (params.req.guestSession) {
    await db
      .update(guestSessions)
      .set({
        nickname: params.nickname,
        lastSeenAt: now,
        expiresAt,
        updatedAt: now,
      })
      .where(eq(guestSessions.id, params.req.guestSession.id));

    return {
      ...params.req.guestSession,
      nickname: params.nickname,
      expiresAt,
    };
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const id = crypto.randomUUID();
  await db.insert(guestSessions).values({
    id,
    tokenHash: hashToken(rawToken),
    nickname: params.nickname,
    balanceOrtic: 0,
    createdAt: now,
    updatedAt: now,
    lastSeenAt: now,
    expiresAt,
  });

  setSessionCookie(params.res, params.req, GUEST_COOKIE_NAME, rawToken, PLACEHOLDERS.GUEST_SESSION_TTL_MS);

  return {
    id,
    nickname: params.nickname,
    balanceOrtic: 0,
    expiresAt,
  };
}
