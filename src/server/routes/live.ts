import crypto from 'crypto';
import { Router } from 'express';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PLACEHOLDERS } from '../../config/placeholders.ts';
import { db } from '../../db/index.ts';
import { answers, attempts, gameSessions, questions, quizzes } from '../../db/schema.ts';
import {
  createOrRefreshGuestSession,
  requireAuth,
  type AuthRequest,
} from '../middleware/auth.ts';
import { generateJoinQrDataUrl, generateUniqueCode, getAppBaseUrl } from '../utils/code-gen.ts';
import { validateNicknameClean } from '../utils/profanity.ts';
import { createRateLimiter } from '../utils/rate-limit.ts';
import { fail, failValidation, ok } from '../utils/response.ts';
import {
  broadcastRoomState,
  buildLiveRoomSnapshot,
  kickPlayerFromRoom,
} from '../ws/live-hub.ts';

const router = Router();

const liveJoinLimiter = createRateLimiter({
  name: 'live-join',
  windowMs: 5 * 60 * 1000,
  maxRequests: 40,
  message: 'Terlalu banyak percobaan bergabung ke sesi live.',
});

const createLiveSessionSchema = z.object({
  quizId: z.string().uuid(),
});

const joinLiveSessionSchema = z.object({
  sessionId: z.string().uuid(),
  nickname: z.string().trim().max(30).optional(),
});

const kickPlayerSchema = z.object({
  attemptId: z.string().uuid(),
});

// Create a live game session room (quiz owner only)
router.post('/sessions', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createLiveSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const [quiz] = await db
      .select()
      .from(quizzes)
      .where(eq(quizzes.id, parsed.data.quizId))
      .limit(1);

    if (!quiz || quiz.status !== 'published') {
      fail(res, 'QUIZ_NOT_PUBLISHED', 'Hanya kuis berstatus terbit yang bisa dimainkan live.', 400);
      return;
    }

    if (quiz.ownerId !== req.user!.id && !quiz.isOfficial) {
      fail(res, 'FORBIDDEN', 'Hanya pemilik kuis yang dapat membuka sesi live untuk kuis ini.', 403);
      return;
    }

    const qCount = await db
      .select({ count: sql<number>`count(*)` })
      .from(questions)
      .where(
        and(
          eq(questions.quizId, quiz.id),
          eq(questions.quizVersion, quiz.version),
          isNull(questions.retiredAt),
        ),
      );
    if (Number(qCount[0]?.count ?? 0) < 1) {
      fail(res, 'NO_QUESTIONS', 'Kuis tidak memiliki soal aktif.', 400);
      return;
    }

    const joinCode = await generateUniqueCode();
    const sessionId = crypto.randomUUID();
    const now = new Date().toISOString();

    await db.insert(gameSessions).values({
      id: sessionId,
      quizId: quiz.id,
      quizVersion: quiz.version,
      hostId: req.user!.id,
      joinCode,
      status: 'lobby',
      currentQuestionIndex: 0,
      hostLastSeenAt: now,
      createdAt: now,
      updatedAt: now,
    });

    const joinUrl = `${getAppBaseUrl(req)}/gabung/${joinCode}`;
    const qrDataUrl = await generateJoinQrDataUrl(joinUrl);

    ok(
      res,
      {
        sessionId,
        joinCode,
        joinUrl,
        qrDataUrl,
      },
      201,
    );
  } catch (error) {
    console.error('Create live session error:', error);
    fail(res, 'CREATE_LIVE_FAILED', 'Gagal membuat sesi live.', 500);
  }
});

// Get live session room state (host or already-joined player)
router.get('/sessions/:sessionId', async (req: AuthRequest, res) => {
  try {
    const [session] = await db
      .select()
      .from(gameSessions)
      .where(eq(gameSessions.id, req.params.sessionId))
      .limit(1);

    if (!session) {
      fail(res, 'NOT_FOUND', 'Sesi live tidak ditemukan.', 404);
      return;
    }

    const isHost = Boolean(req.user && req.user.id === session.hostId);
    let myAttemptId: string | null = null;

    if (!isHost) {
      if (req.user) {
        const [att] = await db
          .select({ id: attempts.id })
          .from(attempts)
          .where(
            and(
              eq(attempts.gameSessionId, session.id),
              eq(attempts.userId, req.user.id),
              ne(attempts.status, 'abandoned'),
            ),
          )
          .limit(1);
        myAttemptId = att?.id ?? null;
      } else if (req.guestSession) {
        const [att] = await db
          .select({ id: attempts.id })
          .from(attempts)
          .where(
            and(
              eq(attempts.gameSessionId, session.id),
              eq(attempts.guestSessionId, req.guestSession.id),
              ne(attempts.status, 'abandoned'),
            ),
          )
          .limit(1);
        myAttemptId = att?.id ?? null;
      }

      if (!myAttemptId) {
        fail(res, 'NOT_JOINED', 'Silakan gabung terlebih dahulu lewat kode sesi.', 403);
        return;
      }
    }

    const snapshot = await buildLiveRoomSnapshot(session.id);
    if (!snapshot) {
      fail(res, 'NOT_FOUND', 'Sesi live tidak ditemukan.', 404);
      return;
    }

    let myAnsweredQuestionIds: string[] = [];
    if (myAttemptId) {
      const answeredRows = await db
        .select({ questionId: answers.questionId })
        .from(answers)
        .where(eq(answers.attemptId, myAttemptId));
      myAnsweredQuestionIds = answeredRows.map((r) => r.questionId);
    }

    const joinUrl = `${getAppBaseUrl(req)}/gabung/${session.joinCode}`;
    const qrDataUrl = await generateJoinQrDataUrl(joinUrl);

    ok(res, {
      ...snapshot,
      isHost,
      myAttemptId,
      myAnsweredQuestionIds,
      joinUrl,
      qrDataUrl,
    });
  } catch (error) {
    console.error('Get live session error:', error);
    fail(res, 'GET_LIVE_FAILED', 'Gagal memuat sesi live.', 500);
  }
});

