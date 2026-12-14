import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ImageOff,
  Send,
  XCircle,
} from 'lucide-react';
import { ApiRequestError, apiFetch } from '../lib/api';

interface PlayOption {
  id: string;
  position: number;
  label: string;
  text: string;
}

interface PlayQuestion {
  id: string;
  position: number;
  type: 'multiple_choice' | 'true_false' | 'short_answer' | 'image';
  prompt: string;
  imageUrl: string | null;
  timeLimitSeconds: number;
  options: PlayOption[];
}

interface AnsweredRecord {
  questionId: string;
  payload: { optionId?: string; label?: string; text?: string };
  isCorrect?: boolean;
  pointsAwarded?: number;
}

interface SelfPacedState {
  attempt: {
    id: string;
    status: 'in_progress' | 'finished' | 'abandoned';
    score: number;
    correctCount: number;
    totalTimeMs: number;
    startedAt: string;
    nickname: string;
  };
  quiz: {
    id: string;
    title: string;
    scoringMode: 'flat' | 'speed';
    basePoints: number;
    revealMode: 'after_each' | 'at_end';
    timeLimitMinutes: number | null;
    deadlineAt: string | null;
  };
  questions: PlayQuestion[];
  answeredQuestions: AnsweredRecord[];
}

interface AnswerFeedback {
  saved: boolean;
  revealMode: 'after_each' | 'at_end';
  isCorrect?: boolean;
  pointsAwarded?: number;
  correctAnswer?: string | { id: string; label: string; text: string } | null;
}

function formatSecondsTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function PlaySelfPacedPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const navigate = useNavigate();

  const [state, setState] = useState<SelfPacedState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);

  const [shortInput, setShortInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [feedback, setFeedback] = useState<AnswerFeedback | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const [questionRemainingSec, setQuestionRemainingSec] = useState<number>(30);
  const [quizRemainingSec, setQuizRemainingSec] = useState<number | null>(null);
  const questionActivatedAtRef = useRef<number>(Date.now());
  const autoExpiredQuestionRef = useRef<string | null>(null);
  const autoFinishedAttemptRef = useRef(false);

  const loadState = useCallback(async () => {
    if (!attemptId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<SelfPacedState>(`/api/play/self-paced/${attemptId}`);
      if (data.attempt.status === 'finished') {
        navigate(`/hasil/${attemptId}`, { replace: true });
        return;
      }
      setState(data);
      const answeredIds = new Set(data.answeredQuestions.map((a) => a.questionId));
      const firstUnanswered = data.questions.findIndex((q) => !answeredIds.has(q.id));
      const startIndex = firstUnanswered >= 0 ? firstUnanswered : Math.max(0, data.questions.length - 1);
      setCurrentIdx(startIndex);
      if (data.questions[startIndex]) {
        setQuestionRemainingSec(data.questions[startIndex].timeLimitSeconds);
        questionActivatedAtRef.current = Date.now();
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Gagal memuat sesi bermain.');
    } finally {
      setLoading(false);
    }
  }, [attemptId, navigate]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const activeQuestion = state?.questions[currentIdx] ?? null;
  const existingAnswerForActive = state?.answeredQuestions.find(
    (a) => a.questionId === activeQuestion?.id,
  );

  useEffect(() => {
    if (!activeQuestion) return;
    setImgFailed(false);
    setShortInput('');
    setQuestionRemainingSec(activeQuestion.timeLimitSeconds);
    questionActivatedAtRef.current = Date.now();
    autoExpiredQuestionRef.current = null;
  }, [activeQuestion?.id]);

  const handleFinish = useCallback(async () => {
    if (!attemptId || finishing) return;
    setFinishing(true);
    try {
      await apiFetch('/api/play/self-paced/finish', {
        method: 'POST',
        body: JSON.stringify({ attemptId }),
      });
      navigate(`/hasil/${attemptId}`);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Gagal menyelesaikan kuis.');
      setFinishing(false);
    }
  }, [attemptId, finishing, navigate]);

  const submitAnswer = useCallback(
    async (opts: { selectedOptionId?: string; shortAnswerText?: string }) => {
      if (!attemptId || !activeQuestion || !state || submitting || existingAnswerForActive) {
        return;
      }
      setSubmitting(true);
      setError(null);

      const responseMs = Math.max(100, Date.now() - questionActivatedAtRef.current);
      try {
        const res = await apiFetch<AnswerFeedback>('/api/play/self-paced/answer', {
          method: 'POST',
          body: JSON.stringify({
            attemptId,
            questionId: activeQuestion.id,
            selectedOptionId: opts.selectedOptionId,
            shortAnswerText: opts.shortAnswerText,
            responseMs,
          }),
        });

        setState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            answeredQuestions: [
              ...prev.answeredQuestions,
              {
                questionId: activeQuestion.id,
                payload: {
                  optionId: opts.selectedOptionId,
                  text: opts.shortAnswerText,
                },
                isCorrect: res.isCorrect,
                pointsAwarded: res.pointsAwarded,
              },
            ],
          };
        });
        setFeedback(res);
      } catch (err) {
        setError(err instanceof ApiRequestError ? err.message : 'Gagal menyimpan jawaban.');
      } finally {
        setSubmitting(false);
      }
    },
    [attemptId, activeQuestion, existingAnswerForActive, state, submitting],
  );

  useEffect(() => {
    if (!state || !activeQuestion) return;

    const timer = setInterval(() => {
      if (state.quiz.timeLimitMinutes) {
        const deadlineMs =
          Date.parse(state.attempt.startedAt) + state.quiz.timeLimitMinutes * 60 * 1000;
        const leftSec = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
        setQuizRemainingSec(leftSec);
        if (leftSec === 0 && !autoFinishedAttemptRef.current) {
          autoFinishedAttemptRef.current = true;
          void handleFinish();
          return;
        }
      }

      if (!existingAnswerForActive && !feedback) {
        const elapsed = Math.floor((Date.now() - questionActivatedAtRef.current) / 1000);
        const rem = Math.max(0, activeQuestion.timeLimitSeconds - elapsed);
        setQuestionRemainingSec(rem);
        if (rem === 0 && autoExpiredQuestionRef.current !== activeQuestion.id) {
          autoExpiredQuestionRef.current = activeQuestion.id;
          void submitAnswer(
            activeQuestion.type === 'short_answer'
              ? { shortAnswerText: shortInput.trim() }
              : { selectedOptionId: undefined },
          );
        }
      }
    }, 250);

    return () => clearInterval(timer);
  }, [
    state,
    activeQuestion,
    existingAnswerForActive,
    feedback,
    shortInput,
    submitAnswer,
    handleFinish,
  ]);

  function handleNextOrFinish() {
    if (!state) return;
    setFeedback(null);
    if (currentIdx + 1 < state.questions.length) {
      setCurrentIdx((idx) => idx + 1);
    } else {
      void handleFinish();
    }
  }

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-sm text-neutral-600">
        Mempersiapkan soal kuis...
      </div>
    );
  }

  if (error && !state) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12">
        <div className="p-6 bg-red-50 border border-neutral-900 text-sm text-red-900">
          {error}
        </div>
      </div>
    );
  }

  if (!state || !activeQuestion) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12 text-sm text-neutral-600">
        Kuis tidak memiliki soal aktif.
      </div>
    );
  }

  const isAnswered = Boolean(existingAnswerForActive || feedback);
  const effectiveFeedback: AnswerFeedback | null =
    feedback ??
    (existingAnswerForActive
      ? {
          saved: true,
          revealMode: state.quiz.revealMode,
          isCorrect: existingAnswerForActive.isCorrect,
          pointsAwarded: existingAnswerForActive.pointsAwarded,
        }
      : null);

  const isLastQuestion = currentIdx + 1 >= state.questions.length;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Top Quiz Progress & Timers */}
      <div className="bg-white border border-neutral-900 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-neutral-600">
            {state.quiz.title} · {state.attempt.nickname}
          </p>
          <p className="font-mono text-sm font-bold text-neutral-950 tabular-nums">
            Soal {currentIdx + 1} dari {state.questions.length}
          </p>
        </div>

        <div className="flex items-center gap-4 text-sm font-mono tabular-nums">
          {quizRemainingSec !== null && (
            <div className="flex items-center gap-1.5 text-neutral-700" title="Sisa waktu keseluruhan">
              <span>Total:</span>
              <span className="font-bold text-neutral-950">
                {formatSecondsTimer(quizRemainingSec)}
              </span>
            </div>
          )}
          <div
            className={`flex items-center gap-1.5 px-3 py-1.5 border border-neutral-900 font-bold ${
              questionRemainingSec <= 5 && !isAnswered
                ? 'bg-red-50 text-red-900'
                : 'bg-[#FF5500] text-white'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>{formatSecondsTimer(questionRemainingSec)}</span>
          </div>
        </div>
      </div>

      {/* Progress bar */}
      <div className="w-full h-2 bg-white border border-neutral-900 overflow-hidden">
        <div
          className="h-full bg-[#FF5500] transition-all duration-300"
          style={{ width: `${((currentIdx + 1) / state.questions.length) * 100}%` }}
        />
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-neutral-900 text-sm text-red-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Question Card */}
      <div className="bg-white border border-neutral-900 p-6 sm:p-8 space-y-6 shadow-[6px_6px_0_0_#111111]">
        <div className="text-xs font-bold text-[#FF5500]">
          {activeQuestion.type === 'multiple_choice' && 'Pilihan Ganda'}
          {activeQuestion.type === 'true_false' && 'Benar / Salah'}
          {activeQuestion.type === 'short_answer' && 'Isian Singkat'}
          {activeQuestion.type === 'image' && 'Soal Gambar'}
        </div>

        <h2 className="font-display text-xl sm:text-2xl font-extrabold text-neutral-950 leading-snug">
          {activeQuestion.prompt}
        </h2>

        {activeQuestion.imageUrl && (
          <div className="overflow-hidden border border-neutral-900 bg-neutral-50">
            {!imgFailed ? (
              <img
                src={activeQuestion.imageUrl}
                alt={`Ilustrasi soal ${activeQuestion.position}`}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full max-h-80 object-contain mx-auto"
              />
            ) : (
              <div className="py-12 flex flex-col items-center justify-center text-neutral-500 text-xs gap-2">
                <ImageOff className="w-6 h-6" />
                <span>Gambar soal tidak dapat dimuat</span>
              </div>
            )}
          </div>
        )}

        {/* Answer Controls */}
        {activeQuestion.type === 'short_answer' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitAnswer({ shortAnswerText: shortInput.trim() });
            }}
            className="space-y-3"
          >
            <input
              type="text"
              disabled={isAnswered || submitting}
              value={
                isAnswered
                  ? existingAnswerForActive?.payload?.text || shortInput
                  : shortInput
              }
              onChange={(e) => setShortInput(e.target.value)}
              placeholder="Ketik jawaban singkat Anda di sini..."
              className="w-full px-4 py-3 text-base bg-white border border-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#FF5500] disabled:opacity-70"
            />
            {!isAnswered && (
              <button
                type="submit"
                disabled={submitting || shortInput.trim().length === 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#E04800] disabled:opacity-50 text-white border border-neutral-900 text-sm font-bold cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Mengirim...' : 'Kirim Jawaban'}</span>
              </button>
            )}
          </form>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {activeQuestion.options.map((opt) => {
              const selectedByUser = existingAnswerForActive?.payload?.optionId === opt.id;
              const revealedCorrect =
                effectiveFeedback?.revealMode === 'after_each' &&
                typeof effectiveFeedback.correctAnswer === 'object' &&
                effectiveFeedback.correctAnswer?.id === opt.id;

              let cardClass =
                'bg-white border-neutral-900 hover:bg-orange-50 text-neutral-950';
              if (revealedCorrect) {
                cardClass = 'bg-emerald-50 border-emerald-700 text-emerald-950';
              } else if (selectedByUser && effectiveFeedback?.isCorrect === false) {
                cardClass = 'bg-red-50 border-red-700 text-red-950';
              } else if (selectedByUser) {
                cardClass = 'bg-[#FF5500] border-neutral-900 text-white';
              }

              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isAnswered || submitting}
                  onClick={() => void submitAnswer({ selectedOptionId: opt.id })}
                  className={`text-left p-4 border flex items-start gap-3 transition-colors cursor-pointer disabled:cursor-default ${cardClass}`}
                >
                  <span className="font-mono text-xs font-bold px-2 py-1 bg-white border border-neutral-900 text-neutral-950 shrink-0">
                    {opt.label}
                  </span>
                  <span className="text-sm sm:text-base font-medium leading-snug pt-0.5">
                    {opt.text}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Post-answer Feedback (respects R-54 revealMode) */}
        {isAnswered && effectiveFeedback && (
          <div className="pt-4 border-t border-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {effectiveFeedback.revealMode === 'after_each' ? (
              <div className="flex items-start gap-2.5">
                {effectiveFeedback.isCorrect ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                )}
                <div className="text-sm">
                  <p
                    className={`font-bold ${
                      effectiveFeedback.isCorrect ? 'text-emerald-800' : 'text-red-800'
                    }`}
                  >
                    {effectiveFeedback.isCorrect
                      ? `Benar (+${effectiveFeedback.pointsAwarded ?? 0} poin)`
                      : 'Kurang tepat (0 poin)'}
                  </p>
                  {!effectiveFeedback.isCorrect && effectiveFeedback.correctAnswer && (
                    <p className="text-xs text-neutral-600 mt-0.5">
                      Jawaban benar:{' '}
                      <span className="font-bold text-neutral-950">
                        {typeof effectiveFeedback.correctAnswer === 'string'
                          ? effectiveFeedback.correctAnswer
                          : `${effectiveFeedback.correctAnswer.label}. ${effectiveFeedback.correctAnswer.text}`}
                      </span>
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-sm text-neutral-800">
                <CheckCircle2 className="w-4 h-4 text-[#FF5500] shrink-0" />
                <span>Jawaban tercatat. Kunci dan rincian dibuka setelah kuis selesai.</span>
              </div>
            )}

            <button
              type="button"
              disabled={finishing}
              onClick={handleNextOrFinish}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-neutral-950 hover:bg-neutral-800 text-white border border-neutral-900 text-sm font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                {finishing
                  ? 'Menyelesaikan...'
                  : isLastQuestion
                    ? 'Selesaikan & Lihat Hasil'
                    : 'Soal Berikutnya'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
