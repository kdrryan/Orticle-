import { Router } from 'express';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  answerKeys,
  answers,
  attempts,
  questionOptions,
  questions,
  quizzes,
} from '../../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { fail, ok } from '../utils/response.ts';

const router = Router();

// R-53: Attempt result visible only to attempt owner, matching active guest session, quiz owner, or moderator
router.get('/attempt/:attemptId', async (req: AuthRequest, res) => {
  try {
    const [attempt] = await db
      .select()
      .from(attempts)
      .where(eq(attempts.id, req.params.attemptId))
      .limit(1);

    if (!attempt) {
      fail(res, 'NOT_FOUND', 'Hasil percobaan tidak ditemukan.', 404);
      return;
    }

    const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, attempt.quizId)).limit(1);
    if (!quiz) {
      fail(res, 'NOT_FOUND', 'Kuis tidak ditemukan.', 404);
      return;
    }

    const isQuizOwner = Boolean(req.user && quiz.ownerId === req.user.id);
    const isModerator = Boolean(req.user && req.user.role === 'moderator');
    const isAttemptUser = Boolean(req.user && attempt.userId === req.user.id);
    const isAttemptGuest = Boolean(req.guestSession && attempt.guestSessionId === req.guestSession.id);

    if (!isQuizOwner && !isModerator && !isAttemptUser && !isAttemptGuest) {
      fail(res, 'FORBIDDEN', 'Anda tidak memiliki izin melihat hasil percobaan ini.', 403);
      return;
    }

    const qRows = await db
      .select()
      .from(questions)
      .where(and(eq(questions.quizId, attempt.quizId), eq(questions.quizVersion, attempt.quizVersion)))
      .orderBy(asc(questions.position));

    const answerRows = await db
      .select()
      .from(answers)
      .where(eq(answers.attemptId, attempt.id));
    const answerByQuestion = new Map(answerRows.map((a) => [a.questionId, a]));

    const breakdown = [];
    for (const q of qRows) {
      const ans = answerByQuestion.get(q.id);
      let correctAnswerText = '';
      let userAnswerText = 'Tidak dijawab';

      if (q.type === 'short_answer') {
        const [ak] = await db
          .select()
          .from(answerKeys)
          .where(eq(answerKeys.questionId, q.id))
          .limit(1);
        const accepted = ak ? (JSON.parse(ak.acceptedAnswers) as string[]) : [];
        correctAnswerText = accepted.join(' / ');
        if (ans) {
          const payload = JSON.parse(ans.answerPayload) as { text?: string };
          userAnswerText = payload.text?.trim() || 'Tidak dijawab';
        }
      } else {
        const opts = await db
          .select()
          .from(questionOptions)
          .where(eq(questionOptions.questionId, q.id));
        const correctOpt = opts.find((o) => Boolean(o.isCorrect));
        if (correctOpt) {
          correctAnswerText = `${correctOpt.label}. ${correctOpt.text}`;
        }
        if (ans) {
          const payload = JSON.parse(ans.answerPayload) as { optionId?: string; label?: string };
          const chosen = opts.find((o) => o.id === payload.optionId);
          userAnswerText = chosen ? `${chosen.label}. ${chosen.text}` : 'Tidak dijawab';
        }
      }

      breakdown.push({
        questionId: q.id,
        position: q.position,
        type: q.type,
        prompt: q.prompt,
        userAnswerText,
        // R-54: Only reveal correct answers once attempt is finished (or owner/moderator)
        correctAnswerText:
          attempt.status === 'finished' || isQuizOwner || isModerator ? correctAnswerText : null,
        isCorrect: ans ? Boolean(ans.isCorrect) : false,
        pointsAwarded: ans ? ans.pointsAwarded : 0,
        responseMs: ans ? ans.responseMs : 0,
      });
    }

    ok(res, {
      attempt: {
        id: attempt.id,
        nickname: attempt.nickname,
        mode: attempt.mode,
        status: attempt.status,
        score: attempt.score,
        correctCount: attempt.correctCount,
        totalTimeMs: attempt.totalTimeMs,
        startedAt: attempt.startedAt,
        finishedAt: attempt.finishedAt,
        isGuest: !attempt.userId,
      },
      quiz: {
        id: quiz.id,
        title: quiz.title,
        code: quiz.code,
        visibility: quiz.visibility,
        scoringMode: quiz.scoringMode,
        basePoints: quiz.basePoints,
        questionCount: qRows.length,
        isOwner: isQuizOwner,
      },
      breakdown,
    });
  } catch (error) {
    console.error('Get attempt result error:', error);
    fail(res, 'RESULT_FAILED', 'Gagal memuat hasil percobaan.', 500);
  }
});

