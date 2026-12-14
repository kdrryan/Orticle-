import crypto from 'crypto';
import { Router } from 'express';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PLACEHOLDERS } from '../../config/placeholders.ts';
import { db } from '../../db/index.ts';
import {
  answerKeys,
  attempts,
  questionOptions,
  questions,
  quizVersions,
  quizzes,
  users,
} from '../../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { generateJoinQrDataUrl, generateUniqueCode, getAppBaseUrl } from '../utils/code-gen.ts';
import { fail, failValidation, ok } from '../utils/response.ts';

const router = Router();

const optionInputSchema = z.object({
  id: z.string().optional(),
  label: z.string().trim().min(1).max(12),
  text: z.string().trim().min(1, 'Teks opsi tidak boleh kosong.').max(300),
  isCorrect: z.boolean(),
});

const questionInputSchema = z.object({
  id: z.string().optional(),
  type: z.enum(['multiple_choice', 'true_false', 'short_answer', 'image']),
  prompt: z.string().trim().min(1, 'Pertanyaan soal tidak boleh kosong.').max(1000),
  imageUrl: z.string().trim().max(300).nullable().optional(),
  timeLimitSeconds: z
    .number()
    .int()
    .min(5, 'Waktu minimal 5 detik.')
    .max(300, 'Waktu maksimal 300 detik.')
    .default(PLACEHOLDERS.DEFAULT_QUESTION_TIME_SECONDS),
  pointsOverride: z.number().int().min(10).max(1000).nullable().optional(),
  options: z.array(optionInputSchema).optional(),
  acceptedAnswers: z.array(z.string().trim().min(1).max(200)).optional(),
});

const createQuizSchema = z.object({
  title: z.string().trim().min(3, 'Judul kuis minimal 3 karakter.').max(140),
  description: z.string().trim().max(500).optional().default(''),
  visibility: z.enum(['private', 'public']).default('public'),
});

const updateQuizSchema = z.object({
  title: z.string().trim().min(1, 'Judul kuis wajib diisi.').max(140),
  description: z.string().trim().max(500).default(''),
  visibility: z.enum(['private', 'public']),
  scoringMode: z.enum(['flat', 'speed']),
  basePoints: z
    .number()
    .int()
    .min(PLACEHOLDERS.MIN_BASE_POINTS, `Poin dasar minimal ${PLACEHOLDERS.MIN_BASE_POINTS}.`)
    .max(PLACEHOLDERS.MAX_BASE_POINTS, `Poin dasar maksimal ${PLACEHOLDERS.MAX_BASE_POINTS}.`),
  revealMode: z.enum(['after_each', 'at_end']),
  deadlineAt: z.string().nullable().optional(),
  timeLimitMinutes: z.number().int().min(1).max(300).nullable().optional(),
  questions: z.array(questionInputSchema).max(100, 'Maksimal 100 soal per kuis.'),
});

function validateQuestionForPublish(q: z.infer<typeof questionInputSchema>, index: number): string | null {
  const num = index + 1;
  if (q.type === 'multiple_choice' || q.type === 'image') {
    if (q.type === 'image' && (!q.imageUrl || !q.imageUrl.startsWith('/api/uploads/'))) {
      return `Soal #${num}: Soal bergambar wajib memiliki gambar yang diunggah.`;
    }
    const opts = q.options ?? [];
    if (opts.length !== 4) {
      return `Soal #${num}: Pilihan ganda wajib memiliki tepat 4 opsi (A–D).`;
    }
    const correctCount = opts.filter((o) => o.isCorrect).length;
    if (correctCount !== 1) {
      return `Soal #${num}: Pilih tepat 1 jawaban benar.`;
    }
  } else if (q.type === 'true_false') {
    const opts = q.options ?? [];
    if (opts.length !== 2) {
      return `Soal #${num}: Soal Benar/Salah wajib memiliki 2 opsi.`;
    }
    const correctCount = opts.filter((o) => o.isCorrect).length;
    if (correctCount !== 1) {
      return `Soal #${num}: Pilih tepat 1 jawaban benar.`;
    }
  } else if (q.type === 'short_answer') {
    const accepted = (q.acceptedAnswers ?? []).map((a) => a.trim()).filter(Boolean);
    if (accepted.length < 1) {
      return `Soal #${num}: Jawaban singkat wajib memiliki minimal 1 variasi jawaban diterima.`;
    }
  }
  return null;
}

