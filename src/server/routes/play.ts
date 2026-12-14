import crypto from 'crypto';
import { Router } from 'express';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  answerKeys,
  answers,
  attempts,
  gameSessions,
  questionOptions,
  questions,
  quizzes,
  users,
} from '../../db/schema.ts';
import {
  createOrRefreshGuestSession,
  requireAuth,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  calculateQuestionScore,
  generateJoinQrDataUrl,
  getAppBaseUrl,
  normalizeShortAnswer,
} from '../utils/code-gen.ts';
import { validateNicknameClean } from '../utils/profanity.ts';
import { createRateLimiter } from '../utils/rate-limit.ts';
import { fail, failValidation, ok } from '../utils/response.ts';

const router = Router();

const joinLimiter = createRateLimiter({
  name: 'join',
  windowMs: 5 * 60 * 1000,
  maxRequests: 40,
  message: 'Terlalu banyak percobaan bergabung. Coba sebentar lagi.',
});

const answerLimiter = createRateLimiter({
  name: 'answer',
  windowMs: 60 * 1000,
  maxRequests: 120,
  message: 'Pengiriman jawaban terlalu cepat.',
});

const startSelfPacedSchema = z.object({
  code: z.string().trim().min(4).max(12),
  nickname: z.string().trim().max(30).optional(),
});

const submitAnswerSchema = z.object({
  attemptId: z.string().uuid(),
  questionId: z.string().uuid(),
  selectedOptionId: z.string().uuid().optional(),
  shortAnswerText: z.string().max(300).optional(),
  responseMs: z.number().int().min(0).max(600000).optional(),
});

const finishAttemptSchema = z.object({
  attemptId: z.string().uuid(),
});

export async function loadSanitizedQuestionsForVersion(quizId: string, quizVersion: number) {
  const qRows = await db
    .select()
    .from(questions)
    .where(and(eq(questions.quizId, quizId), eq(questions.quizVersion, quizVersion)))
    .orderBy(questions.position);

  const sanitized = [];
  for (const q of qRows) {
    const opts = await db
      .select({
        id: questionOptions.id,
        position: questionOptions.position,
        label: questionOptions.label,
        text: questionOptions.text,
      })
      .from(questionOptions)
      .where(eq(questionOptions.questionId, q.id))
      .orderBy(questionOptions.position);

    sanitized.push({
      id: q.id,
      position: q.position,
      type: q.type,
      prompt: q.prompt,
      imageUrl: q.imageUrl,
      timeLimitSeconds: q.timeLimitSeconds,
      options: opts,
    });
  }
  return sanitized;
}

