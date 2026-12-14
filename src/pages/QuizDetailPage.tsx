import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  BarChart3,
  Copy,
  Edit3,
  Play,
  Radio,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiRequestError, apiFetch, formatWibDateTime } from '../lib/api';

interface QuizDetail {
  id: string;
  title: string;
  description: string;
  visibility: 'private' | 'public';
  isOfficial: boolean;
  isOwner: boolean;
  code: string;
  status: 'draft' | 'published' | 'archived' | 'removed';
  version: number;
  scoringMode: 'flat' | 'speed';
  basePoints: number;
  revealMode: 'after_each' | 'at_end';
  deadlineAt: string | null;
  timeLimitMinutes: number | null;
  ownerUsername: string;
  questionCount: number;
  joinUrl: string;
  qrDataUrl: string;
  updatedAt: string;
}

export function QuizDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [quiz, setQuiz] = useState<QuizDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [startingLive, setStartingLive] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!id) return;
      setLoading(true);
      setError(null);
      try {
        const data = await apiFetch<{ quiz: QuizDetail }>(`/api/quizzes/${id}/public`);
        if (active) setQuiz(data.quiz);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiRequestError ? err.message : 'Gagal memuat detail kuis.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [id]);

  async function handleCopyUrl() {
    if (!quiz) return;
    await navigator.clipboard.writeText(quiz.joinUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleRegenerateCode() {
    if (!quiz) return;
    try {
      const res = await apiFetch<{ code: string; joinUrl: string; qrDataUrl: string }>(
        `/api/quizzes/${quiz.id}/regenerate-code`,
        { method: 'POST' },
      );
      setQuiz({ ...quiz, code: res.code, joinUrl: res.joinUrl, qrDataUrl: res.qrDataUrl });
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Gagal memperbarui kode.');
    }
  }

  async function handleStartLive() {
    if (!quiz) return;
    setStartingLive(true);
    setError(null);
    try {
      const res = await apiFetch<{ sessionId: string }>('/api/live/sessions', {
        method: 'POST',
        body: JSON.stringify({ quizId: quiz.id }),
      });
      navigate(`/live/${res.sessionId}`);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Gagal membuka sesi live.');
    } finally {
      setStartingLive(false);
    }
  }

  if (loading) {
    return <div className="max-w-4xl mx-auto px-4 py-12 text-sm text-neutral-600">Memuat kuis...</div>;
  }

  if (error || !quiz) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12">
        <div className="p-6 bg-red-50 border border-neutral-900 text-sm text-red-900">
          {error || 'Kuis tidak ditemukan.'}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="bg-white border border-neutral-900 grid md:grid-cols-12 items-stretch shadow-[6px_6px_0_0_#111111]">
        <div className="md:col-span-7 p-6 sm:p-8 space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="text-xs text-neutral-600 flex flex-wrap items-center gap-2 tabular-nums">
              {quiz.isOfficial && (
                <>
                  <span className="font-bold text-[#FF5500]">Official</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{quiz.visibility === 'private' ? 'Private' : 'Public'}</span>
              <span aria-hidden="true">·</span>
              <span>{quiz.questionCount} soal</span>
              <span aria-hidden="true">·</span>
              <span>{quiz.scoringMode === 'speed' ? 'Skor Cepat' : `Skor Flat (${quiz.basePoints})`}</span>
              <span aria-hidden="true">·</span>
              <span>Diperbarui {formatWibDateTime(quiz.updatedAt)}</span>
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-neutral-950">
              {quiz.title}
            </h1>
            {quiz.description && <p className="text-sm text-neutral-700 leading-relaxed">{quiz.description}</p>}

            {quiz.visibility === 'private' && (
              <div className="p-3.5 bg-orange-50 border border-neutral-900 text-xs text-neutral-900 space-y-1">
                <div>Deadline: <span className="font-bold">{formatWibDateTime(quiz.deadlineAt)}</span></div>
                <div>Batas pengerjaan: <span className="font-bold">{quiz.timeLimitMinutes} menit</span></div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-neutral-200">
            {quiz.status === 'published' && (
              <Link
                to={`/gabung/${quiz.code}`}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 text-sm font-bold"
              >
                <Play className="w-4 h-4" />
                <span>Main Mandiri</span>
              </Link>
            )}

            {(quiz.isOwner || (quiz.isOfficial && user)) && quiz.status === 'published' && (
              <button
                type="button"
                disabled={startingLive}
                onClick={handleStartLive}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-neutral-950 hover:bg-neutral-800 text-white border border-neutral-900 text-sm font-bold cursor-pointer"
              >
                <Radio className="w-4 h-4 text-[#FF5500]" />
                <span>{startingLive ? 'Membuka Sesi...' : 'Mulai Sesi Live (Host)'}</span>
              </button>
            )}

            {quiz.isOwner && !quiz.isOfficial && (
              <Link
                to={`/kuis/${quiz.id}/edit`}
                className="inline-flex items-center gap-2 px-4 py-2.5 border border-neutral-900 bg-white hover:bg-neutral-100 text-neutral-900 text-sm font-bold"
              >
                <Edit3 className="w-4 h-4" />
                <span>Edit Kuis</span>
              </Link>
            )}

            {quiz.isOwner && (
              <Link
                to={`/kuis/${quiz.id}/hasil`}
                className="inline-flex items-center gap-2 px-4 py-2.5 border border-neutral-900 bg-white hover:bg-neutral-100 text-neutral-900 text-sm font-bold"
              >
                <BarChart3 className="w-4 h-4" />
                <span>Rekap & Ekspor Hasil</span>
              </Link>
            )}
          </div>
        </div>

        {/* Share Card: 6-char code + QR pointing to Join URL (R-26, R-27) */}
        <div className="md:col-span-5 bg-[#FF5500] border-t md:border-t-0 md:border-l border-neutral-900 p-6 flex flex-col items-center justify-center text-center space-y-3 text-white">
          <span className="text-xs font-bold uppercase tracking-wider">Kode & QR Gabung Kuis</span>
          <img
            src={quiz.qrDataUrl}
            alt={`QR gabung kuis ${quiz.code}`}
            className="w-40 h-40 border border-neutral-900 bg-white p-2"
          />
          <div className="font-mono text-2xl font-extrabold tracking-widest bg-neutral-950 text-white px-4 py-1.5 border border-neutral-900 tabular-nums">
            {quiz.code}
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-white text-neutral-950 border border-neutral-900 hover:bg-neutral-100 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copied ? 'Tautan Disalin' : 'Salin Tautan'}</span>
            </button>
            {quiz.isOwner && !quiz.isOfficial && (
              <button
                type="button"
                onClick={handleRegenerateCode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-white text-neutral-950 border border-neutral-900 hover:bg-neutral-100 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Ganti Kode</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
