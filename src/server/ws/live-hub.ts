import type { IncomingMessage } from 'http';
import type { Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { and, asc, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { PLACEHOLDERS } from '../../config/placeholders.ts';
import { db } from '../../db/index.ts';
import {
  answerKeys,
  answers,
  attempts,
  authSessions,
  gameSessions,
  guestSessions,
  questionOptions,
  questions,
  quizzes,
  users,
} from '../../db/schema.ts';
import {
  AUTH_COOKIE_NAME,
  GUEST_COOKIE_NAME,
  hashToken,
  parseCookies,
} from '../middleware/auth.ts';
import { calculateQuestionScore, normalizeShortAnswer } from '../utils/code-gen.ts';

interface LiveClient {
  ws: WebSocket;
  isHost: boolean;
  userId: string | null;
  guestSessionId: string | null;
  attemptId: string | null;
  nickname: string;
  isAlive: boolean;
}

interface RoomState {
  sessionId: string;
  clients: Set<LiveClient>;
  hostDisconnectTimer: NodeJS.Timeout | null;
  revealedQuestionIds: Set<string>;
}

const rooms = new Map<string, RoomState>();

function getOrCreateRoom(sessionId: string): RoomState {
  let room = rooms.get(sessionId);
  if (!room) {
    room = {
      sessionId,
      clients: new Set(),
      hostDisconnectTimer: null,
      revealedQuestionIds: new Set(),
    };
    rooms.set(sessionId, room);
  }
  return room;
}

export async function buildLiveRoomSnapshot(sessionId: string, revealOverride = false) {
  const [session] = await db
    .select()
    .from(gameSessions)
    .where(eq(gameSessions.id, sessionId))
    .limit(1);

  if (!session) return null;

  const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, session.quizId)).limit(1);
  if (!quiz) return null;

  const qRows = await db
    .select()
    .from(questions)
    .where(and(eq(questions.quizId, quiz.id), eq(questions.quizVersion, session.quizVersion)))
    .orderBy(asc(questions.position));

  const attemptRows = await db
    .select()
    .from(attempts)
    .where(eq(attempts.gameSessionId, session.id))
    .orderBy(desc(attempts.score), asc(attempts.totalTimeMs), asc(attempts.joinOrder));

  const currentQuestion = qRows[session.currentQuestionIndex] ?? null;
  let sanitizedCurrentQuestion = null;
  let currentAnswerCount = 0;
  let currentCorrectReveal: unknown = null;

  const room = rooms.get(sessionId);
  const isQuestionRevealed = Boolean(
    currentQuestion &&
      (revealOverride ||
        session.status === 'ended' ||
        room?.revealedQuestionIds.has(currentQuestion.id)),
  );

  if (currentQuestion) {
    const opts = await db
      .select()
      .from(questionOptions)
      .where(eq(questionOptions.questionId, currentQuestion.id))
      .orderBy(asc(questionOptions.position));

    sanitizedCurrentQuestion = {
      id: currentQuestion.id,
      position: currentQuestion.position,
      type: currentQuestion.type,
      prompt: currentQuestion.prompt,
      imageUrl: currentQuestion.imageUrl,
      timeLimitSeconds: currentQuestion.timeLimitSeconds,
      options: opts.map((o) => ({
        id: o.id,
        position: o.position,
        label: o.label,
        text: o.text,
      })),
    };

    const countRow = await db
      .select({ count: sql<number>`count(*)` })
      .from(answers)
      .innerJoin(attempts, eq(answers.attemptId, attempts.id))
      .where(and(eq(attempts.gameSessionId, session.id), eq(answers.questionId, currentQuestion.id)));
    currentAnswerCount = Number(countRow[0]?.count ?? 0);

    // R-54: Never send correct answer before question is closed/revealed
    if (isQuestionRevealed) {
      if (currentQuestion.type === 'short_answer') {
        const [ak] = await db
          .select()
          .from(answerKeys)
          .where(eq(answerKeys.questionId, currentQuestion.id))
          .limit(1);
        currentCorrectReveal = ak ? (JSON.parse(ak.acceptedAnswers) as string[])[0] ?? '' : '';
      } else {
        const correctOpt = opts.find((o) => Boolean(o.isCorrect));
        currentCorrectReveal = correctOpt
          ? { id: correctOpt.id, label: correctOpt.label, text: correctOpt.text }
          : null;
      }
    }
  }

  return {
    session: {
      id: session.id,
      quizId: session.quizId,
      joinCode: session.joinCode,
      status: session.status,
      currentQuestionIndex: session.currentQuestionIndex,
      totalQuestions: qRows.length,
      questionStartedAt: session.questionStartedAt,
      pausedAt: session.pausedAt,
      pauseElapsedMs: session.pauseElapsedMs,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
    },
    quiz: {
      id: quiz.id,
      title: quiz.title,
      scoringMode: quiz.scoringMode,
      basePoints: quiz.basePoints,
      revealMode: quiz.revealMode,
    },
    currentQuestion: sanitizedCurrentQuestion,
    isQuestionRevealed,
    currentCorrectReveal,
    currentAnswerCount,
    players: attemptRows
      .filter((a) => a.status !== 'abandoned')
      .map((a, index) => ({
        rank: index + 1,
        attemptId: a.id,
        nickname: a.nickname,
        score: a.score,
        correctCount: a.correctCount,
        totalTimeMs: a.totalTimeMs,
        joinOrder: a.joinOrder,
      })),
  };
}