// Lookup 6-char code: supports both active live session join_code and published quiz code
router.get('/lookup/:code', async (req: AuthRequest, res) => {
  try {
    const code = req.params.code.trim().toUpperCase();

    // 1. Check active live session first
    const [liveSession] = await db
      .select({
        sessionId: gameSessions.id,
        joinCode: gameSessions.joinCode,
        status: gameSessions.status,
        quizId: quizzes.id,
        quizTitle: quizzes.title,
        quizDescription: quizzes.description,
        visibility: quizzes.visibility,
        scoringMode: quizzes.scoringMode,
        ownerUsername: users.username,
      })
      .from(gameSessions)
      .innerJoin(quizzes, eq(gameSessions.quizId, quizzes.id))
      .innerJoin(users, eq(quizzes.ownerId, users.id))
      .where(
        and(
          eq(gameSessions.joinCode, code),
          isNull(quizzes.removedAt),
          isNull(users.bannedAt),
        ),
      )
      .limit(1);

    if (liveSession && liveSession.status !== 'ended') {
      const qCount = await db
        .select({ count: sql<number>`count(*)` })
        .from(questions)
        .where(and(eq(questions.quizId, liveSession.quizId), isNull(questions.retiredAt)));

      ok(res, {
        kind: 'live_session',
        sessionId: liveSession.sessionId,
        joinCode: liveSession.joinCode,
        status: liveSession.status,
        quiz: {
          id: liveSession.quizId,
          title: liveSession.quizTitle,
          description: liveSession.quizDescription,
          visibility: liveSession.visibility,
          scoringMode: liveSession.scoringMode,
          ownerUsername: liveSession.ownerUsername,
          questionCount: Number(qCount[0]?.count ?? 0),
        },
      });
      return;
    }

    // 2. Check published quiz code for self-paced mode
    const [quiz] = await db
      .select({
        id: quizzes.id,
        title: quizzes.title,
        description: quizzes.description,
        visibility: quizzes.visibility,
        isOfficial: quizzes.isOfficial,
        code: quizzes.code,
        status: quizzes.status,
        version: quizzes.version,
        scoringMode: quizzes.scoringMode,
        basePoints: quizzes.basePoints,
        revealMode: quizzes.revealMode,
        deadlineAt: quizzes.deadlineAt,
        timeLimitMinutes: quizzes.timeLimitMinutes,
        ownerUsername: users.username,
        ownerBannedAt: users.bannedAt,
      })
      .from(quizzes)
      .innerJoin(users, eq(quizzes.ownerId, users.id))
      .where(eq(quizzes.code, code))
      .limit(1);

    if (!quiz || quiz.status !== 'published' || quiz.ownerBannedAt) {
      fail(res, 'CODE_NOT_FOUND', 'Kode kuis tidak ditemukan atau kuis belum tersedia.', 404);
      return;
    }

    const deadlinePassed = Boolean(quiz.deadlineAt && Date.parse(quiz.deadlineAt) < Date.now());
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

    const joinUrl = `${getAppBaseUrl(req)}/gabung/${quiz.code}`;
    const qrDataUrl = await generateJoinQrDataUrl(joinUrl);

    ok(res, {
      kind: 'self_paced_quiz',
      deadlinePassed,
      quiz: {
        id: quiz.id,
        title: quiz.title,
        description: quiz.description,
        visibility: quiz.visibility,
        isOfficial: Boolean(quiz.isOfficial),
        code: quiz.code,
        scoringMode: quiz.scoringMode,
        basePoints: quiz.basePoints,
        revealMode: quiz.revealMode,
        deadlineAt: quiz.deadlineAt,
        timeLimitMinutes: quiz.timeLimitMinutes,
        ownerUsername: quiz.ownerUsername,
        questionCount: Number(qCount[0]?.count ?? 0),
        joinUrl,
        qrDataUrl,
      },
    });
  } catch (error) {
    console.error('Lookup code error:', error);
    fail(res, 'LOOKUP_FAILED', 'Gagal mencari kode kuis.', 500);
  }
});

