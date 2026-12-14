import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  ImageOff,
  PauseCircle,
  Play,
  Radio,
  Send,
  Square,
  UserX,
  Users,
} from 'lucide-react';
import { ApiRequestError, apiFetch, formatDurationMs } from '../lib/api';

interface LiveQuestionOption {
  id: string;
  position: number;
  label: string;
  text: string;
}

interface LiveQuestion {
  id: string;
  position: number;
  type: 'multiple_choice' | 'true_false' | 'short_answer' | 'image';
  prompt: string;
  imageUrl: string | null;
  timeLimitSeconds: number;
  options: LiveQuestionOption[];
}

interface LivePlayer {
  rank: number;
  attemptId: string;
  nickname: string;
  score: number;
  correctCount: number;
  totalTimeMs: number;
  joinOrder: number;
}

interface LiveRoomState {
  session: {
    id: string;
    quizId: string;
    joinCode: string;
    status: 'lobby' | 'running' | 'paused' | 'ended';
    currentQuestionIndex: number;
    totalQuestions: number;
    questionStartedAt: string | null;
    pausedAt: string | null;
    pauseElapsedMs: number;
    startedAt: string | null;
    endedAt: string | null;
  };
  quiz: {
    id: string;
    title: string;
    scoringMode: 'flat' | 'speed';
    basePoints: number;
    revealMode: 'after_each' | 'at_end';
  };
  currentQuestion: LiveQuestion | null;
  isQuestionRevealed: boolean;
  currentCorrectReveal: string | { id: string; label: string; text: string } | null;
  currentAnswerCount: number;
  players: LivePlayer[];
  isHost: boolean;
  myAttemptId: string | null;
  myAnsweredQuestionIds?: string[];
  joinUrl: string;
  qrDataUrl: string;
}