// R-35, R-36, R-39: Join a live session lobby as user or guest
router.post('/join', liveJoinLimiter, async (req: AuthRequest, res) => {
  const parsed = joinLiveSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const [session] = await db
      .select()
      .from(gameSessions)
      .where(eq(gameSessions.id, parsed.data.sessionId))
      .limit(1);

    if (!session || session.status === 'ended') {
      fail(res, 'SESSION_ENDED', 'Sesi live ini sudah berakhir atau tidak ditemukan.', 404);
      return;
    }

    // Check existing active player count against placeholder capacity
    const countRow = await db
      .select({ count: sql<number>`count(*)` })
      .from(attempts)
      .where(and(eq(attempts.gameSessionId, session.id), ne(attempts.status, 'abandoned')));
    const currentCount = Number(countRow[0]?.count ?? 0);

    if (currentCount >= PLACEHOLDERS.MAX_LIVE_PLAYERS) {
      fail(res, 'SESSION_FULL', `Kapasitas sesi penuh (maksimal ${PLACEHOLDERS.MAX_LIVE_PLAYERS} pemain).`, 400);
      return;
    }

    // Check if already joined
    if (req.user) {
      const [existing] = await db
        .select()
        .from(attempts)
        .where(
          and(
            eq(attempts.gameSessionId, session.id),
            eq(attempts.userId, req.user.id),
            ne(attempts.status, 'abandoned'),
          ),
        )
        .limit(1);
      if (existing) {
        ok(res, { sessionId: session.id, attemptId: existing.id, nickname: existing.nickname });
        return;
      }
    } else if (req.guestSession) {
      const [existing] = await db
        .select()
        .from(attempts)
        .where(
          and(
            eq(attempts.gameSessionId, session.id),
            eq(attempts.guestSessionId, req.guestSession.id),
            ne(attempts.status, 'abandoned'),
          ),
        )
        .limit(1);
      if (existing) {
        ok(res, { sessionId: session.id, attemptId: existing.id, nickname: existing.nickname });
        return;
      }
    }

    let userId: string | null = null;
    let guestSessionId: string | null = null;
    let nickname = '';

    if (req.user) {
      userId = req.user.id;
      nickname = req.user.username;
    } else {
      const check = validateNicknameClean(parsed.data.nickname ?? req.guestSession?.nickname ?? '');
      if (!check.valid) {
        fail(res, 'INVALID_NICKNAME', check.reason ?? 'Nickname tidak valid.', 400);
        return;
      }
      const guest = await createOrRefreshGuestSession({ req, res, nickname: check.nickname });
      guestSessionId = guest.id;
      nickname = guest.nickname;
    }

    const now = new Date().toISOString();
    const attemptId = crypto.randomUUID();
    await db.insert(attempts).values({
      id: attemptId,
      quizId: session.quizId,
      quizVersion: session.quizVersion,
      gameSessionId: session.id,
      userId,
      guestSessionId,
      nickname,
      mode: 'live',
      status: 'in_progress',
      score: 0,
      correctCount: 0,
      totalTimeMs: 0,
      joinOrder: currentCount + 1,
      startedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await broadcastRoomState(session.id, 'player:joined');

    ok(res, { sessionId: session.id, attemptId, nickname }, 201);
  } catch (error) {
    console.error('Join live session error:', error);
    fail(res, 'JOIN_LIVE_FAILED', 'Gagal bergabung ke sesi live.', 500);
  }
});

// R-39: Host can kick a player from lobby before session starts
router.post('/sessions/:sessionId/kick', requireAuth, async (req: AuthRequest, res) => {
  const parsed = kickPlayerSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const [session] = await db
      .select()
      .from(gameSessions)
      .where(eq(gameSessions.id, req.params.sessionId))
      .limit(1);

    if (!session) {
      fail(res, 'NOT_FOUND', 'Sesi live tidak ditemukan.', 404);
      return;
    }

    if (session.hostId !== req.user!.id) {
      fail(res, 'FORBIDDEN', 'Hanya host yang dapat mengeluarkan pemain.', 403);
      return;
    }

    if (session.status !== 'lobby') {
      fail(res, 'ALREADY_STARTED', 'Pemain hanya bisa dikeluarkan saat masih di lobi.', 400);
      return;
    }

    const now = new Date().toISOString();
    await db
      .update(attempts)
      .set({ status: 'abandoned', updatedAt: now })
      .where(and(eq(attempts.id, parsed.data.attemptId), eq(attempts.gameSessionId, session.id)));

    kickPlayerFromRoom(session.id, parsed.data.attemptId);
    await broadcastRoomState(session.id, 'room:state');

    ok(res, { kicked: true });
  } catch (error) {
    console.error('Kick player error:', error);
    fail(res, 'KICK_FAILED', 'Gagal mengeluarkan pemain.', 500);
  }
});

export default router;
