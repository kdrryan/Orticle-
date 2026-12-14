import crypto from 'crypto';
import argon2 from 'argon2';
import { Router } from 'express';
import { and, desc, eq, gt, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { PLACEHOLDERS } from '../../config/placeholders.ts';
import { db } from '../../db/index.ts';
import {
  attempts,
  authSessions,
  consents,
  emailTokens,
  guestSessions,
  orticTransactions,
  quizzes,
  users,
} from '../../db/schema.ts';
import {
  AUTH_COOKIE_NAME,
  GUEST_COOKIE_NAME,
  clearSessionCookie,
  getClientIp,
  hashIp,
  hashToken,
  requireAuth,
  setSessionCookie,
  type AuthRequest,
} from '../middleware/auth.ts';
import { createRateLimiter } from '../utils/rate-limit.ts';
import { fail, failValidation, ok } from '../utils/response.ts';

const router = Router();

const authLimiter = createRateLimiter({
  name: 'auth',
  windowMs: 10 * 60 * 1000,
  maxRequests: 25,
  message: 'Terlalu banyak percobaan autentikasi. Coba lagi beberapa menit lagi.',
});

const registerSchema = z.object({
  // R-02: 3-20 chars, letters, numbers, and underscore
  username: z
    .string()
    .trim()
    .min(3, 'Username minimal 3 karakter.')
    .max(20, 'Username maksimal 20 karakter.')
    .regex(/^[a-zA-Z0-9_]+$/, 'Username hanya boleh berisi huruf, angka, dan garis bawah (_).'),
  // R-03: Minimum 8 characters
  password: z
    .string()
    .min(8, 'Kata sandi minimal 8 karakter.')
    .max(128, 'Kata sandi maksimal 128 karakter.'),
  email: z
    .string()
    .trim()
    .email('Format email tidak valid.')
    .optional()
    .or(z.literal('')),
  consentAccepted: z.literal(true, {
    message: 'Persetujuan perlindungan data wajib disetujui sebelum mendaftar.',
  }),
});

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username wajib diisi.').max(20),
  password: z.string().min(1, 'Kata sandi wajib diisi.').max(128),
});

const emailUpdateSchema = z.object({
  email: z.string().trim().email('Format email tidak valid.'),
});

const verifyEmailSchema = z.object({
  token: z.string().trim().min(10, 'Token verifikasi tidak valid.'),
});

const forgotPasswordSchema = z.object({
  username: z.string().trim().min(1, 'Username wajib diisi.'),
  email: z.string().trim().email('Format email tidak valid.'),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(10, 'Token pemulihan tidak valid.'),
  newPassword: z.string().min(8, 'Kata sandi baru minimal 8 karakter.').max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi.'),
  newPassword: z.string().min(8, 'Kata sandi baru minimal 8 karakter.').max(128),
});

const deleteAccountSchema = z.object({
  password: z.string().min(1, 'Kata sandi wajib diisi untuk konfirmasi.'),
});