// R-50, R-51, R-53: Owner & Moderator analytics: leaderboard, per-question matrix, % accuracy
router.get('/quiz/:quizId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, req.params.quizId)).limit(1);
    if (!quiz) {
      fail(res, 'NOT_FOUND', 'Kuis tidak ditemukan.', 404);
      return;
    }

    if (quiz.ownerId !== req.user!.id && req.user!.role !== 'moderator') {
      fail(res, 'FORBIDDEN', 'Hanya pemilik kuis atau moderator yang dapat melihat rekap hasil.', 403);
      return;
    }

    const sessionIdFilter = typeof req.query['sessionId'] === 'string' ? req.query['sessionId'] : null;

    const attemptRows = await db
      .select()
      .from(attempts)
      .where(
        sessionIdFilter
          ? and(eq(attempts.quizId, quiz.id), eq(attempts.gameSessionId, sessionIdFilter))
          : eq(attempts.quizId, quiz.id),
      )
      // R-50: Score desc, faster totalTimeMs asc, joinOrder asc
      .orderBy(desc(attempts.score), asc(attempts.totalTimeMs), asc(attempts.joinOrder));

    const qRows = await db
      .select()
      .from(questions)
      .where(and(eq(questions.quizId, quiz.id), eq(questions.quizVersion, quiz.version)))
      .orderBy(asc(questions.position));

    const matrixRows = [];
    const questionCorrectTotals = new Map<string, { correct: number; answered: number }>();
    for (const q of qRows) {
      questionCorrectTotals.set(q.id, { correct: 0, answered: 0 });
    }

    for (let idx = 0; idx < attemptRows.length; idx++) {
      const att = attemptRows[idx];
      const ansList = await db
        .select()
        .from(answers)
        .where(eq(answers.attemptId, att.id));
      const ansMap = new Map(ansList.map((a) => [a.questionId, a]));

      const cells = qRows.map((q) => {
        const a = ansMap.get(q.id);
        const stat = questionCorrectTotals.get(q.id)!;
        if (a) {
          stat.answered += 1;
          if (a.isCorrect) stat.correct += 1;
        }
        return {
          questionId: q.id,
          position: q.position,
          answered: Boolean(a),
          isCorrect: a ? Boolean(a.isCorrect) : false,
          pointsAwarded: a ? a.pointsAwarded : 0,
          responseMs: a ? a.responseMs : 0,
        };
      });

      matrixRows.push({
        rank: idx + 1,
        attemptId: att.id,
        nickname: att.nickname,
        mode: att.mode,
        status: att.status,
        score: att.score,
        correctCount: att.correctCount,
        totalTimeMs: att.totalTimeMs,
        startedAt: att.startedAt,
        finishedAt: att.finishedAt,
        cells,
      });
    }

    const questionStats = qRows.map((q) => {
      const stat = questionCorrectTotals.get(q.id)!;
      const pct = attemptRows.length > 0 ? Math.round((stat.correct / attemptRows.length) * 100) : 0;
      return {
        questionId: q.id,
        position: q.position,
        prompt: q.prompt,
        type: q.type,
        correctCount: stat.correct,
        answeredCount: stat.answered,
        accuracyPercent: pct,
      };
    });

    ok(res, {
      quiz: {
        id: quiz.id,
        title: quiz.title,
        code: quiz.code,
        scoringMode: quiz.scoringMode,
        basePoints: quiz.basePoints,
        version: quiz.version,
      },
      totalAttempts: attemptRows.length,
      questions: questionStats,
      leaderboard: matrixRows,
    });
  } catch (error) {
    console.error('Quiz results error:', error);
    fail(res, 'QUIZ_RESULTS_FAILED', 'Gagal memuat rekap hasil kuis.', 500);
  }
});

export default router;
