import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Clock, Play, Trophy, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiRequestError, apiFetch, formatDurationMs, formatWibDateTime } from '../lib/api';

interface AttemptResultResponse {
  attempt: {
    id: string;
    nickname: string;
    mode: 'live' | 'self_paced';
    status: 'in_progress' | 'finished' | 'abandoned';
    score: number;
    correctCount: number;
    totalTimeMs: number;
    startedAt: string;
    finishedAt: string | null;
    isGuest: boolean;
  };
  quiz: {
    id: string;
    title: string;
    code: string;
    visibility: 'private' | 'public';
    scoringMode: 'flat' | 'speed';
    basePoints: number;
    questionCount: number;
    isOwner: boolean;
  };
  breakdown: Array<{
    questionId: string;
    position: number;
    type: string;
    prompt: string;
    userAnswerText: string;
    correctAnswerText: string | null;
    isCorrect: boolean;
    pointsAwarded: number;
    responseMs: number;
  }>;
}

export function AttemptResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { user } = useAuth();
  const [data, setData] = useState<AttemptResultResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!attemptId) return;
      setLoading(true);
      setError(null);
      try {
        const res = await apiFetch<AttemptResultResponse>(`/api/results/attempt/${attemptId}`);
        if (active) setData(res);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiRequestError ? err.message : 'Gagal memuat hasil percobaan.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [attemptId]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 text-sm text-neutral-600">
        Memuat rincian hasil...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12">
        <div className="p-6 bg-red-50 border border-neutral-900 text-sm text-red-900">
          {error || 'Hasil tidak ditemukan.'}
        </div>
      </div>
    );
  }

  const accuracy =
    data.quiz.questionCount > 0
      ? Math.round((data.attempt.correctCount / data.quiz.questionCount) * 100)
      : 0;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Summary Header */}
      <section className="bg-white border border-neutral-900 p-6 sm:p-8 space-y-6 shadow-[6px_6px_0_0_#111111]">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="text-xs text-neutral-600 flex flex-wrap items-center gap-2 tabular-nums">
              <span>{data.attempt.mode === 'live' ? 'Sesi Live' : 'Main Mandiri'}</span>
              <span aria-hidden="true">·</span>
              <span>Pemain: {data.attempt.nickname}</span>
              <span aria-hidden="true">·</span>
              <span>Selesai {formatWibDateTime(data.attempt.finishedAt || data.attempt.startedAt)}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-neutral-950">
              {data.quiz.title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to={`/gabung/${data.quiz.code}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 text-sm font-bold"
            >
              <Play className="w-4 h-4" />
              <span>Main Lagi</span>
            </Link>
            <Link
              to="/kuis"
              className="inline-flex items-center px-4 py-2 border border-neutral-900 bg-white hover:bg-neutral-100 text-neutral-900 text-sm font-bold"
            >
              Galeri
            </Link>
          </div>
        </div>

        {/* Systematic Grid Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border border-neutral-900 bg-neutral-900 gap-px">
          <div className="p-4 bg-[#FF5500] text-white">
            <div className="text-xs font-semibold flex items-center gap-1">
              <Trophy className="w-3.5 h-3.5" />
              <span>Total Skor</span>
            </div>
            <div className="font-mono text-2xl font-extrabold mt-1 tabular-nums">
              {data.attempt.score}
            </div>
          </div>
          <div className="p-4 bg-white">
            <div className="text-xs text-neutral-600">Jawaban Benar</div>
            <div className="font-mono text-2xl font-extrabold text-neutral-950 mt-1 tabular-nums">
              {data.attempt.correctCount} / {data.quiz.questionCount}
            </div>
          </div>
          <div className="p-4 bg-white">
            <div className="text-xs text-neutral-600">Akurasi</div>
            <div className="font-mono text-2xl font-extrabold text-neutral-950 mt-1 tabular-nums">
              {accuracy}%
            </div>
          </div>
          <div className="p-4 bg-white">
            <div className="text-xs text-neutral-600 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              <span>Total Waktu</span>
            </div>
            <div className="font-mono text-2xl font-extrabold text-neutral-950 mt-1 tabular-nums">
              {formatDurationMs(data.attempt.totalTimeMs)}
            </div>
          </div>
        </div>

        {!user && data.attempt.isGuest && (
          <div className="p-4 bg-orange-50 border border-neutral-900 text-sm text-neutral-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span>
              Anda bermain sebagai tamu. Daftar akun untuk menyimpan riwayat hasil secara permanen.
            </span>
            <Link
              to="/daftar"
              className="font-bold text-[#FF5500] hover:underline whitespace-nowrap shrink-0"
            >
              Buat Akun Sekarang
            </Link>
          </div>
        )}
      </section>

      {/* Per-Question Breakdown */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-extrabold text-neutral-950">Rincian Pembahasan Soal</h2>

        <div className="space-y-3">
          {data.breakdown.map((item) => (
            <div
              key={item.questionId}
              className="bg-white border border-neutral-900 p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <span className="font-mono text-neutral-600">Soal {item.position}</span>
                  <span aria-hidden="true" className="text-neutral-300">·</span>
                  {item.isCorrect ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Benar</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-red-700">
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Salah</span>
                    </span>
                  )}
                </div>
                <div className="text-xs font-mono text-neutral-700 tabular-nums">
                  +{item.pointsAwarded} poin · {formatDurationMs(item.responseMs)}
                </div>
              </div>

              <p className="text-base font-bold text-neutral-950">{item.prompt}</p>

              <div className="grid sm:grid-cols-2 gap-3 text-sm pt-1">
                <div className="p-3 bg-neutral-50 border border-neutral-300">
                  <div className="text-xs text-neutral-600">Jawaban Anda</div>
                  <div className="font-semibold text-neutral-950 mt-0.5">{item.userAnswerText}</div>
                </div>
                {item.correctAnswerText !== null && (
                  <div className="p-3 bg-emerald-50/70 border border-emerald-700">
                    <div className="text-xs text-emerald-800">Kunci Jawaban</div>
                    <div className="font-semibold text-emerald-950 mt-0.5">
                      {item.correctAnswerText}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