// R-09: Transfer active guest session balance into user account once
async function mergeGuestSessionIntoUser(params: {
  guestSessionId: string | undefined;
  userId: string;
}): Promise<number> {
  if (!params.guestSessionId) return 0;

  const now = new Date().toISOString();
  const [guest] = await db
    .select()
    .from(guestSessions)
    .where(and(eq(guestSessions.id, params.guestSessionId), isNull(guestSessions.mergedIntoUserId)))
    .limit(1);

  if (!guest) return 0;

  await db
    .update(guestSessions)
    .set({ mergedIntoUserId: params.userId, updatedAt: now })
    .where(eq(guestSessions.id, guest.id));

  // Move any guest attempts to the registered user so history is preserved
  await db
    .update(attempts)
    .set({ userId: params.userId, updatedAt: now })
    .where(eq(attempts.guestSessionId, guest.id));

  if (guest.balanceOrtic > 0) {
    const idempotencyKey = `guest-transfer-${guest.id}-${params.userId}`;
    await db
      .insert(orticTransactions)
      .values({
        id: crypto.randomUUID(),
        userId: params.userId,
        guestSessionId: guest.id,
        amount: guest.balanceOrtic,
        reason: 'guest_transfer',
        refType: 'guest_session',
        refId: guest.id,
        idempotencyKey,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();

    const [currentUser] = await db
      .select({ balanceOrtic: users.balanceOrtic })
      .from(users)
      .where(eq(users.id, params.userId))
      .limit(1);

    if (currentUser) {
      await db
        .update(users)
        .set({ balanceOrtic: currentUser.balanceOrtic + guest.balanceOrtic, updatedAt: now })
        .where(eq(users.id, params.userId));
    }
    return guest.balanceOrtic;
  }

  return 0;
}

// R-01, R-02, R-03, R-04, R-09
router.post('/register', authLimiter, async (req: AuthRequest, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const { username, password } = parsed.data;
    const email = parsed.data.email ? parsed.data.email.toLowerCase() : null;
    const usernameLower = username.toLowerCase();

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.usernameLower, usernameLower))
      .limit(1);

    if (existing.length > 0) {
      fail(res, 'USERNAME_TAKEN', 'Username sudah digunakan. Pilih username lain.', 409);
      return;
    }

    const now = new Date().toISOString();
    const userId = crypto.randomUUID();
    // R-03: argon2id password hash
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

    await db.insert(users).values({
      id: userId,
      username,
      usernameLower,
      passwordHash,
      email,
      emailVerifiedAt: null,
      role: 'user',
      balanceOrtic: 0,
      plan: 'free',
      createdAt: now,
      updatedAt: now,
    });

    // Record UU 27/2022 child/guardian data consent
    await db.insert(consents).values({
      id: crypto.randomUUID(),
      userId,
      guestSessionId: req.guestSession?.id ?? null,
      kind: 'registration_privacy_terms',
      documentVersion: PLACEHOLDERS.CONSENT_DOCUMENT_VERSION,
      acceptedAt: now,
      ipHash: hashIp(getClientIp(req)),
      createdAt: now,
      updatedAt: now,
    });

    let devVerificationToken: string | null = null;
    if (email) {
      const rawVerifyToken = crypto.randomBytes(24).toString('hex');
      devVerificationToken = rawVerifyToken;
      await db.insert(emailTokens).values({
        id: crypto.randomUUID(),
        userId,
        email,
        purpose: 'verify_email',
        tokenHash: hashToken(rawVerifyToken),
        expiresAt: new Date(Date.now() + PLACEHOLDERS.RESET_TOKEN_TTL_MS).toISOString(),
        createdAt: now,
        updatedAt: now,
      });
    }

    const transferredOrtic = await mergeGuestSessionIntoUser({
      guestSessionId: req.guestSession?.id,
      userId,
    });
    if (req.guestSession) {
      clearSessionCookie(res, req, GUEST_COOKIE_NAME);
    }

    const rawSessionToken = crypto.randomBytes(32).toString('hex');
    await db.insert(authSessions).values({
      id: crypto.randomUUID(),
      userId,
      tokenHash: hashToken(rawSessionToken),
      createdAt: now,
      updatedAt: now,
      lastSeenAt: now,
      expiresAt: new Date(Date.now() + PLACEHOLDERS.AUTH_SESSION_TTL_MS).toISOString(),
    });

    setSessionCookie(res, req, AUTH_COOKIE_NAME, rawSessionToken, PLACEHOLDERS.AUTH_SESSION_TTL_MS);

    ok(
      res,
      {
        user: {
          id: userId,
          username,
          email,
          emailVerifiedAt: null,
          role: 'user',
          balanceOrtic: transferredOrtic,
          createdAt: now,
        },
        transferredOrtic,
        devVerificationToken,
      },
      201,
    );
  } catch (error) {
    console.error('Register error:', error);
    fail(res, 'REGISTER_FAILED', 'Gagal mendaftarkan akun. Silakan coba lagi.', 500);
  }
});