// R-32, R-35, R-36, R-38: Start a self-paced attempt as user or guest
router.post('/self-paced/start', joinLimiter, async (req: AuthRequest, res) => {
  const parsed = startSelfPacedSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const code = parsed.data.code.toUpperCase();
    const [quiz] = await db
      .select({
        id: quizzes.id,
        title: quizzes.title,
        visibility: quizzes.visibility,
        status: quizzes.status,
        version: quizzes.version,
        scoringMode: quizzes.scoringMode,
        basePoints: quizzes.basePoints,
        revealMode: quizzes.revealMode,
        deadlineAt: quizzes.deadlineAt,
        timeLimitMinutes: quizzes.timeLimitMinutes,
        ownerBannedAt: users.bannedAt,
      })
      .from(quizzes)
      .innerJoin(users, eq(quizzes.ownerId, users.id))
      .where(eq(quizzes.code, code))
      .limit(1);

    if (!quiz || quiz.status !== 'published' || quiz.ownerBannedAt) {
      fail(res, 'QUIZ_UNAVAILABLE', 'Kuis tidak tersedia untuk dimainkan.', 404);
      return;
    }

    // R-30: Enforce deadline on private quizzes
    if (quiz.visibility === 'private' && quiz.deadlineAt && Date.parse(quiz.deadlineAt) < Date.now()) {
      fail(res, 'DEADLINE_PASSED', 'Tenggat waktu pengerjaan kuis private ini sudah berakhir.', 400);
      return;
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
    const orderRow = await db
      .select({ count: sql<number>`count(*)` })
      .from(attempts)
      .where(eq(attempts.quizId, quiz.id));

    await db.insert(attempts).values({
      id: attemptId,
      quizId: quiz.id,
      quizVersion: quiz.version,
      gameSessionId: null,
      userId,
      guestSessionId,
      nickname,
      mode: 'self_paced',
      status: 'in_progress',
      score: 0,
      correctCount: 0,
      totalTimeMs: 0,
      joinOrder: Number(orderRow[0]?.count ?? 0) + 1,
      startedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    const sanitizedQuestions = await loadSanitizedQuestionsForVersion(quiz.id, quiz.version);

    ok(
      res,
      {
        attemptId,
        quiz: {
          id: quiz.id,
          title: quiz.title,
          scoringMode: quiz.scoringMode,
          basePoints: quiz.basePoints,
          revealMode: quiz.revealMode,
          timeLimitMinutes: quiz.timeLimitMinutes,
          deadlineAt: quiz.deadlineAt,
        },
        nickname,
        isGuest: !userId,
        startedAt: now,
        questions: sanitizedQuestions,
      },
      201,
    );
  } catch (error) {
    console.error('Start self-paced error:', error);
    fail(res, 'START_ATTEMPT_FAILED', 'Gagal memulai kuis.', 500);
  }
});

// Resume / inspect an active self-paced attempt
router.get('/self-paced/:attemptId', async (req: AuthRequest, res) => {
  try {
    const [attempt] = await db
      .select()
      .from(attempts)
      .where(eq(attempts.id, req.params.attemptId))
      .limit(1);

    if (!attempt || attempt.mode !== 'self_paced') {
      fail(res, 'NOT_FOUND', 'Percobaan kuis tidak ditemukan.', 404);
      return;
    }

    const ownsAttempt =
      (req.user && attempt.userId === req.user.id) ||
      (req.guestSession && attempt.guestSessionId === req.guestSession.id);

    if (!ownsAttempt) {
      fail(res, 'FORBIDDEN', 'Anda tidak memiliki izin mengakses sesi percobaan ini.', 403);
      return;
    }

    const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, attempt.quizId)).limit(1);
    if (!quiz) {
      fail(res, 'NOT_FOUND', 'Kuis tidak ditemukan.', 404);
      return;
    }

    const sanitizedQuestions = await loadSanitizedQuestionsForVersion(attempt.quizId, attempt.quizVersion);
    const existingAnswers = await db
      .select({
        questionId: answers.questionId,
        answerPayload: answers.answerPayload,
        isCorrect: answers.isCorrect,
        pointsAwarded: answers.pointsAwarded,
        responseMs: answers.responseMs,
      })
      .from(answers)
      .where(eq(answers.attemptId, attempt.id));

    ok(res, {
      attempt: {
        id: attempt.id,
        status: attempt.status,
        score: attempt.score,
        correctCount: attempt.correctCount,
        totalTimeMs: attempt.totalTimeMs,
        startedAt: attempt.startedAt,
        finishedAt: attempt.finishedAt,
        nickname: attempt.nickname,
      },
      quiz: {
        id: quiz.id,
        title: quiz.title,
        scoringMode: quiz.scoringMode,
        basePoints: quiz.basePoints,
        revealMode: quiz.revealMode,
        timeLimitMinutes: quiz.timeLimitMinutes,
        deadlineAt: quiz.deadlineAt,
      },
      questions: sanitizedQuestions,
      answeredQuestions: existingAnswers.map((a) => ({
        questionId: a.questionId,
        payload: JSON.parse(a.answerPayload),
        // R-54: Only expose per-question correctness during play if revealMode === 'after_each'
        ...(quiz.revealMode === 'after_each'
          ? { isCorrect: Boolean(a.isCorrect), pointsAwarded: a.pointsAwarded }
          : {}),
      })),
    });
  } catch (error) {
    console.error('Get self-paced attempt error:', error);
    fail(res, 'GET_ATTEMPT_FAILED', 'Gagal memuat sesi bermain.', 500);
  }
});