async function loadQuizFullForOwner(quizId: string) {
  const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, quizId)).limit(1);
  if (!quiz) return null;

  const questionRows = await db
    .select()
    .from(questions)
    .where(
      and(
        eq(questions.quizId, quiz.id),
        eq(questions.quizVersion, quiz.version),
        isNull(questions.retiredAt),
      ),
    )
    .orderBy(questions.position);

  const fullQuestions = [];
  for (const q of questionRows) {
    const opts = await db
      .select()
      .from(questionOptions)
      .where(eq(questionOptions.questionId, q.id))
      .orderBy(questionOptions.position);

    const [ak] = await db
      .select()
      .from(answerKeys)
      .where(eq(answerKeys.questionId, q.id))
      .limit(1);

    fullQuestions.push({
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      imageUrl: q.imageUrl,
      timeLimitSeconds: q.timeLimitSeconds,
      pointsOverride: q.pointsOverride,
      position: q.position,
      options: opts.map((o) => ({
        id: o.id,
        label: o.label,
        text: o.text,
        isCorrect: Boolean(o.isCorrect),
      })),
      acceptedAnswers: ak ? (JSON.parse(ak.acceptedAnswers) as string[]) : [],
    });
  }

  const finishedCountRow = await db
    .select({ count: sql<number>`count(*)` })
    .from(attempts)
    .where(and(eq(attempts.quizId, quiz.id), eq(attempts.status, 'finished')));

  const totalAttemptsRow = await db
    .select({ count: sql<number>`count(*)` })
    .from(attempts)
    .where(eq(attempts.quizId, quiz.id));

  return {
    ...quiz,
    isOfficial: Boolean(quiz.isOfficial),
    hasFinishedAttempts: Number(finishedCountRow[0]?.count ?? 0) > 0,
    hasAnyAttempts: Number(totalAttemptsRow[0]?.count ?? 0) > 0,
    questions: fullQuestions,
  };
}

// R-28, R-29: Public gallery (never includes private, draft, archived, removed, or banned owners)
router.get('/gallery', async (req, res) => {
  try {
    const search = String(req.query['q'] || '').trim().toLowerCase();
    const filter = String(req.query['filter'] || 'all');

    const rows = await db
      .select({
        id: quizzes.id,
        title: quizzes.title,
        description: quizzes.description,
        visibility: quizzes.visibility,
        isOfficial: quizzes.isOfficial,
        code: quizzes.code,
        scoringMode: quizzes.scoringMode,
        basePoints: quizzes.basePoints,
        revealMode: quizzes.revealMode,
        coverUrl: quizzes.coverUrl,
        createdAt: quizzes.createdAt,
        updatedAt: quizzes.updatedAt,
        ownerUsername: users.username,
        ownerBannedAt: users.bannedAt,
        questionCount: sql<number>`(
          SELECT count(*) FROM questions q
          WHERE q.quiz_id = ${quizzes.id}
            AND q.quiz_version = ${quizzes.version}
            AND q.retired_at IS NULL
        )`,
        attemptCount: sql<number>`(
          SELECT count(*) FROM attempts a
          WHERE a.quiz_id = ${quizzes.id}
            AND a.status = 'finished'
        )`,
      })
      .from(quizzes)
      .innerJoin(users, eq(quizzes.ownerId, users.id))
      .where(
        and(
          eq(quizzes.visibility, 'public'),
          eq(quizzes.status, 'published'),
          isNull(quizzes.removedAt),
          isNull(users.bannedAt),
        ),
      )
      .orderBy(desc(quizzes.isOfficial), desc(quizzes.updatedAt));

    const filtered = rows
      .filter((row) => {
        if (filter === 'official' && !row.isOfficial) return false;
        if (filter === 'community' && row.isOfficial) return false;
        if (!search) return true;
        return (
          row.title.toLowerCase().includes(search) ||
          row.description.toLowerCase().includes(search) ||
          row.ownerUsername.toLowerCase().includes(search)
        );
      })
      .map((row) => ({
        id: row.id,
        title: row.title,
        description: row.description,
        isOfficial: Boolean(row.isOfficial),
        code: row.code,
        scoringMode: row.scoringMode,
        basePoints: row.basePoints,
        revealMode: row.revealMode,
        coverUrl: row.coverUrl,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        ownerUsername: row.ownerUsername,
        questionCount: Number(row.questionCount),
        attemptCount: Number(row.attemptCount),
      }));

    ok(res, { quizzes: filtered });
  } catch (error) {
    console.error('Gallery error:', error);
    fail(res, 'GALLERY_FAILED', 'Gagal memuat galeri kuis.', 500);
  }
});