// R-01, R-09, R-12
router.post('/login', authLimiter, async (req: AuthRequest, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const usernameLower = parsed.data.username.toLowerCase();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.usernameLower, usernameLower))
      .limit(1);

    if (!user) {
      fail(res, 'INVALID_CREDENTIALS', 'Username atau kata sandi salah.', 401);
      return;
    }

    if (user.deletionRequestedAt) {
      fail(res, 'ACCOUNT_DELETING', 'Akun ini sedang dalam proses penghapusan.', 403);
      return;
    }

    if (user.bannedAt) {
      fail(
        res,
        'ACCOUNT_BANNED',
        `Akun dinonaktifkan oleh moderator${user.banReason ? `: ${user.banReason}` : '.'}`,
        403,
      );
      return;
    }

    const passwordValid = await argon2.verify(user.passwordHash, parsed.data.password);
    if (!passwordValid) {
      fail(res, 'INVALID_CREDENTIALS', 'Username atau kata sandi salah.', 401);
      return;
    }

    const now = new Date().toISOString();
    const transferredOrtic = await mergeGuestSessionIntoUser({
      guestSessionId: req.guestSession?.id,
      userId: user.id,
    });
    if (req.guestSession) {
      clearSessionCookie(res, req, GUEST_COOKIE_NAME);
    }

    const rawSessionToken = crypto.randomBytes(32).toString('hex');
    await db.insert(authSessions).values({
      id: crypto.randomUUID(),
      userId: user.id,
      tokenHash: hashToken(rawSessionToken),
      createdAt: now,
      updatedAt: now,
      lastSeenAt: now,
      expiresAt: new Date(Date.now() + PLACEHOLDERS.AUTH_SESSION_TTL_MS).toISOString(),
    });

    setSessionCookie(res, req, AUTH_COOKIE_NAME, rawSessionToken, PLACEHOLDERS.AUTH_SESSION_TTL_MS);

    ok(res, {
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        emailVerifiedAt: user.emailVerifiedAt,
        role: user.role,
        balanceOrtic: user.balanceOrtic + transferredOrtic,
        createdAt: user.createdAt,
      },
      transferredOrtic,
    });
  } catch (error) {
    console.error('Login error:', error);
    fail(res, 'LOGIN_FAILED', 'Gagal masuk ke akun.', 500);
  }
});

router.post('/logout', async (req: AuthRequest, res) => {
  try {
    if (req.authSessionId) {
      const now = new Date().toISOString();
      await db
        .update(authSessions)
        .set({ revokedAt: now, updatedAt: now })
        .where(eq(authSessions.id, req.authSessionId));
    }
    clearSessionCookie(res, req, AUTH_COOKIE_NAME);
    ok(res, { loggedOut: true });
  } catch (error) {
    console.error('Logout error:', error);
    fail(res, 'LOGOUT_FAILED', 'Gagal keluar dari sesi.', 500);
  }
});

// R-08: Guest session ends immediately on logout
router.post('/guest/logout', (req: AuthRequest, res) => {
  clearSessionCookie(res, req, GUEST_COOKIE_NAME);
  ok(res, { guestLoggedOut: true });
});

// R-05: Surface unverified email warning state for Settings page
router.get('/me', (req: AuthRequest, res) => {
  const user = req.user ?? null;
  ok(res, {
    user,
    guestSession: req.guestSession ?? null,
    unverifiedEmailWarning: Boolean(user && !user.emailVerifiedAt),
  });
});

// R-04: Save optional email and issue one-time verification token
router.post('/email', requireAuth, async (req: AuthRequest, res) => {
  const parsed = emailUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const email = parsed.data.email.toLowerCase();
    const now = new Date().toISOString();
    await db
      .update(users)
      .set({ email, emailVerifiedAt: null, updatedAt: now })
      .where(eq(users.id, req.user!.id));

    const rawToken = crypto.randomBytes(24).toString('hex');
    await db.insert(emailTokens).values({
      id: crypto.randomUUID(),
      userId: req.user!.id,
      email,
      purpose: 'verify_email',
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(Date.now() + PLACEHOLDERS.RESET_TOKEN_TTL_MS).toISOString(),
      createdAt: now,
      updatedAt: now,
    });

    ok(res, {
      email,
      emailVerifiedAt: null,
      devVerificationToken: rawToken,
      message: 'Tautan verifikasi email dibuat. Gunakan token verifikasi untuk menyelesaikan verifikasi.',
    });
  } catch (error) {
    console.error('Update email error:', error);
    fail(res, 'EMAIL_UPDATE_FAILED', 'Gagal menyimpan email.', 500);
  }
});