// R-48, R-49, R-54 & Invariant: Server-authoritative answer grading, one answer per question per attempt
router.post('/self-paced/answer', answerLimiter, async (req: AuthRequest, res) => {
  const parsed = submitAnswerSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const [attempt] = await db
      .select()
      .from(attempts)
      .where(eq(attempts.id, parsed.data.attemptId))
      .limit(1);

    if (!attempt || attempt.mode !== 'self_paced') {
      fail(res, 'NOT_FOUND', 'Percobaan kuis tidak ditemukan.', 404);
      return;
    }

    const ownsAttempt =
      (req.user && attempt.userId === req.user.id) ||
      (req.guestSession && attempt.guestSessionId === req.guestSession.id);

    if (!ownsAttempt) {
      fail(res, 'FORBIDDEN', 'Akses percobaan ditolak.', 403);
      return;
    }

    if (attempt.status !== 'in_progress') {
      fail(res, 'ATTEMPT_FINISHED', 'Percobaan kuis ini sudah selesai.', 400);
      return;
    }

    const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, attempt.quizId)).limit(1);
    if (!quiz) {
      fail(res, 'NOT_FOUND', 'Kuis tidak ditemukan.', 404);
      return;
    }

    // Check private quiz attempt time limit
    if (quiz.timeLimitMinutes) {
      const elapsedSinceStartMs = Date.now() - Date.parse(attempt.startedAt);
      if (elapsedSinceStartMs > quiz.timeLimitMinutes * 60 * 1000 + 5000) {
        fail(res, 'TIME_LIMIT_EXCEEDED', 'Batas waktu pengerjaan telah habis.', 400);
        return;
      }
    }

    const [question] = await db
      .select()
      .from(questions)
      .where(
        and(
          eq(questions.id, parsed.data.questionId),
          eq(questions.quizId, attempt.quizId),
          eq(questions.quizVersion, attempt.quizVersion),
        ),
      )
      .limit(1);

    if (!question) {
      fail(res, 'QUESTION_NOT_FOUND', 'Soal tidak ditemukan pada versi kuis ini.', 404);
      return;
    }

    let isCorrect = false;
    let payload: Record<string, unknown> = {};
    let correctReveal: unknown = undefined;

    if (question.type === 'short_answer') {
      const userText = parsed.data.shortAnswerText ?? '';
      payload = { text: userText };
      const normalizedUser = normalizeShortAnswer(userText);
      const [ak] = await db
        .select()
        .from(answerKeys)
        .where(eq(answerKeys.questionId, question.id))
        .limit(1);

      const accepted = ak ? (JSON.parse(ak.acceptedAnswers) as string[]) : [];
      isCorrect =
        normalizedUser.length > 0 &&
        accepted.some((candidate) => normalizeShortAnswer(candidate) === normalizedUser);
      correctReveal = accepted[0] ?? '';
    } else {
      const opts = await db
        .select()
        .from(questionOptions)
        .where(eq(questionOptions.questionId, question.id));

      const selectedOpt = opts.find((o) => o.id === parsed.data.selectedOptionId);
      const correctOpt = opts.find((o) => Boolean(o.isCorrect));
      payload = {
        optionId: selectedOpt?.id ?? null,
        label: selectedOpt?.label ?? null,
      };
      isCorrect = Boolean(selectedOpt && selectedOpt.isCorrect);
      correctReveal = correctOpt ? { id: correctOpt.id, label: correctOpt.label, text: correctOpt.text } : null;
    }

    const maxQuestionMs = question.timeLimitSeconds * 1000;
    const responseMs = Math.max(
      100,
      Math.min(maxQuestionMs, parsed.data.responseMs ?? maxQuestionMs),
    );

    const pointsAwarded = calculateQuestionScore({
      isCorrect,
      scoringMode: quiz.scoringMode,
      basePoints: quiz.basePoints,
      pointsOverride: question.pointsOverride,
      timeLimitSeconds: question.timeLimitSeconds,
      responseMs,
    });

    const now = new Date().toISOString();
    try {
      await db.insert(answers).values({
        id: crypto.randomUUID(),
        attemptId: attempt.id,
        questionId: question.id,
        questionPosition: question.position,
        answerPayload: JSON.stringify(payload),
        isCorrect: isCorrect ? 1 : 0,
        pointsAwarded,
        responseMs,
        answeredAt: now,
        createdAt: now,
        updatedAt: now,
      });
    } catch (err) {
      // Unique constraint (attempt_id, question_id) rejects duplicate submissions
      if (String(err).includes('UNIQUE')) {
        fail(res, 'ALREADY_ANSWERED', 'Soal ini sudah dijawab.', 409);
        return;
      }
      throw err;
    }

    // Recompute totals from answers table
    const agg = await db
      .select({
        totalScore: sql<number>`coalesce(sum(${answers.pointsAwarded}), 0)`,
        correctCount: sql<number>`coalesce(sum(${answers.isCorrect}), 0)`,
        totalTimeMs: sql<number>`coalesce(sum(${answers.responseMs}), 0)`,
      })
      .from(answers)
      .where(eq(answers.attemptId, attempt.id));

    await db
      .update(attempts)
      .set({
        score: Number(agg[0]?.totalScore ?? 0),
        correctCount: Number(agg[0]?.correctCount ?? 0),
        totalTimeMs: Number(agg[0]?.totalTimeMs ?? 0),
        updatedAt: now,
      })
      .where(eq(attempts.id, attempt.id));

    ok(res, {
      saved: true,
      revealMode: quiz.revealMode,
      // R-54: Hide correctness and answer key when reveal_mode is 'at_end'
      ...(quiz.revealMode === 'after_each'
        ? {
            isCorrect,
            pointsAwarded,
            correctAnswer: correctReveal,
          }
        : {}),
    });
  } catch (error) {
    console.error('Submit answer error:', error);
    fail(res, 'SUBMIT_ANSWER_FAILED', 'Gagal menyimpan jawaban.', 500);
  }
});