export function LiveSessionPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();

  const [room, setRoom] = useState<LiveRoomState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [kickedMessage, setKickedMessage] = useState<string | null>(null);

  const [answeredQuestionIds, setAnsweredQuestionIds] = useState<Set<string>>(new Set());
  const [shortInput, setShortInput] = useState('');
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [remainingSec, setRemainingSec] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);

  const fetchInitialState = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<LiveRoomState>(`/api/live/sessions/${sessionId}`);
      setRoom(data);
      if (data.myAnsweredQuestionIds) {
        setAnsweredQuestionIds(new Set(data.myAnsweredQuestionIds));
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Gagal memuat sesi live.');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void fetchInitialState();
  }, [fetchInitialState]);

  useEffect(() => {
    setShortInput('');
    setSelectedOptionId(null);
    setImgFailed(false);
  }, [room?.currentQuestion?.id]);

  useEffect(() => {
    if (!room || !room.currentQuestion || !room.session.questionStartedAt) {
      setRemainingSec(0);
      return;
    }

    const qLimit = room.currentQuestion.timeLimitSeconds;
    const updateTimer = () => {
      if (room.session.status === 'paused' && room.session.pausedAt) {
        const elapsedBeforePause = Math.floor(
          (Date.parse(room.session.pausedAt) - Date.parse(room.session.questionStartedAt!)) / 1000,
        );
        setRemainingSec(Math.max(0, qLimit - elapsedBeforePause));
        return;
      }
      if (room.session.status !== 'running') {
        setRemainingSec(0);
        return;
      }
      const elapsed = Math.floor(
        (Date.now() - Date.parse(room.session.questionStartedAt!)) / 1000,
      );
      setRemainingSec(Math.max(0, qLimit - elapsed));
    };

    updateTimer();
    const id = window.setInterval(updateTimer, 250);
    return () => window.clearInterval(id);
  }, [
    room?.session.status,
    room?.session.questionStartedAt,
    room?.session.pausedAt,
    room?.currentQuestion?.id,
    room?.currentQuestion?.timeLimitSeconds,
  ]);

  useEffect(() => {
    if (!sessionId || !room || kickedMessage) return;

    let unmounted = false;
    let attemptCount = 0;

    const connect = () => {
      if (unmounted) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const attemptQuery = room.myAttemptId ? `&attemptId=${encodeURIComponent(room.myAttemptId)}` : '';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/live?sessionId=${encodeURIComponent(sessionId)}${attemptQuery}`);
      wsRef.current = ws;

      ws.onopen = () => {
        attemptCount = 0;
        setWsConnected(true);
        if (pingIntervalRef.current) window.clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type: string;
            payload?: Record<string, unknown>;
          };

          if (msg.type === 'pong') return;

          if (msg.type === 'player:kicked') {
            setKickedMessage(
              String(msg.payload?.['message'] || 'Anda telah dikeluarkan dari lobi oleh host.'),
            );
            ws.close();
            return;
          }

          if (msg.type === 'answer:accepted' && msg.payload?.['questionId']) {
            const qId = String(msg.payload['questionId']);
            setAnsweredQuestionIds((prev) => new Set(prev).add(qId));
            return;
          }

          if (msg.type === 'answer:error' && msg.payload?.['message']) {
            setError(String(msg.payload['message']));
            return;
          }

          if (msg.payload && 'session' in msg.payload) {
            const snapshot = msg.payload as unknown as Omit<
              LiveRoomState,
              'isHost' | 'myAttemptId' | 'joinUrl' | 'qrDataUrl'
            >;
            setRoom((prev) =>
              prev
                ? {
                    ...prev,
                    ...snapshot,
                  }
                : null,
            );
          }
        } catch {
          // Ignore malformed WS payloads
        }
      };

      ws.onclose = (ev) => {
        setWsConnected(false);
        if (pingIntervalRef.current) {
          window.clearInterval(pingIntervalRef.current);
          pingIntervalRef.current = null;
        }
        if (unmounted || ev.code === 4001 || ev.code === 4003 || ev.code === 4004) {
          return;
        }
        attemptCount += 1;
        const delayMs = Math.min(8000, 1000 * Math.pow(1.5, attemptCount));
        reconnectTimerRef.current = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingIntervalRef.current) window.clearInterval(pingIntervalRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [sessionId, room?.myAttemptId, room?.isHost, kickedMessage]);

  function sendWsCommand(type: string, payload?: Record<string, unknown>) {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type, payload }));
    }
  }

  async function handleKick(attemptId: string) {
    if (!sessionId) return;
    try {
      await apiFetch(`/api/live/sessions/${sessionId}/kick`, {
        method: 'POST',
        body: JSON.stringify({ attemptId }),
      });
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Gagal mengeluarkan pemain.');
    }
  }

  async function handleCopyLink() {
    if (!room) return;
    await navigator.clipboard.writeText(room.joinUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handlePlayerOptionSubmit(optionId: string) {
    if (!room?.currentQuestion || answeredQuestionIds.has(room.currentQuestion.id)) return;
    setSelectedOptionId(optionId);
    sendWsCommand('player:submit_answer', {
      questionId: room.currentQuestion.id,
      selectedOptionId: optionId,
    });
  }

  function handlePlayerShortSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!room?.currentQuestion || answeredQuestionIds.has(room.currentQuestion.id)) return;
    sendWsCommand('player:submit_answer', {
      questionId: room.currentQuestion.id,
      shortAnswerText: shortInput.trim(),
    });
  }

  if (kickedMessage) {
    return (
      <div className="max-w-lg mx-auto px-4 py-14">
        <div className="bg-white border border-neutral-900 p-6 text-center space-y-4">
          <UserX className="w-8 h-8 text-red-600 mx-auto" />
          <h1 className="font-display text-xl font-bold text-neutral-950">Dikeluarkan dari Lobi</h1>
          <p className="text-sm text-neutral-600">{kickedMessage}</p>
          <button
            type="button"
            onClick={() => navigate('/gabung')}
            className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 text-sm font-bold cursor-pointer"
          >
            Kembali ke Halaman Gabung
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 text-sm text-neutral-600">
        Menghubungkan ke ruang sesi live...
      </div>
    );
  }

  if (error && !room) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12">
        <div className="p-6 bg-red-50 border border-neutral-900 text-sm text-red-900 space-y-3">
          <p>{error}</p>
          <Link to="/gabung" className="inline-block font-bold underline">
            Gabung ulang dengan kode
          </Link>
        </div>
      </div>
    );
  }

  if (!room) return null;

  const myPlayer = room.players.find((p) => p.attemptId === room.myAttemptId);
  const hasAnsweredCurrent = Boolean(
    room.currentQuestion && answeredQuestionIds.has(room.currentQuestion.id),
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Room Header Bar */}
      <div className="bg-white border border-neutral-900 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-neutral-600 flex flex-wrap items-center gap-2 tabular-nums">
            <span className="inline-flex items-center gap-1 font-bold text-[#FF5500]">
              <Radio className="w-3.5 h-3.5" />
              <span>{room.isHost ? 'Kontrol Host Live' : 'Peserta Sesi Live'}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>Kode {room.session.joinCode}</span>
            <span aria-hidden="true">·</span>
            <span>
              {room.session.status === 'lobby' && 'Menunggu di Lobi'}
              {room.session.status === 'running' && 'Sedang Berlangsung'}
              {room.session.status === 'paused' && 'Dijeda (Host Terputus)'}
              {room.session.status === 'ended' && 'Sesi Selesai'}
            </span>
            {!wsConnected && room.session.status !== 'ended' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 font-bold">Menyambungkan ulang...</span>
              </>
            )}
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-neutral-950 mt-1">
            {room.quiz.title}
          </h1>
        </div>

        <div className="flex items-center gap-3 text-sm tabular-nums">
          <div className="inline-flex items-center gap-1.5 text-neutral-800 font-semibold">
            <Users className="w-4 h-4 text-neutral-600" />
            <span>{room.players.length} peserta</span>
          </div>
          {room.session.status === 'running' && room.currentQuestion && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-neutral-900 bg-[#FF5500] font-mono font-bold text-white">
              <Clock className="w-4 h-4" />
              <span>{remainingSec} dtk</span>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-neutral-900 text-sm text-red-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* PAUSED STATE (R-33, R-34) */}
      {room.session.status === 'paused' && (
        <div className="bg-amber-50 border border-neutral-900 p-6 sm:p-8 text-center space-y-2">
          <PauseCircle className="w-10 h-10 text-amber-700 mx-auto" />
          <h2 className="font-display text-xl font-bold text-amber-950">Sesi Dijeda Sementara</h2>
          <p className="text-sm text-amber-900 max-w-lg mx-auto">
            Koneksi host terputus. Timer soal dihentikan sementara dan kuis akan otomatis dilanjutkan dari soal ke-{room.session.currentQuestionIndex + 1} apabila host terhubung kembali dalam 10 menit.
          </p>
        </div>
      )}

      {/* LOBBY STATE */}
      {room.session.status === 'lobby' && (
        <div className="grid lg:grid-cols-12 gap-6">
          {room.isHost && (
            <div className="lg:col-span-5 bg-[#FF5500] text-white border border-neutral-900 p-6 flex flex-col items-center text-center space-y-4">
              <span className="text-xs font-bold uppercase tracking-wider">
                Bagikan Kode atau QR ke Siswa
              </span>
              <img
                src={room.qrDataUrl}
                alt={`QR gabung sesi live ${room.session.joinCode}`}
                className="w-44 h-44 border border-neutral-900 p-2 bg-white"
              />
              <div className="font-mono text-3xl font-extrabold tracking-widest bg-neutral-950 text-white px-4 py-1.5 border border-neutral-900 tabular-nums">
                {room.session.joinCode}
              </div>
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-white text-neutral-950 border border-neutral-900 hover:bg-neutral-100 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copied ? 'Tautan Disalin' : 'Salin Tautan Gabung'}</span>
              </button>
              <button
                type="button"
                disabled={room.players.length === 0}
                onClick={() => sendWsCommand('host:start')}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 bg-neutral-950 hover:bg-neutral-800 disabled:opacity-50 text-white border border-neutral-900 text-sm font-bold cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Mulai Sesi Live</span>
              </button>
            </div>
          )}

          <div
            className={`${
              room.isHost ? 'lg:col-span-7' : 'lg:col-span-12'
            } bg-white border border-neutral-900 p-6 space-y-4`}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-neutral-950">
                Pemain di Lobi ({room.players.length})
              </h2>
              {!room.isHost && (
                <span className="text-xs font-semibold text-neutral-600">
                  Menunggu host memulai kuis...
                </span>
              )}
            </div>

            {room.players.length === 0 ? (
              <div className="py-10 text-center text-sm text-neutral-600 border border-dashed border-neutral-400">
                Belum ada peserta yang bergabung. Bagikan kode <span className="font-mono font-bold">{room.session.joinCode}</span> kepada siswa.
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2.5">
                {room.players.map((p) => (
                  <div
                    key={p.attemptId}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-white border border-neutral-900"
                  >
                    <span className="text-sm font-bold text-neutral-950 truncate">
                      {p.nickname}
                      {p.attemptId === room.myAttemptId ? ' (Anda)' : ''}
                    </span>
                    {room.isHost && (
                      <button
                        type="button"
                        onClick={() => void handleKick(p.attemptId)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-red-700 hover:text-red-900 cursor-pointer shrink-0"
                        title="Keluarkan dari lobi"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        <span>Keluarkan</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* RUNNING STATE */}
      {room.session.status === 'running' && room.currentQuestion && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-neutral-900 p-6 sm:p-8 space-y-6 shadow-[6px_6px_0_0_#111111]">
            <div className="flex items-center justify-between text-xs text-neutral-600 font-mono tabular-nums">
              <span>
                Soal {room.session.currentQuestionIndex + 1} / {room.session.totalQuestions}
              </span>
              <span>
                Terjawab: {room.currentAnswerCount} / {room.players.length}
              </span>
            </div>

            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-neutral-950 leading-snug">
              {room.currentQuestion.prompt}
            </h2>

            {room.currentQuestion.imageUrl && (
              <div className="overflow-hidden border border-neutral-900 bg-neutral-50">
                {!imgFailed ? (
                  <img
                    src={room.currentQuestion.imageUrl}
                    alt={`Gambar soal ${room.currentQuestion.position}`}
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full max-h-72 object-contain mx-auto"
                  />
                ) : (
                  <div className="py-10 flex flex-col items-center justify-center text-neutral-500 text-xs gap-2">
                    <ImageOff className="w-6 h-6" />
                    <span>Gambar soal tidak dapat dimuat</span>
                  </div>
                )}
              </div>
            )}

            {room.currentQuestion.type === 'short_answer' ? (
              room.isHost ? (
                <div className="p-4 bg-orange-50 border border-neutral-900 text-sm text-neutral-800">
                  Peserta sedang mengetik jawaban isian singkat pada perangkat masing-masing.
                </div>
              ) : (
                <form onSubmit={handlePlayerShortSubmit} className="space-y-3">
                  <input
                    type="text"
                    disabled={hasAnsweredCurrent || room.isQuestionRevealed}
                    value={shortInput}
                    onChange={(e) => setShortInput(e.target.value)}
                    placeholder="Ketik jawaban singkat Anda..."
                    className="w-full px-4 py-3 text-base bg-white border border-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#FF5500] disabled:opacity-70"
                  />
                  {!hasAnsweredCurrent && !room.isQuestionRevealed && (
                    <button
                      type="submit"
                      disabled={shortInput.trim().length === 0}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#E04800] disabled:opacity-50 text-white border border-neutral-900 text-sm font-bold cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      <span>Kirim Jawaban</span>
                    </button>
                  )}
                </form>
              )
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {room.currentQuestion.options.map((opt) => {
                  const isSelected = selectedOptionId === opt.id;
                  const isCorrectRevealed =
                    room.isQuestionRevealed &&
                    typeof room.currentCorrectReveal === 'object' &&
                    room.currentCorrectReveal?.id === opt.id;

                  let style =
                    'bg-white border-neutral-900 text-neutral-950 hover:bg-orange-50';
                  if (isCorrectRevealed) {
                    style = 'bg-emerald-50 border-emerald-700 text-emerald-950';
                  } else if (isSelected) {
                    style = 'bg-[#FF5500] border-neutral-900 text-white';
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={room.isHost || hasAnsweredCurrent || room.isQuestionRevealed}
                      onClick={() => handlePlayerOptionSubmit(opt.id)}
                      className={`text-left p-4 border flex items-start gap-3 transition-colors cursor-pointer disabled:cursor-default ${style}`}
                    >
                      <span className="font-mono text-xs font-bold px-2 py-1 bg-white border border-neutral-900 text-neutral-950 shrink-0">
                        {opt.label}
                      </span>
                      <span className="text-sm font-medium pt-0.5">{opt.text}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {!room.isHost && hasAnsweredCurrent && !room.isQuestionRevealed && (
              <div className="p-3.5 bg-orange-50 border border-neutral-900 text-sm text-neutral-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#FF5500] shrink-0" />
                <span>Jawaban terkirim. Menunggu host menutup soal untuk melihat pembahasan.</span>
              </div>
            )}

            {room.isQuestionRevealed && room.currentCorrectReveal && (
              <div className="p-4 bg-emerald-50 border border-neutral-900 text-sm text-emerald-950 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  Jawaban benar:{' '}
                  <span className="font-bold">
                    {typeof room.currentCorrectReveal === 'string'
                      ? room.currentCorrectReveal
                      : `${room.currentCorrectReveal.label}. ${room.currentCorrectReveal.text}`}
                  </span>
                </span>
              </div>
            )}

            {room.isHost && (
              <div className="pt-4 border-t border-neutral-200 flex flex-wrap items-center gap-3">
                {!room.isQuestionRevealed && (
                  <button
                    type="button"
                    onClick={() => sendWsCommand('host:reveal_question')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 border border-neutral-900 bg-white hover:bg-neutral-100 text-neutral-950 text-sm font-bold cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    <span>Tutup & Buka Jawaban</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => sendWsCommand('host:next_question')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 text-sm font-bold cursor-pointer"
                >
                  <span>
                    {room.session.currentQuestionIndex + 1 >= room.session.totalQuestions
                      ? 'Selesaikan Kuis'
                      : 'Soal Berikutnya'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => sendWsCommand('host:end_session')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-red-700 hover:bg-red-50 border border-neutral-900 text-sm font-bold cursor-pointer ml-auto"
                >
                  <Square className="w-4 h-4" />
                  <span>Akhiri Sesi</span>
                </button>
              </div>
            )}
          </div>

          <aside className="lg:col-span-4 bg-white border border-neutral-900 p-5 space-y-3 h-fit">
            <h3 className="font-display text-base font-extrabold text-neutral-950">Klasemen Sementara</h3>
            <div className="divide-y divide-neutral-200">
              {room.players.slice(0, 10).map((p) => (
                <div
                  key={p.attemptId}
                  className={`py-2.5 flex items-center justify-between gap-2 text-sm ${
                    p.attemptId === room.myAttemptId ? 'font-bold text-[#FF5500]' : 'text-neutral-900'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-xs text-neutral-500 w-5">{p.rank}.</span>
                    <span className="truncate">{p.nickname}</span>
                  </div>
                  <span className="font-mono font-bold tabular-nums shrink-0">{p.score}</span>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* ENDED STATE */}
      {room.session.status === 'ended' && (
        <div className="bg-white border border-neutral-900 p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-900 pb-5">
            <div>
              <h2 className="font-display text-2xl font-extrabold text-neutral-950">
                Sesi Live Selesai
              </h2>
              <p className="text-sm text-neutral-600 mt-0.5">
                Peringkat akhir disusun berdasarkan skor tertinggi, waktu tercepat, dan urutan masuk.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {myPlayer && (
                <Link
                  to={`/hasil/${myPlayer.attemptId}`}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 text-sm font-bold"
                >
                  <span>Rincian Jawaban Saya</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              )}
              {room.isHost && (
                <Link
                  to={`/kuis/${room.quiz.id}/hasil?sessionId=${encodeURIComponent(room.session.id)}`}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-neutral-950 hover:bg-neutral-800 text-white border border-neutral-900 text-sm font-bold"
                >
                  <BarChart3 className="w-4 h-4" />
                  <span>Rekap Lengkap & Ekspor PNG/PDF</span>
                </Link>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-neutral-100 text-neutral-700 text-xs uppercase border-y border-neutral-900">
                <tr>
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Pemain</th>
                  <th className="py-3 px-4">Benar</th>
                  <th className="py-3 px-4">Total Waktu</th>
                  <th className="py-3 px-4 text-right">Skor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {room.players.map((p) => (
                  <tr
                    key={p.attemptId}
                    className={p.attemptId === room.myAttemptId ? 'bg-orange-50 font-bold' : ''}
                  >
                    <td className="py-3 px-4 font-mono tabular-nums">{p.rank}</td>
                    <td className="py-3 px-4">
                      {p.nickname}
                      {p.attemptId === room.myAttemptId ? ' (Anda)' : ''}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums">
                      {p.correctCount} / {room.session.totalQuestions}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-neutral-600">
                      {formatDurationMs(p.totalTimeMs)}
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-right tabular-nums">
                      {p.score}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
