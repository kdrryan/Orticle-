import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Edit3, Eye, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, formatDurationMs, formatWibDateTime } from '../lib/api';

interface MyQuizItem {
  id: string;
  title: string;
  visibility: 'private' | 'public';
  isOfficial: boolean;
  code: string;
  status: 'draft' | 'published' | 'archived' | 'removed';
  questionCount: number;
  attemptCount: number;
  updatedAt: string;
}

interface HistoryAttempt {
  id: string;
  quizId: string;
  quizTitle: string;
  quizCode: string;
  mode: 'live' | 'self_paced';
  status: 'in_progress' | 'finished' | 'abandoned';
  score: number;
  correctCount: number;
  questionCount: number;
  totalTimeMs: number;
  startedAt: string;
  finishedAt: string | null;
}

export function HistoryPage() {
  const { user, loading: authLoading } = useAuth();
  const [tab, setTab] = useState<'quizzes' | 'attempts'>('quizzes');
  const [myQuizzes, setMyQuizzes] = useState<MyQuizItem[]>([]);
  const [attempts, setAttempts] = useState<HistoryAttempt[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const [qRes, aRes] = await Promise.all([
          apiFetch<{ quizzes: MyQuizItem[] }>('/api/quizzes/mine'),
          apiFetch<{ attempts: HistoryAttempt[] }>('/api/play/history'),
        ]);
        if (active) {
          setMyQuizzes(qRes.quizzes);
          setAttempts(aRes.attempts);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [user]);

  if (authLoading || loading) {
    return <div className="max-w-5xl mx-auto px-4 py-12 text-sm text-neutral-600">Memuat data...</div>;
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 bg-white border border-neutral-900 mt-8 p-8 text-center space-y-4 shadow-[6px_6px_0_0_#111111]">
        <h1 className="font-display text-xl font-extrabold text-neutral-950">Riwayat Memerlukan Akun</h1>
        <p className="text-sm text-neutral-600">
          Progres dan riwayat pengerjaan hanya disimpan permanen untuk pemain yang masuk dengan akun.
        </p>
        <div className="flex justify-center gap-3">
          <Link to="/masuk" className="px-4 py-2 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 text-sm font-bold">
            Masuk
          </Link>
          <Link to="/daftar" className="px-4 py-2 border border-neutral-900 text-neutral-900 hover:bg-neutral-100 text-sm font-bold">
            Daftar
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-neutral-950">Kuis & Riwayat Saya</h1>
          <p className="text-sm text-neutral-600 mt-0.5">
            Kelola kuis buatan Anda dan lihat hasil pengerjaan sebelumnya.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center border border-neutral-900 bg-white">
            <button
              type="button"
              onClick={() => setTab('quizzes')}
              className={`px-3.5 py-2 text-xs font-bold cursor-pointer ${
                tab === 'quizzes' ? 'bg-[#FF5500] text-white' : 'text-neutral-800 hover:bg-neutral-100'
              }`}
            >
              Kuis Saya ({myQuizzes.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('attempts')}
              className={`px-3.5 py-2 text-xs font-bold border-l border-neutral-900 cursor-pointer ${
                tab === 'attempts' ? 'bg-[#FF5500] text-white' : 'text-neutral-800 hover:bg-neutral-100'
              }`}
            >
              Riwayat Main ({attempts.length})
            </button>
          </div>

          <Link
            to="/kuis/baru"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-neutral-950 hover:bg-neutral-800 text-white border border-neutral-900 text-xs font-bold whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#FF5500]" />
            <span>Buat Kuis</span>
          </Link>
        </div>
      </div>

      {tab === 'quizzes' ? (
        myQuizzes.length === 0 ? (
          <div className="bg-white border border-neutral-900 p-10 text-center space-y-3">
            <p className="font-bold text-neutral-900">Anda belum membuat kuis</p>
            <Link
              to="/kuis/baru"
              className="inline-flex px-4 py-2 bg-[#FF5500] text-white border border-neutral-900 text-sm font-bold"
            >
              Buat Kuis Pertama
            </Link>
          </div>
        ) : (
          <div className="bg-white border border-neutral-900 divide-y divide-neutral-900">
            {myQuizzes.map((q) => (
              <div key={q.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs text-neutral-600 flex flex-wrap items-center gap-2 tabular-nums">
                    <span className="font-bold text-[#FF5500]">
                      {q.status === 'published' ? 'Terbit' : q.status === 'archived' ? 'Diarsipkan' : 'Draf'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{q.visibility === 'private' ? 'Private' : 'Public'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono font-semibold text-neutral-900">{q.code}</span>
                    <span aria-hidden="true">·</span>
                    <span>{q.questionCount} soal</span>
                    <span aria-hidden="true">·</span>
                    <span>{q.attemptCount} selesai</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatWibDateTime(q.updatedAt)}</span>
                  </div>
                  <h2 className="font-display text-lg font-extrabold text-neutral-950">{q.title}</h2>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    to={`/kuis/${q.id}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border border-neutral-900 hover:bg-neutral-100"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Detail & QR</span>
                  </Link>
                  {!q.isOfficial && (
                    <Link
                      to={`/kuis/${q.id}/edit`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border border-neutral-900 hover:bg-neutral-100"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </Link>
                  )}
                  <Link
                    to={`/kuis/${q.id}/hasil`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900"
                  >
                    <BarChart3 className="w-3.5 h-3.5" />
                    <span>Hasil</span>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )
      ) : attempts.length === 0 ? (
        <div className="bg-white border border-neutral-900 p-10 text-center space-y-3">
          <p className="font-bold text-neutral-900">Belum ada riwayat pengerjaan</p>
          <Link
            to="/kuis"
            className="inline-flex px-4 py-2 bg-[#FF5500] text-white border border-neutral-900 text-sm font-bold"
          >
            Jelajahi Galeri Kuis
          </Link>
        </div>
      ) : (
        <div className="bg-white border border-neutral-900 divide-y divide-neutral-900">
          {attempts.map((a) => (
            <div key={a.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs text-neutral-600 flex flex-wrap items-center gap-2 tabular-nums">
                  <span className="font-bold text-[#FF5500]">{a.mode === 'live' ? 'Sesi Live' : 'Mandiri'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{a.status === 'finished' ? 'Selesai' : 'Berjalan'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatWibDateTime(a.startedAt)}</span>
                </div>
                <h2 className="font-display text-base font-extrabold text-neutral-950">{a.quizTitle}</h2>
              </div>

              <div className="flex items-center gap-5 shrink-0 tabular-nums">
                <div className="text-right">
                  <div className="font-mono text-lg font-extrabold text-neutral-950">{a.score} poin</div>
                  <div className="text-xs text-neutral-600">
                    {a.correctCount}/{a.questionCount} benar · {formatDurationMs(a.totalTimeMs)}
                  </div>
                </div>
                <Link
                  to={a.status === 'in_progress' && a.mode === 'self_paced' ? `/main/${a.id}` : `/hasil/${a.id}`}
                  className="px-3.5 py-2 text-xs font-bold bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900"
                >
                  {a.status === 'in_progress' && a.mode === 'self_paced' ? 'Lanjutkan' : 'Lihat Hasil'}
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
