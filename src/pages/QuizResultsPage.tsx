import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileText,
  Image as ImageIcon,
  Minus,
  XCircle,
} from 'lucide-react';
import { ApiRequestError, apiFetch, formatDurationMs } from '../lib/api';
import { downloadResultsAsPdf, downloadResultsAsPng } from '../lib/export-results';

interface QuizResultsResponse {
  quiz: {
    id: string;
    title: string;
    code: string;
    scoringMode: 'flat' | 'speed';
    basePoints: number;
    version: number;
  };
  totalAttempts: number;
  questions: Array<{
    questionId: string;
    position: number;
    prompt: string;
    type: string;
    correctCount: number;
    answeredCount: number;
    accuracyPercent: number;
  }>;
  leaderboard: Array<{
    rank: number;
    attemptId: string;
    nickname: string;
    mode: 'live' | 'self_paced';
    status: string;
    score: number;
    correctCount: number;
    totalTimeMs: number;
    startedAt: string;
    finishedAt: string | null;
    cells: Array<{
      questionId: string;
      position: number;
      answered: boolean;
      isCorrect: boolean;
      pointsAwarded: number;
      responseMs: number;
    }>;
  }>;
}

export function QuizResultsPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const sessionIdFilter = searchParams.get('sessionId');

  const [data, setData] = useState<QuizResultsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!id) return;
      setLoading(true);
      setError(null);
      try {
        const qs = sessionIdFilter ? `?sessionId=${encodeURIComponent(sessionIdFilter)}` : '';
        const res = await apiFetch<QuizResultsResponse>(`/api/results/quiz/${id}${qs}`);
        if (active) setData(res);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiRequestError ? err.message : 'Gagal memuat rekap hasil.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [id, sessionIdFilter]);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-12 text-sm text-neutral-600">
        Memuat rekap hasil kuis...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12">
        <div className="p-6 bg-red-50 border border-neutral-900 text-sm text-red-900">
          {error || 'Rekap tidak ditemukan.'}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            to={`/kuis/${data.quiz.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-700 hover:text-[#FF5500]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Detail Kuis</span>
          </Link>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-neutral-950">
            Rekap Hasil: {data.quiz.title}
          </h1>
          <p className="text-xs text-neutral-600 tabular-nums">
            Kode {data.quiz.code} · {data.totalAttempts} percobaan · Mode{' '}
            {data.quiz.scoringMode === 'speed' ? 'Skor Cepat' : 'Skor Flat'}
            {sessionIdFilter ? ' · Filter Sesi Live' : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => downloadResultsAsPng(data)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-neutral-900 bg-white hover:bg-neutral-100 text-neutral-950 text-sm font-bold cursor-pointer"
          >
            <ImageIcon className="w-4 h-4" />
            <Download className="w-3.5 h-3.5" />
            <span>Unduh PNG</span>
          </button>
          <button
            type="button"
            onClick={() => downloadResultsAsPdf(data)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 text-sm font-bold cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <Download className="w-3.5 h-3.5" />
            <span>Unduh PDF</span>
          </button>
        </div>
      </div>

      {/* Per-question % accuracy */}
      <section className="bg-white border border-neutral-900 p-6 space-y-4">
        <h2 className="font-display text-lg font-extrabold text-neutral-950">
          Persentase Ketepatan per Soal
        </h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.questions.map((q) => (
            <div key={q.questionId} className="p-4 bg-white border border-neutral-900 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="font-bold text-neutral-800">Soal {q.position}</span>
                <span className="font-bold text-[#FF5500]">{q.accuracyPercent}% benar</span>
              </div>
              <div className="w-full h-2 bg-neutral-100 border border-neutral-900 overflow-hidden">
                <div
                  className="h-full bg-[#FF5500]"
                  style={{ width: `${q.accuracyPercent}%` }}
                />
              </div>
              <p className="text-xs text-neutral-700 line-clamp-2">{q.prompt}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Sorted Leaderboard & Per-Player Matrix */}
      <section className="bg-white border border-neutral-900 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="font-display text-lg font-extrabold text-neutral-950">
            Klasemen & Matriks Jawaban Peserta
          </h2>
          <div className="flex items-center gap-4 text-xs text-neutral-700">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              <span>Benar</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <XCircle className="w-3.5 h-3.5 text-red-700" />
              <span>Salah</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <Minus className="w-3.5 h-3.5 text-neutral-400" />
              <span>Kosong</span>
            </span>
          </div>
        </div>

        {data.leaderboard.length === 0 ? (
          <div className="py-10 text-center text-sm text-neutral-500">
            Belum ada peserta yang mengerjakan kuis ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-neutral-100 text-neutral-800 text-xs uppercase border-y border-neutral-900">
                <tr>
                  <th className="py-3 px-3">#</th>
                  <th className="py-3 px-3">Pemain</th>
                  <th className="py-3 px-3">Mode</th>
                  <th className="py-3 px-3">Skor</th>
                  <th className="py-3 px-3">Waktu</th>
                  {data.questions.map((q) => (
                    <th key={q.questionId} className="py-3 px-2 text-center font-mono">
                      S{q.position}
                    </th>
                  ))}
                  <th className="py-3 px-3 text-right">Rincian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {data.leaderboard.map((row) => (
                  <tr key={row.attemptId} className="hover:bg-orange-50/40">
                    <td className="py-3 px-3 font-mono tabular-nums font-bold">
                      {row.rank}
                    </td>
                    <td className="py-3 px-3 font-semibold text-neutral-950 whitespace-nowrap">
                      {row.nickname}
                    </td>
                    <td className="py-3 px-3 text-xs text-neutral-600 whitespace-nowrap">
                      {row.mode === 'live' ? 'Live' : 'Mandiri'}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-neutral-950 tabular-nums">
                      {row.score}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-neutral-700 tabular-nums whitespace-nowrap">
                      {formatDurationMs(row.totalTimeMs)}
                    </td>
                    {row.cells.map((cell) => (
                      <td key={cell.questionId} className="py-3 px-2 text-center">
                        {!cell.answered ? (
                          <span
                            className="inline-flex items-center justify-center text-neutral-400"
                            title="Tidak dijawab"
                            aria-label="Tidak dijawab"
                          >
                            <Minus className="w-4 h-4" />
                          </span>
                        ) : cell.isCorrect ? (
                          <span
                            className="inline-flex items-center justify-center text-emerald-700"
                            title={`Benar (+${cell.pointsAwarded})`}
                            aria-label="Benar"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center justify-center text-red-700"
                            title="Salah"
                            aria-label="Salah"
                          >
                            <XCircle className="w-4 h-4" />
                          </span>
                        )}
                      </td>
                    ))}
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <Link
                        to={`/hasil/${row.attemptId}`}
                        className="text-xs font-bold text-[#FF5500] hover:underline"
                      >
                        Detail
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