// List current user's own quizzes
router.get('/mine', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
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
        createdAt: quizzes.createdAt,
        updatedAt: quizzes.updatedAt,
        questionCount: sql<number>`(
          SELECT count(*) FROM questions q
          WHERE q.quiz_id = ${quizzes.id}
            AND q.quiz_version = ${quizzes.version}
            AND q.retired_at IS NULL
        )`,
        attemptCount: sql<number>`(
          SELECT count(*) FROM attempts a
          WHERE a.quiz_id = ${quizzes.id}
            AND a.status = 'finished'
        )`,
      })
      .from(quizzes)
      .where(and(eq(quizzes.ownerId, req.user!.id), isNull(quizzes.removedAt)))
      .orderBy(desc(quizzes.updatedAt));

    ok(res, {
      quizzes: rows.map((r) => ({
        ...r,
        isOfficial: Boolean(r.isOfficial),
        questionCount: Number(r.questionCount),
        attemptCount: Number(r.attemptCount),
      })),
    });
  } catch (error) {
    console.error('My quizzes error:', error);
    fail(res, 'LIST_QUIZZES_FAILED', 'Gagal memuat daftar kuis Anda.', 500);
  }
});

// Create new draft quiz
router.post('/', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createQuizSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const now = new Date().toISOString();
    const quizId = crypto.randomUUID();
    const code = await generateUniqueCode();
    const isPrivate = parsed.data.visibility === 'private';

    await db.insert(quizzes).values({
      id: quizId,
      ownerId: req.user!.id,
      title: parsed.data.title,
      description: parsed.data.description,
      visibility: parsed.data.visibility,
      isOfficial: 0,
      code,
      status: 'draft',
      version: 1,
      scoringMode: 'flat',
      basePoints: PLACEHOLDERS.DEFAULT_BASE_POINTS,
      revealMode: 'after_each',
      deadlineAt: isPrivate ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString() : null,
      timeLimitMinutes: isPrivate ? 30 : null,
      createdAt: now,
      updatedAt: now,
    });

    // Seed 1 starter question so editor opens immediately ready
    const starterQuestionId = crypto.randomUUID();
    await db.insert(questions).values({
      id: starterQuestionId,
      quizId,
      quizVersion: 1,
      position: 1,
      type: 'multiple_choice',
      prompt: '',
      timeLimitSeconds: PLACEHOLDERS.DEFAULT_QUESTION_TIME_SECONDS,
      needsReview: 0,
      createdAt: now,
      updatedAt: now,
    });

    const labels = ['A', 'B', 'C', 'D'];
    for (let i = 0; i < 4; i++) {
      await db.insert(questionOptions).values({
        id: crypto.randomUUID(),
        questionId: starterQuestionId,
        position: i + 1,
        label: labels[i],
        text: '',
        isCorrect: i === 0 ? 1 : 0,
        createdAt: now,
        updatedAt: now,
      });
    }

    const fullQuiz = await loadQuizFullForOwner(quizId);
    ok(res, { quiz: fullQuiz }, 201);
  } catch (error) {
    console.error('Create quiz error:', error);
    fail(res, 'CREATE_QUIZ_FAILED', 'Gagal membuat kuis baru.', 500);
  }
});

// Get public preview or owner detail
router.get('/:id/public', async (req: AuthRequest, res) => {
  try {
    const [quiz] = await db
      .select({
        id: quizzes.id,
        ownerId: quizzes.ownerId,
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
        coverUrl: quizzes.coverUrl,
        createdAt: quizzes.createdAt,
        updatedAt: quizzes.updatedAt,
        ownerUsername: users.username,
        ownerBannedAt: users.bannedAt,
      })
      .from(quizzes)
      .innerJoin(users, eq(quizzes.ownerId, users.id))
      .where(eq(quizzes.id, req.params.id))
      .limit(1);

    if (!quiz || quiz.status === 'removed' || quiz.ownerBannedAt) {
      fail(res, 'NOT_FOUND', 'Kuis tidak tersedia.', 404);
      return;
    }

    const isOwner = req.user?.id === quiz.ownerId || req.user?.role === 'moderator';
    if (!isOwner && (quiz.status !== 'published' || quiz.visibility === 'private')) {
      fail(res, 'FORBIDDEN', 'Kuis ini bersifat privat atau belum diterbitkan.', 403);
      return;
    }

    const questionCountRow = await db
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
      quiz: {
        ...quiz,
        isOfficial: Boolean(quiz.isOfficial),
        isOwner,
        questionCount: Number(questionCountRow[0]?.count ?? 0),
        joinUrl,
        qrDataUrl,
      },
    });
  } catch (error) {
    console.error('Public quiz detail error:', error);
    fail(res, 'QUIZ_DETAIL_FAILED', 'Gagal memuat detail kuis.', 500);
  }
});