// Finalize self-paced attempt
router.post('/self-paced/finish', async (req: AuthRequest, res) => {
  const parsed = finishAttemptSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const [attempt] = await db
      .select()
      .from(attempts)
      .where(eq(attempts.id, parsed.data.attemptId))
      .limit(1);

    if (!attempt) {
      fail(res, 'NOT_FOUND', 'Percobaan tidak ditemukan.', 404);
      return;
    }

    const ownsAttempt =
      (req.user && attempt.userId === req.user.id) ||
      (req.guestSession && attempt.guestSessionId === req.guestSession.id);

    if (!ownsAttempt) {
      fail(res, 'FORBIDDEN', 'Akses percobaan ditolak.', 403);
      return;
    }

    if (attempt.status === 'finished') {
      ok(res, { attemptId: attempt.id, finished: true });
      return;
    }

    const agg = await db
      .select({
        totalScore: sql<number>`coalesce(sum(${answers.pointsAwarded}), 0)`,
        correctCount: sql<number>`coalesce(sum(${answers.isCorrect}), 0)`,
        totalTimeMs: sql<number>`coalesce(sum(${answers.responseMs}), 0)`,
      })
      .from(answers)
      .where(eq(answers.attemptId, attempt.id));

    const now = new Date().toISOString();
    await db
      .update(attempts)
      .set({
        status: 'finished',
        score: Number(agg[0]?.totalScore ?? 0),
        correctCount: Number(agg[0]?.correctCount ?? 0),
        totalTimeMs: Number(agg[0]?.totalTimeMs ?? 0),
        finishedAt: now,
        updatedAt: now,
      })
      .where(eq(attempts.id, attempt.id));

    ok(res, { attemptId: attempt.id, finished: true });
  } catch (error) {
    console.error('Finish attempt error:', error);
    fail(res, 'FINISH_ATTEMPT_FAILED', 'Gagal menyelesaikan kuis.', 500);
  }
});

// R-37: Permanent attempt history only for logged-in accounts
router.get('/history', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: attempts.id,
        quizId: attempts.quizId,
        quizTitle: quizzes.title,
        quizCode: quizzes.code,
        mode: attempts.mode,
        status: attempts.status,
        score: attempts.score,
        correctCount: attempts.correctCount,
        totalTimeMs: attempts.totalTimeMs,
        startedAt: attempts.startedAt,
        finishedAt: attempts.finishedAt,
        questionCount: sql<number>`(
          SELECT count(*) FROM questions q
          WHERE q.quiz_id = ${attempts.quizId}
            AND q.quiz_version = ${attempts.quizVersion}
        )`,
      })
      .from(attempts)
      .innerJoin(quizzes, eq(attempts.quizId, quizzes.id))
      .where(eq(attempts.userId, req.user!.id))
      .orderBy(desc(attempts.startedAt));

    ok(res, {
      attempts: rows.map((r) => ({
        ...r,
        questionCount: Number(r.questionCount),
      })),
    });
  } catch (error) {
    console.error('Play history error:', error);
    fail(res, 'HISTORY_FAILED', 'Gagal memuat riwayat bermain.', 500);
  }
});

export default router;