export async function broadcastRoomState(sessionId: string, eventName = 'room:state'): Promise<void> {
  const room = rooms.get(sessionId);
  if (!room) return;
  const snapshot = await buildLiveRoomSnapshot(sessionId);
  if (!snapshot) return;

  const payload = JSON.stringify({ type: eventName, payload: snapshot });
  for (const client of room.clients) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

export function kickPlayerFromRoom(sessionId: string, attemptId: string): void {
  const room = rooms.get(sessionId);
  if (!room) return;
  for (const client of room.clients) {
    if (client.attemptId === attemptId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(
        JSON.stringify({
          type: 'player:kicked',
          payload: { message: 'Anda telah dikeluarkan dari lobi oleh host.' },
        }),
      );
      client.ws.close(4001, 'Kicked by host');
      room.clients.delete(client);
    }
  }
}

async function resolveClientIdentity(req: IncomingMessage): Promise<{
  userId: string | null;
  username: string | null;
  guestSessionId: string | null;
  guestNickname: string | null;
}> {
  const cookies = parseCookies(req.headers.cookie);
  const now = new Date().toISOString();

  let userId: string | null = null;
  let username: string | null = null;
  let guestSessionId: string | null = null;
  let guestNickname: string | null = null;

  const authToken = cookies[AUTH_COOKIE_NAME];
  if (authToken) {
    const rows = await db
      .select({ userId: users.id, username: users.username, bannedAt: users.bannedAt })
      .from(authSessions)
      .innerJoin(users, eq(authSessions.userId, users.id))
      .where(
        and(
          eq(authSessions.tokenHash, hashToken(authToken)),
          isNull(authSessions.revokedAt),
          gt(authSessions.expiresAt, now),
        ),
      )
      .limit(1);
    if (rows.length > 0 && !rows[0].bannedAt) {
      userId = rows[0].userId;
      username = rows[0].username;
    }
  }

  const guestToken = cookies[GUEST_COOKIE_NAME];
  if (guestToken) {
    const rows = await db
      .select()
      .from(guestSessions)
      .where(
        and(
          eq(guestSessions.tokenHash, hashToken(guestToken)),
          isNull(guestSessions.mergedIntoUserId),
          gt(guestSessions.expiresAt, now),
        ),
      )
      .limit(1);
    if (rows.length > 0) {
      guestSessionId = rows[0].id;
      guestNickname = rows[0].nickname;
    }
  }

  return { userId, username, guestSessionId, guestNickname };
}

async function handleHostConnected(room: RoomState, sessionId: string): Promise<void> {
  if (room.hostDisconnectTimer) {
    clearTimeout(room.hostDisconnectTimer);
    room.hostDisconnectTimer = null;
  }

  const [session] = await db
    .select()
    .from(gameSessions)
    .where(eq(gameSessions.id, sessionId))
    .limit(1);

  if (!session) return;
  const now = new Date().toISOString();

  // R-34: Host returned within 10 minutes -> resume from the exact same question
  if (session.status === 'paused' && session.pausedAt) {
    const pausedDurationMs = Math.max(0, Date.now() - Date.parse(session.pausedAt));
    const adjustedQuestionStart = session.questionStartedAt
      ? new Date(Date.parse(session.questionStartedAt) + pausedDurationMs).toISOString()
      : now;

    await db
      .update(gameSessions)
      .set({
        status: 'running',
        pausedAt: null,
        pauseElapsedMs: session.pauseElapsedMs + pausedDurationMs,
        questionStartedAt: adjustedQuestionStart,
        hostLastSeenAt: now,
        updatedAt: now,
      })
      .where(eq(gameSessions.id, sessionId));

    await broadcastRoomState(sessionId, 'session:resumed');
  } else {
    await db
      .update(gameSessions)
      .set({ hostLastSeenAt: now, updatedAt: now })
      .where(eq(gameSessions.id, sessionId));
  }
}

async function handleHostDisconnected(room: RoomState, sessionId: string): Promise<void> {
  const anyHostStillConnected = [...room.clients].some((c) => c.isHost && c.ws.readyState === WebSocket.OPEN);
  if (anyHostStillConnected) return;

  const [session] = await db
    .select()
    .from(gameSessions)
    .where(eq(gameSessions.id, sessionId))
    .limit(1);

  if (!session || session.status !== 'running') return;

  // R-33: Pause live session immediately at current question and freeze timer
  const now = new Date().toISOString();
  await db
    .update(gameSessions)
    .set({
      status: 'paused',
      pausedAt: now,
      updatedAt: now,
    })
    .where(eq(gameSessions.id, sessionId));

  await broadcastRoomState(sessionId, 'session:paused');

  // R-34: Auto-close session after 10 minutes if host does not return
  if (room.hostDisconnectTimer) {
    clearTimeout(room.hostDisconnectTimer);
  }
  room.hostDisconnectTimer = setTimeout(async () => {
    try {
      const [latest] = await db
        .select()
        .from(gameSessions)
        .where(eq(gameSessions.id, sessionId))
        .limit(1);

      if (latest && latest.status === 'paused') {
        const endNow = new Date().toISOString();
        await db
          .update(gameSessions)
          .set({ status: 'ended', endedAt: endNow, updatedAt: endNow })
          .where(eq(gameSessions.id, sessionId));

        await db
          .update(attempts)
          .set({ status: 'finished', finishedAt: endNow, updatedAt: endNow })
          .where(and(eq(attempts.gameSessionId, sessionId), eq(attempts.status, 'in_progress')));

        await broadcastRoomState(sessionId, 'session:ended');
      }
    } catch (err) {
      console.error('Host disconnect timeout error:', err);
    }
  }, PLACEHOLDERS.HOST_DISCONNECT_TIMEOUT_MS);
}

export function attachLiveWebSocketServer(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost');
    if (reqUrl.pathname !== '/ws/live') {
      // Do not destroy non-/ws/live upgrade paths (e.g. Vite)
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  // 30-second heartbeat across all connected clients
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room.clients) {
        if (!client.isAlive) {
          client.ws.terminate();
          room.clients.delete(client);
          if (client.isHost) {
            void handleHostDisconnected(room, room.sessionId);
          }
          continue;
        }
        client.isAlive = false;
        client.ws.ping();
      }
    }
  }, PLACEHOLDERS.WS_HEARTBEAT_INTERVAL_MS);

  wss.on('close', () => clearInterval(heartbeat));

  wss.on('connection', async (ws, request) => {
    try {
      const reqUrl = new URL(request.url || '/', 'http://localhost');
      const sessionId = reqUrl.searchParams.get('sessionId') || '';
      const attemptIdParam = reqUrl.searchParams.get('attemptId');

      const [session] = await db
        .select()
        .from(gameSessions)
        .where(eq(gameSessions.id, sessionId))
        .limit(1);

      if (!session) {
        ws.close(4004, 'Sesi live tidak ditemukan.');
        return;
      }

      const identity = await resolveClientIdentity(request);
      const isHost = Boolean(identity.userId && identity.userId === session.hostId);

      let playerAttemptId: string | null = null;
      let nickname = identity.username || identity.guestNickname || 'Pemain';

      if (!isHost) {
        if (attemptIdParam) {
          const [att] = await db
            .select()
            .from(attempts)
            .where(and(eq(attempts.id, attemptIdParam), eq(attempts.gameSessionId, session.id)))
            .limit(1);

          const ownsAtt =
            att &&
            att.status !== 'abandoned' &&
            ((identity.userId && att.userId === identity.userId) ||
              (identity.guestSessionId && att.guestSessionId === identity.guestSessionId));

          if (ownsAtt) {
            playerAttemptId = att.id;
            nickname = att.nickname;
          }
        }
      }

      if (!isHost && !playerAttemptId) {
        ws.close(4003, 'Autentikasi sesi pemain diperlukan.');
        return;
      }

      const room = getOrCreateRoom(sessionId);
      const client: LiveClient = {
        ws,
        isHost,
        userId: identity.userId,
        guestSessionId: identity.guestSessionId,
        attemptId: playerAttemptId,
        nickname,
        isAlive: true,
      };
      room.clients.add(client);

      if (isHost) {
        await handleHostConnected(room, sessionId);
      }

      // Send initial room state immediately on connect/reconnect
      const initialSnapshot = await buildLiveRoomSnapshot(sessionId);
      if (initialSnapshot && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'room:state', payload: initialSnapshot }));
      }

      ws.on('pong', () => {
        client.isAlive = true;
      });

      ws.on('message', async (rawData) => {
        try {
          const msg = JSON.parse(String(rawData)) as { type?: string; payload?: Record<string, unknown> };
          if (!msg.type) return;

          if (msg.type === 'ping') {
            client.isAlive = true;
            ws.send(JSON.stringify({ type: 'pong' }));
            return;
          }

          const [latestSession] = await db
            .select()
            .from(gameSessions)
            .where(eq(gameSessions.id, sessionId))
            .limit(1);
          if (!latestSession) return;

          const now = new Date().toISOString();

          // Host-only controls
          if (client.isHost) {
            await db
              .update(gameSessions)
              .set({ hostLastSeenAt: now, updatedAt: now })
              .where(eq(gameSessions.id, sessionId));

            if (msg.type === 'host:start' && latestSession.status === 'lobby') {
              await db
                .update(gameSessions)
                .set({
                  status: 'running',
                  currentQuestionIndex: 0,
                  startedAt: now,
                  questionStartedAt: now,
                  pausedAt: null,
                  pauseElapsedMs: 0,
                  updatedAt: now,
                })
                .where(eq(gameSessions.id, sessionId));
              await broadcastRoomState(sessionId, 'session:started');
              return;
            }

            if (msg.type === 'host:reveal_question' && latestSession.status === 'running') {
              const qRows = await db
                .select()
                .from(questions)
                .where(
                  and(
                    eq(questions.quizId, latestSession.quizId),
                    eq(questions.quizVersion, latestSession.quizVersion),
                  ),
                )
                .orderBy(asc(questions.position));
              const currentQ = qRows[latestSession.currentQuestionIndex];
              if (currentQ) {
                room.revealedQuestionIds.add(currentQ.id);
                await broadcastRoomState(sessionId, 'question:revealed');
              }
              return;
            }

            if (msg.type === 'host:next_question' && latestSession.status === 'running') {
              const qRows = await db
                .select()
                .from(questions)
                .where(
                  and(
                    eq(questions.quizId, latestSession.quizId),
                    eq(questions.quizVersion, latestSession.quizVersion),
                  ),
                )
                .orderBy(asc(questions.position));

              const nextIndex = latestSession.currentQuestionIndex + 1;
              if (nextIndex >= qRows.length) {
                await db
                  .update(gameSessions)
                  .set({ status: 'ended', endedAt: now, updatedAt: now })
                  .where(eq(gameSessions.id, sessionId));

                await db
                  .update(attempts)
                  .set({ status: 'finished', finishedAt: now, updatedAt: now })
                  .where(
                    and(eq(attempts.gameSessionId, sessionId), eq(attempts.status, 'in_progress')),
                  );

                await broadcastRoomState(sessionId, 'session:ended');
              } else {
                await db
                  .update(gameSessions)
                  .set({
                    currentQuestionIndex: nextIndex,
                    questionStartedAt: now,
                    updatedAt: now,
                  })
                  .where(eq(gameSessions.id, sessionId));
                await broadcastRoomState(sessionId, 'question:changed');
              }
              return;
            }

            if (msg.type === 'host:end_session' && latestSession.status !== 'ended') {
              await db
                .update(gameSessions)
                .set({ status: 'ended', endedAt: now, updatedAt: now })
                .where(eq(gameSessions.id, sessionId));

              await db
                .update(attempts)
                .set({ status: 'finished', finishedAt: now, updatedAt: now })
                .where(and(eq(attempts.gameSessionId, sessionId), eq(attempts.status, 'in_progress')));

              await broadcastRoomState(sessionId, 'session:ended');
              return;
            }
          }

          // Player live answer submission
          if (msg.type === 'player:submit_answer' && client.attemptId && latestSession.status === 'running') {
            const payloadData = msg.payload ?? {};
            const questionId = typeof payloadData['questionId'] === 'string' ? payloadData['questionId'] : '';
            const selectedOptionId =
              typeof payloadData['selectedOptionId'] === 'string' ? payloadData['selectedOptionId'] : undefined;
            const shortAnswerText =
              typeof payloadData['shortAnswerText'] === 'string' ? payloadData['shortAnswerText'] : undefined;

            const qRows = await db
              .select()
              .from(questions)
              .where(
                and(
                  eq(questions.quizId, latestSession.quizId),
                  eq(questions.quizVersion, latestSession.quizVersion),
                ),
              )
              .orderBy(asc(questions.position));
            const currentQ = qRows[latestSession.currentQuestionIndex];
            if (!currentQ || currentQ.id !== questionId || room.revealedQuestionIds.has(currentQ.id)) {
              ws.send(
                JSON.stringify({
                  type: 'answer:error',
                  payload: { message: 'Soal sudah ditutup atau tidak aktif.' },
                }),
              );
              return;
            }

            const [quiz] = await db
              .select()
              .from(quizzes)
              .where(eq(quizzes.id, latestSession.quizId))
              .limit(1);
            if (!quiz) return;

            let isCorrect = false;
            let storedPayload: Record<string, unknown> = {};

            if (currentQ.type === 'short_answer') {
              const userText = shortAnswerText ?? '';
              storedPayload = { text: userText };
              const norm = normalizeShortAnswer(userText);
              const [ak] = await db
                .select()
                .from(answerKeys)
                .where(eq(answerKeys.questionId, currentQ.id))
                .limit(1);
              const accepted = ak ? (JSON.parse(ak.acceptedAnswers) as string[]) : [];
              isCorrect =
                norm.length > 0 && accepted.some((c) => normalizeShortAnswer(c) === norm);
            } else {
              const opts = await db
                .select()
                .from(questionOptions)
                .where(eq(questionOptions.questionId, currentQ.id));
              const chosen = opts.find((o) => o.id === selectedOptionId);
              storedPayload = {
                optionId: chosen?.id ?? null,
                label: chosen?.label ?? null,
              };
              isCorrect = Boolean(chosen && chosen.isCorrect);
            }

            const startedMs = latestSession.questionStartedAt
              ? Date.parse(latestSession.questionStartedAt)
              : Date.now();
            const maxMs = currentQ.timeLimitSeconds * 1000;
            const responseMs = Math.max(100, Math.min(maxMs, Date.now() - startedMs));

            const pointsAwarded = calculateQuestionScore({
              isCorrect,
              scoringMode: quiz.scoringMode,
              basePoints: quiz.basePoints,
              pointsOverride: currentQ.pointsOverride,
              timeLimitSeconds: currentQ.timeLimitSeconds,
              responseMs,
            });

            try {
              await db.insert(answers).values({
                id: crypto.randomUUID(),
                attemptId: client.attemptId,
                questionId: currentQ.id,
                questionPosition: currentQ.position,
                answerPayload: JSON.stringify(storedPayload),
                isCorrect: isCorrect ? 1 : 0,
                pointsAwarded,
                responseMs,
                answeredAt: now,
                createdAt: now,
                updatedAt: now,
              });
            } catch (insertErr) {
              if (String(insertErr).includes('UNIQUE')) {
                ws.send(
                  JSON.stringify({
                    type: 'answer:error',
                    payload: { message: 'Jawaban untuk soal ini sudah terkirim.' },
                  }),
                );
                return;
              }
              throw insertErr;
            }

            const agg = await db
              .select({
                totalScore: sql<number>`coalesce(sum(${answers.pointsAwarded}), 0)`,
                correctCount: sql<number>`coalesce(sum(${answers.isCorrect}), 0)`,
                totalTimeMs: sql<number>`coalesce(sum(${answers.responseMs}), 0)`,
              })
              .from(answers)
              .where(eq(answers.attemptId, client.attemptId));

            await db
              .update(attempts)
              .set({
                score: Number(agg[0]?.totalScore ?? 0),
                correctCount: Number(agg[0]?.correctCount ?? 0),
                totalTimeMs: Number(agg[0]?.totalTimeMs ?? 0),
                updatedAt: now,
              })
              .where(eq(attempts.id, client.attemptId));

            // R-54: Confirm receipt without leaking correct answer before question is closed
            ws.send(
              JSON.stringify({
                type: 'answer:accepted',
                payload: { questionId: currentQ.id },
              }),
            );

            await broadcastRoomState(sessionId, 'room:state');
          }
        } catch (msgErr) {
          console.error('WS message handling error:', msgErr);
        }
      });

      ws.on('close', () => {
        room.clients.delete(client);
        if (client.isHost) {
          void handleHostDisconnected(room, sessionId);
        }
      });
    } catch (connErr) {
      console.error('WS connection error:', connErr);
      ws.close(1011, 'Internal server error');
    }
  });
}