// Get full quiz for editor (owner or moderator only)
router.get('/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const fullQuiz = await loadQuizFullForOwner(req.params.id);
    if (!fullQuiz || fullQuiz.status === 'removed') {
      fail(res, 'NOT_FOUND', 'Kuis tidak ditemukan.', 404);
      return;
    }

    if (fullQuiz.ownerId !== req.user!.id && req.user!.role !== 'moderator') {
      fail(res, 'FORBIDDEN', 'Anda tidak memiliki izin melihat editor kuis ini.', 403);
      return;
    }

    const joinUrl = `${getAppBaseUrl(req)}/gabung/${fullQuiz.code}`;
    const qrDataUrl = await generateJoinQrDataUrl(joinUrl);

    ok(res, { quiz: fullQuiz, joinUrl, qrDataUrl });
  } catch (error) {
    console.error('Get quiz error:', error);
    fail(res, 'GET_QUIZ_FAILED', 'Gagal memuat kuis.', 500);
  }
});

// R-21, R-22, R-28, R-30, R-47 & Invariant versioning
router.put('/:id', requireAuth, async (req: AuthRequest, res) => {
  const parsed = updateQuizSchema.safeParse(req.body);
  if (!parsed.success) {
    failValidation(res, parsed.error);
    return;
  }

  try {
    const existing = await loadQuizFullForOwner(req.params.id);
    if (!existing || existing.status === 'removed') {
      fail(res, 'NOT_FOUND', 'Kuis tidak ditemukan.', 404);
      return;
    }

    if (existing.ownerId !== req.user!.id) {
      fail(res, 'FORBIDDEN', 'Hanya pemilik kuis yang dapat menyunting kuis ini.', 403);
      return;
    }

    // R-28: Official quizzes cannot be edited or deleted by users
    if (existing.isOfficial) {
      fail(res, 'OFFICIAL_READONLY', 'Kuis official tidak dapat disunting.', 403);
      return;
    }

    // R-47: Scoring mode cannot be changed once finished attempts exist
    if (existing.hasFinishedAttempts && parsed.data.scoringMode !== existing.scoringMode) {
      fail(
        res,
        'SCORING_MODE_LOCKED',
        'Mode skor tidak bisa diubah setelah ada percobaan yang selesai.',
        400,
      );
      return;
    }

    const now = new Date().toISOString();
    let targetVersion = existing.version;

    // Invariant: Never delete/overwrite questions that already have answers/attempts; snapshot & bump version
    if (existing.hasAnyAttempts) {
      const snapshotPayload = JSON.stringify({
        title: existing.title,
        version: existing.version,
        scoringMode: existing.scoringMode,
        basePoints: existing.basePoints,
        questions: existing.questions,
      });

      await db
        .insert(quizVersions)
        .values({
          id: crypto.randomUUID(),
          quizId: existing.id,
          version: existing.version,
          snapshot: snapshotPayload,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing();

      await db
        .update(questions)
        .set({ retiredAt: now, updatedAt: now })
        .where(and(eq(questions.quizId, existing.id), eq(questions.quizVersion, existing.version)));

      targetVersion = existing.version + 1;
    } else {
      // Safe to replace draft questions of current unused version
      await db
        .delete(questions)
        .where(and(eq(questions.quizId, existing.id), eq(questions.quizVersion, existing.version)));
    }

    const isPrivate = parsed.data.visibility === 'private';
    await db
      .update(quizzes)
      .set({
        title: parsed.data.title,
        description: parsed.data.description,
        visibility: parsed.data.visibility,
        scoringMode: parsed.data.scoringMode,
        basePoints: parsed.data.basePoints,
        revealMode: parsed.data.revealMode,
        deadlineAt: isPrivate ? (parsed.data.deadlineAt ?? null) : null,
        timeLimitMinutes: isPrivate ? (parsed.data.timeLimitMinutes ?? null) : null,
        version: targetVersion,
        updatedAt: now,
      })
      .where(eq(quizzes.id, existing.id));

    for (let i = 0; i < parsed.data.questions.length; i++) {
      const q = parsed.data.questions[i];
      const qId = crypto.randomUUID();

      await db.insert(questions).values({
        id: qId,
        quizId: existing.id,
        quizVersion: targetVersion,
        position: i + 1,
        type: q.type,
        prompt: q.prompt,
        imageUrl: q.type === 'image' ? (q.imageUrl ?? null) : null,
        timeLimitSeconds: q.timeLimitSeconds,
        pointsOverride: q.pointsOverride ?? null,
        needsReview: 0,
        createdAt: now,
        updatedAt: now,
      });

      if (q.type === 'multiple_choice' || q.type === 'image') {
        const defaultLabels = ['A', 'B', 'C', 'D'];
        const opts = q.options ?? [];
        for (let j = 0; j < opts.length; j++) {
          const opt = opts[j];
          await db.insert(questionOptions).values({
            id: crypto.randomUUID(),
            questionId: qId,
            position: j + 1,
            label: defaultLabels[j] ?? opt.label,
            text: opt.text,
            isCorrect: opt.isCorrect ? 1 : 0,
            createdAt: now,
            updatedAt: now,
          });
        }
      } else if (q.type === 'true_false') {
        const opts = q.options ?? [
          { label: 'BENAR', text: 'Benar', isCorrect: true },
          { label: 'SALAH', text: 'Salah', isCorrect: false },
        ];
        for (let j = 0; j < opts.length; j++) {
          const opt = opts[j];
          await db.insert(questionOptions).values({
            id: crypto.randomUUID(),
            questionId: qId,
            position: j + 1,
            label: j === 0 ? 'BENAR' : 'SALAH',
            text: j === 0 ? 'Benar' : 'Salah',
            isCorrect: opt.isCorrect ? 1 : 0,
            createdAt: now,
            updatedAt: now,
          });
        }
      } else if (q.type === 'short_answer') {
        const accepted = (q.acceptedAnswers ?? []).map((s) => s.trim()).filter(Boolean);
        await db.insert(answerKeys).values({
          id: crypto.randomUUID(),
          questionId: qId,
          acceptedAnswers: JSON.stringify(accepted),
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    const updated = await loadQuizFullForOwner(existing.id);
    ok(res, { quiz: updated });
  } catch (error) {
    console.error('Update quiz error:', error);
    fail(res, 'UPDATE_QUIZ_FAILED', 'Gagal menyimpan perubahan kuis.', 500);
  }
});

// R-25, R-30, R-31, R-42..R-45: Validate and publish quiz
router.post('/:id/publish', requireAuth, async (req: AuthRequest, res) => {
  try {
    const fullQuiz = await loadQuizFullForOwner(req.params.id);
    if (!fullQuiz || fullQuiz.status === 'removed') {
      fail(res, 'NOT_FOUND', 'Kuis tidak ditemukan.', 404);
      return;
    }

    if (fullQuiz.ownerId !== req.user!.id) {
      fail(res, 'FORBIDDEN', 'Hanya pemilik yang dapat menerbitkan kuis ini.', 403);
      return;
    }

    if (fullQuiz.questions.length < 1) {
      fail(res, 'NO_QUESTIONS', 'Tambahkan minimal 1 soal sebelum menerbitkan kuis.', 400);
      return;
    }

    // R-30: Private quiz requires deadline and time limit
    if (fullQuiz.visibility === 'private') {
      if (!fullQuiz.deadlineAt || Number.isNaN(Date.parse(fullQuiz.deadlineAt))) {
        fail(res, 'PRIVATE_NEEDS_DEADLINE', 'Kuis private wajib memiliki tenggat waktu (deadline).', 400);
        return;
      }
      if (Date.parse(fullQuiz.deadlineAt) <= Date.now()) {
        fail(res, 'DEADLINE_IN_PAST', 'Deadline kuis private harus berada di masa mendatang.', 400);
        return;
      }
      if (!fullQuiz.timeLimitMinutes || fullQuiz.timeLimitMinutes < 1) {
        fail(res, 'PRIVATE_NEEDS_TIMELIMIT', 'Kuis private wajib memiliki batas waktu pengerjaan (menit).', 400);
        return;
      }
    }

    for (let i = 0; i < fullQuiz.questions.length; i++) {
      const validationMsg = validateQuestionForPublish(
        {
          ...fullQuiz.questions[i],
          pointsOverride: fullQuiz.questions[i].pointsOverride,
        },
        i,
      );
      if (validationMsg) {
        fail(res, 'INVALID_QUESTION', validationMsg, 400);
        return;
      }
    }

    const now = new Date().toISOString();
    await db
      .update(quizzes)
      .set({ status: 'published', updatedAt: now })
      .where(eq(quizzes.id, fullQuiz.id));

    const joinUrl = `${getAppBaseUrl(req)}/gabung/${fullQuiz.code}`;
    const qrDataUrl = await generateJoinQrDataUrl(joinUrl);

    ok(res, {
      published: true,
      code: fullQuiz.code,
      joinUrl,
      qrDataUrl,
    });
  } catch (error) {
    console.error('Publish quiz error:', error);
    fail(res, 'PUBLISH_FAILED', 'Gagal menerbitkan kuis.', 500);
  }
});

router.post('/:id/archive', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, req.params.id)).limit(1);
    if (!quiz) {
      fail(res, 'NOT_FOUND', 'Kuis tidak ditemukan.', 404);
      return;
    }
    if (quiz.ownerId !== req.user!.id) {
      fail(res, 'FORBIDDEN', 'Hanya pemilik yang dapat mengarsipkan kuis.', 403);
      return;
    }
    if (quiz.isOfficial) {
      fail(res, 'OFFICIAL_READONLY', 'Kuis official tidak dapat diarsipkan.', 403);
      return;
    }

    const now = new Date().toISOString();
    await db
      .update(quizzes)
      .set({ status: 'archived', updatedAt: now })
      .where(eq(quizzes.id, quiz.id));

    ok(res, { archived: true });
  } catch (error) {
    console.error('Archive quiz error:', error);
    fail(res, 'ARCHIVE_FAILED', 'Gagal mengarsipkan kuis.', 500);
  }
});

// R-26, R-27: Regenerate unique 6-char code and QR pointing to join URL
router.post('/:id/regenerate-code', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, req.params.id)).limit(1);
    if (!quiz) {
      fail(res, 'NOT_FOUND', 'Kuis tidak ditemukan.', 404);
      return;
    }
    if (quiz.ownerId !== req.user!.id) {
      fail(res, 'FORBIDDEN', 'Hanya pemilik yang dapat mengubah kode kuis.', 403);
      return;
    }
    if (quiz.isOfficial) {
      fail(res, 'OFFICIAL_READONLY', 'Kode kuis official tidak dapat diubah.', 403);
      return;
    }

    const newCode = await generateUniqueCode();
    const now = new Date().toISOString();
    await db
      .update(quizzes)
      .set({ code: newCode, updatedAt: now })
      .where(eq(quizzes.id, quiz.id));

    const joinUrl = `${getAppBaseUrl(req)}/gabung/${newCode}`;
    const qrDataUrl = await generateJoinQrDataUrl(joinUrl);

    ok(res, { code: newCode, joinUrl, qrDataUrl });
  } catch (error) {
    console.error('Regenerate code error:', error);
    fail(res, 'REGENERATE_CODE_FAILED', 'Gagal memperbarui kode kuis.', 500);
  }
});