// R-04: Verify one-time email token
router.post('/verify-email', async (req, res) => {
  const parsed = verifyEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const now = new Date().toISOString();
    const tokenHash = hashToken(parsed.data.token);
    const [tokenRow] = await db
      .select()
      .from(emailTokens)
      .where(
        and(
          eq(emailTokens.tokenHash, tokenHash),
          eq(emailTokens.purpose, 'verify_email'),
          isNull(emailTokens.usedAt),
          gt(emailTokens.expiresAt, now),
        ),
      )
      .limit(1);

    if (!tokenRow) {
      fail(res, 'INVALID_TOKEN', 'Token verifikasi tidak valid atau sudah kedaluwarsa.', 400);
      return;
    }

    await db
      .update(emailTokens)
      .set({ usedAt: now, updatedAt: now })
      .where(eq(emailTokens.id, tokenRow.id));

    await db
      .update(users)
      .set({ email: tokenRow.email, emailVerifiedAt: now, updatedAt: now })
      .where(eq(users.id, tokenRow.userId));

    ok(res, { verified: true, email: tokenRow.email, emailVerifiedAt: now });
  } catch (error) {
    console.error('Verify email error:', error);
    fail(res, 'VERIFY_EMAIL_FAILED', 'Gagal memverifikasi email.', 500);
  }
});

// R-06: Password recovery only via verified email (60-min one-time token)
router.post('/forgot-password', authLimiter, async (req, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const usernameLower = parsed.data.username.toLowerCase();
    const email = parsed.data.email.toLowerCase();

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.usernameLower, usernameLower))
      .limit(1);

    let devResetToken: string | null = null;
    if (user && user.email === email && user.emailVerifiedAt && !user.bannedAt) {
      const now = new Date().toISOString();
      const rawToken = crypto.randomBytes(24).toString('hex');
      devResetToken = rawToken;

      await db.insert(emailTokens).values({
        id: crypto.randomUUID(),
        userId: user.id,
        email,
        purpose: 'reset_password',
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + PLACEHOLDERS.RESET_TOKEN_TTL_MS).toISOString(),
        createdAt: now,
        updatedAt: now,
      });
    }

    ok(res, {
      message:
        'Jika username cocok dengan email yang sudah terverifikasi, token pemulihan 60 menit telah dibuat.',
      devResetToken,
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    fail(res, 'FORGOT_PASSWORD_FAILED', 'Gagal memproses permintaan pemulihan.', 500);
  }
});

// R-06: Reset password and revoke ALL active sessions
router.post('/reset-password', authLimiter, async (req, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const now = new Date().toISOString();
    const tokenHash = hashToken(parsed.data.token);

    const [tokenRow] = await db
      .select()
      .from(emailTokens)
      .where(
        and(
          eq(emailTokens.tokenHash, tokenHash),
          eq(emailTokens.purpose, 'reset_password'),
          isNull(emailTokens.usedAt),
          gt(emailTokens.expiresAt, now),
        ),
      )
      .limit(1);

    if (!tokenRow) {
      fail(res, 'INVALID_TOKEN', 'Token pemulihan tidak valid atau sudah kedaluwarsa.', 400);
      return;
    }

    const newHash = await argon2.hash(parsed.data.newPassword, { type: argon2.argon2id });

    await db
      .update(emailTokens)
      .set({ usedAt: now, updatedAt: now })
      .where(eq(emailTokens.id, tokenRow.id));

    await db
      .update(users)
      .set({ passwordHash: newHash, updatedAt: now })
      .where(eq(users.id, tokenRow.userId));

    // R-06: Disconnect all sessions after password change
    await db
      .update(authSessions)
      .set({ revokedAt: now, updatedAt: now })
      .where(and(eq(authSessions.userId, tokenRow.userId), isNull(authSessions.revokedAt)));

    ok(res, { reset: true, message: 'Kata sandi berhasil diperbarui. Silakan masuk kembali.' });
  } catch (error) {
    console.error('Reset password error:', error);
    fail(res, 'RESET_PASSWORD_FAILED', 'Gagal mengatur ulang kata sandi.', 500);
  }
});

