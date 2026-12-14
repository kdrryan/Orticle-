import { sqliteTable, text, integer, uniqueIndex, index } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  username: text('username').notNull(),
  usernameLower: text('username_lower').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  email: text('email'),
  emailVerifiedAt: text('email_verified_at'),
  role: text('role', { enum: ['user', 'moderator'] }).notNull().default('user'),
  balanceOrtic: integer('balance_ortic').notNull().default(0),
  plan: text('plan').notNull().default('free'),
  bannedAt: text('banned_at'),
  banReason: text('ban_reason'),
  deletionRequestedAt: text('deletion_requested_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const authSessions = sqliteTable(
  'auth_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    lastSeenAt: text('last_seen_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    revokedAt: text('revoked_at'),
  },
  (table) => [
    index('idx_auth_sessions_user_id').on(table.userId),
    index('idx_auth_sessions_token_hash').on(table.tokenHash),
  ],
);

export const guestSessions = sqliteTable(
  'guest_sessions',
  {
    id: text('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    nickname: text('nickname').notNull(),
    balanceOrtic: integer('balance_ortic').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    lastSeenAt: text('last_seen_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    mergedIntoUserId: text('merged_into_user_id').references(() => users.id, { onDelete: 'set null' }),
  },
  (table) => [index('idx_guest_sessions_token_hash').on(table.tokenHash)],
);

export const consents = sqliteTable(
  'consents',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    guestSessionId: text('guest_session_id').references(() => guestSessions.id, { onDelete: 'set null' }),
    kind: text('kind').notNull(),
    documentVersion: text('document_version').notNull(),
    acceptedAt: text('accepted_at').notNull(),
    ipHash: text('ip_hash').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_consents_user_id').on(table.userId)],
);

export const emailTokens = sqliteTable(
  'email_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    purpose: text('purpose', { enum: ['verify_email', 'reset_password'] }).notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: text('expires_at').notNull(),
    usedAt: text('used_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_email_tokens_user_id').on(table.userId)],
);

export const quizzes = sqliteTable(
  'quizzes',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    visibility: text('visibility', { enum: ['private', 'public'] }).notNull().default('public'),
    isOfficial: integer('is_official').notNull().default(0),
    code: text('code').notNull().unique(),
    status: text('status', { enum: ['draft', 'published', 'archived', 'removed'] })
      .notNull()
      .default('draft'),
    version: integer('version').notNull().default(1),
    scoringMode: text('scoring_mode', { enum: ['flat', 'speed'] }).notNull().default('flat'),
    basePoints: integer('base_points').notNull().default(100),
    revealMode: text('reveal_mode', { enum: ['after_each', 'at_end'] }).notNull().default('after_each'),
    deadlineAt: text('deadline_at'),
    timeLimitMinutes: integer('time_limit_minutes'),
    coverUrl: text('cover_url'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    removedAt: text('removed_at'),
    removedBy: text('removed_by').references(() => users.id, { onDelete: 'set null' }),
  },
  (table) => [
    index('idx_quizzes_code').on(table.code),
    index('idx_quizzes_owner_id').on(table.ownerId),
    index('idx_quizzes_visibility_status').on(table.visibility, table.status),
  ],
);

export const questions = sqliteTable(
  'questions',
  {
    id: text('id').primaryKey(),
    quizId: text('quiz_id')
      .notNull()
      .references(() => quizzes.id, { onDelete: 'cascade' }),
    quizVersion: integer('quiz_version').notNull().default(1),
    position: integer('position').notNull(),
    type: text('type', { enum: ['multiple_choice', 'true_false', 'short_answer', 'image'] }).notNull(),
    prompt: text('prompt').notNull(),
    imageUrl: text('image_url'),
    timeLimitSeconds: integer('time_limit_seconds').notNull().default(30),
    pointsOverride: integer('points_override'),
    sourceRef: text('source_ref'),
    needsReview: integer('needs_review').notNull().default(0),
    retiredAt: text('retired_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_questions_quiz_version').on(table.quizId, table.quizVersion)],
);

export const questionOptions = sqliteTable(
  'question_options',
  {
    id: text('id').primaryKey(),
    questionId: text('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    label: text('label').notNull(),
    text: text('text').notNull(),
    isCorrect: integer('is_correct').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_question_options_question_id').on(table.questionId)],
);

export const answerKeys = sqliteTable('answer_keys', {
  id: text('id').primaryKey(),
  questionId: text('question_id')
    .notNull()
    .unique()
    .references(() => questions.id, { onDelete: 'cascade' }),
  acceptedAnswers: text('accepted_answers').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const quizVersions = sqliteTable(
  'quiz_versions',
  {
    id: text('id').primaryKey(),
    quizId: text('quiz_id')
      .notNull()
      .references(() => quizzes.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    snapshot: text('snapshot').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [uniqueIndex('idx_quiz_versions_unique').on(table.quizId, table.version)],
);

export const gameSessions = sqliteTable(
  'game_sessions',
  {
    id: text('id').primaryKey(),
    quizId: text('quiz_id')
      .notNull()
      .references(() => quizzes.id, { onDelete: 'cascade' }),
    quizVersion: integer('quiz_version').notNull(),
    hostId: text('host_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    joinCode: text('join_code').notNull().unique(),
    status: text('status', { enum: ['lobby', 'running', 'paused', 'ended'] })
      .notNull()
      .default('lobby'),
    currentQuestionIndex: integer('current_question_index').notNull().default(0),
    questionStartedAt: text('question_started_at'),
    pausedAt: text('paused_at'),
    pauseElapsedMs: integer('pause_elapsed_ms').notNull().default(0),
    hostLastSeenAt: text('host_last_seen_at').notNull(),
    startedAt: text('started_at'),
    endedAt: text('ended_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_game_sessions_join_code').on(table.joinCode),
    index('idx_game_sessions_quiz_id').on(table.quizId),
  ],
);

export const attempts = sqliteTable(
  'attempts',
  {
    id: text('id').primaryKey(),
    quizId: text('quiz_id')
      .notNull()
      .references(() => quizzes.id, { onDelete: 'cascade' }),
    quizVersion: integer('quiz_version').notNull(),
    gameSessionId: text('game_session_id').references(() => gameSessions.id, { onDelete: 'set null' }),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    guestSessionId: text('guest_session_id').references(() => guestSessions.id, { onDelete: 'set null' }),
    nickname: text('nickname').notNull(),
    mode: text('mode', { enum: ['live', 'self_paced'] }).notNull(),
    status: text('status', { enum: ['in_progress', 'finished', 'abandoned'] })
      .notNull()
      .default('in_progress'),
    score: integer('score').notNull().default(0),
    correctCount: integer('correct_count').notNull().default(0),
    totalTimeMs: integer('total_time_ms').notNull().default(0),
    joinOrder: integer('join_order').notNull().default(0),
    startedAt: text('started_at').notNull(),
    finishedAt: text('finished_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_attempts_quiz_id').on(table.quizId),
    index('idx_attempts_game_session_id').on(table.gameSessionId),
    index('idx_attempts_user_id').on(table.userId),
  ],
);

export const answers = sqliteTable(
  'answers',
  {
    id: text('id').primaryKey(),
    attemptId: text('attempt_id')
      .notNull()
      .references(() => attempts.id, { onDelete: 'cascade' }),
    questionId: text('question_id')
      .notNull()
      .references(() => questions.id, { onDelete: 'cascade' }),
    questionPosition: integer('question_position').notNull(),
    answerPayload: text('answer_payload').notNull(),
    isCorrect: integer('is_correct').notNull().default(0),
    pointsAwarded: integer('points_awarded').notNull().default(0),
    responseMs: integer('response_ms').notNull(),
    answeredAt: text('answered_at').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_answers_attempt_id').on(table.attemptId),
    uniqueIndex('idx_answers_attempt_question_unique').on(table.attemptId, table.questionId),
  ],
);

export const orticTransactions = sqliteTable(
  'ortic_transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    guestSessionId: text('guest_session_id').references(() => guestSessions.id, { onDelete: 'set null' }),
    amount: integer('amount').notNull(),
    reason: text('reason', {
      enum: ['quiz_complete', 'achievement', 'purchase', 'guest_transfer', 'refund'],
    }).notNull(),
    refType: text('ref_type'),
    refId: text('ref_id'),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_ortic_transactions_user_id').on(table.userId)],
);