router.delete('/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, req.params.id)).limit(1);
    if (!quiz) {
      fail(res, 'NOT_FOUND', 'Kuis tidak ditemukan.', 404);
      return;
    }
    if (quiz.ownerId !== req.user!.id) {
      fail(res, 'FORBIDDEN', 'Hanya pemilik yang dapat menghapus kuis.', 403);
      return;
    }
    if (quiz.isOfficial) {
      fail(res, 'OFFICIAL_READONLY', 'Kuis official tidak dapat dihapus.', 403);
      return;
    }

    const existingAttempts = await db
      .select({ id: attempts.id })
      .from(attempts)
      .where(eq(attempts.quizId, quiz.id))
      .limit(1);

    if (existingAttempts.length > 0) {
      const now = new Date().toISOString();
      await db
        .update(quizzes)
        .set({ status: 'archived', updatedAt: now })
        .where(eq(quizzes.id, quiz.id));
      ok(res, { archivedInsteadOfDelete: true });
      return;
    }

    await db.delete(quizzes).where(eq(quizzes.id, quiz.id));
    ok(res, { deleted: true });
  } catch (error) {
    console.error('Delete quiz error:', error);
    fail(res, 'DELETE_QUIZ_FAILED', 'Gagal menghapus kuis.', 500);
  }
});

export default router;