// R-06: Change password while logged in and revoke all other sessions
router.post('/change-password', requireAuth, async (req: AuthRequest, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, req.user!.id))
      .limit(1);

    if (!user) {
      fail(res, 'NOT_FOUND', 'Akun tidak ditemukan.', 404);
      return;
    }

    const valid = await argon2.verify(user.passwordHash, parsed.data.currentPassword);
    if (!valid) {
      fail(res, 'INVALID_PASSWORD', 'Kata sandi saat ini tidak cocok.', 400);
      return;
    }

    const now = new Date().toISOString();
    const newHash = await argon2.hash(parsed.data.newPassword, { type: argon2.argon2id });
    await db
      .update(users)
      .set({ passwordHash: newHash, updatedAt: now })
      .where(eq(users.id, user.id));

    if (req.authSessionId) {
      await db
        .update(authSessions)
        .set({ revokedAt: now, updatedAt: now })
        .where(
          and(
            eq(authSessions.userId, user.id),
            ne(authSessions.id, req.authSessionId),
            isNull(authSessions.revokedAt),
          ),
        );
    }

    ok(res, { changed: true, message: 'Kata sandi diubah dan seluruh sesi perangkat lain telah diputus.' });
  } catch (error) {
    console.error('Change password error:', error);
    fail(res, 'CHANGE_PASSWORD_FAILED', 'Gagal mengganti kata sandi.', 500);
  }
});

// Safety: Data subject export ("Data saya" JSON download)
router.get('/my-data', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.user!.id;
    const [userRow] = await db
      .select({
        id: users.id,
        username: users.username,
        email: users.email,
        emailVerifiedAt: users.emailVerifiedAt,
        role: users.role,
        balanceOrtic: users.balanceOrtic,
        plan: users.plan,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    const consentRows = await db
      .select({
        kind: consents.kind,
        documentVersion: consents.documentVersion,
        acceptedAt: consents.acceptedAt,
      })
      .from(consents)
      .where(eq(consents.userId, userId));

    const myQuizzes = await db
      .select({
        id: quizzes.id,
        title: quizzes.title,
        code: quizzes.code,
        visibility: quizzes.visibility,
        status: quizzes.status,
        createdAt: quizzes.createdAt,
      })
      .from(quizzes)
      .where(eq(quizzes.ownerId, userId))
      .orderBy(desc(quizzes.createdAt));

    const myAttempts = await db
      .select({
        id: attempts.id,
        quizId: attempts.quizId,
        mode: attempts.mode,
        status: attempts.status,
        score: attempts.score,
        correctCount: attempts.correctCount,
        totalTimeMs: attempts.totalTimeMs,
        startedAt: attempts.startedAt,
        finishedAt: attempts.finishedAt,
      })
      .from(attempts)
      .where(eq(attempts.userId, userId))
      .orderBy(desc(attempts.startedAt));

    ok(res, {
      exportedAt: new Date().toISOString(),
      account: userRow,
      consents: consentRows,
      quizzes: myQuizzes,
      attempts: myAttempts,
    });
  } catch (error) {
    console.error('Export my data error:', error);
    fail(res, 'EXPORT_DATA_FAILED', 'Gagal menyiapkan data akun.', 500);
  }
});

// Safety: Account deletion request (deactivates immediately, anonymizes attempts, 30-day purge queue)
router.post('/delete-account', requireAuth, async (req: AuthRequest, res) => {
  const parsed = deleteAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const userId = req.user!.id;
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      fail(res, 'NOT_FOUND', 'Akun tidak ditemukan.', 404);
      return;
    }

    const valid = await argon2.verify(user.passwordHash, parsed.data.password);
    if (!valid) {
      fail(res, 'INVALID_PASSWORD', 'Kata sandi tidak cocok.', 400);
      return;
    }

    const now = new Date().toISOString();
    await db
      .update(attempts)
      .set({ nickname: 'Pengguna Dihapus', userId: null, updatedAt: now })
      .where(eq(attempts.userId, userId));

    await db
      .update(users)
      .set({
        email: null,
        emailVerifiedAt: null,
        deletionRequestedAt: now,
        updatedAt: now,
      })
      .where(eq(users.id, userId));

    await db
      .update(authSessions)
      .set({ revokedAt: now, updatedAt: now })
      .where(eq(authSessions.userId, userId));

    clearSessionCookie(res, req, AUTH_COOKIE_NAME);
    ok(res, {
      deleted: true,
      message: 'Permintaan penghapusan akun dicatat. Akun dinonaktifkan dan data hasil telah dianonimkan.',
    });
  } catch (error) {
    console.error('Delete account error:', error);
    fail(res, 'DELETE_ACCOUNT_FAILED', 'Gagal memproses penghapusan akun.', 500);
  }
});

export default router;
