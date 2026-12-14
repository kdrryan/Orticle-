import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, Camera, Play, Radio, Search, UserCheck } from 'lucide-react';
import { QrScannerModal } from '../components/QrScannerModal';
import { useAuth } from '../context/AuthContext';
import { ApiRequestError, apiFetch, formatWibDateTime } from '../lib/api';

interface LookupLiveResponse {
  kind: 'live_session';
  sessionId: string;
  joinCode: string;
  status: 'lobby' | 'running' | 'paused' | 'ended';
  quiz: {
    id: string;
    title: string;
    description: string;
    visibility: 'private' | 'public';
    scoringMode: 'flat' | 'speed';
    ownerUsername: string;
    questionCount: number;
  };
}

interface LookupSelfPacedResponse {
  kind: 'self_paced_quiz';
  deadlinePassed: boolean;
  quiz: {
    id: string;
    title: string;
    description: string;
    visibility: 'private' | 'public';
    isOfficial: boolean;
    code: string;
    scoringMode: 'flat' | 'speed';
    basePoints: number;
    revealMode: 'after_each' | 'at_end';
    deadlineAt: string | null;
    timeLimitMinutes: number | null;
    ownerUsername: string;
    questionCount: number;
  };
}

type LookupResult = LookupLiveResponse | LookupSelfPacedResponse;

export function JoinPage() {
  const { kode } = useParams<{ kode?: string }>();
  const navigate = useNavigate();
  const { user, guestSession, refreshAuth, logoutGuest } = useAuth();

  const [codeInput, setCodeInput] = useState((kode || '').toUpperCase());
  const [nickname, setNickname] = useState(guestSession?.nickname || '');
  const [lookup, setLookup] = useState<LookupResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    if (guestSession?.nickname && !nickname) {
      setNickname(guestSession.nickname);
    }
  }, [guestSession, nickname]);

  const performLookup = useCallback(async (rawCode: string) => {
    const cleaned = rawCode.trim().toUpperCase();
    if (cleaned.length < 4) {
      setError('Masukkan kode kuis 6 karakter yang valid.');
      setLookup(null);
      return;
    }

    setSearching(true);
    setError(null);
    setLookup(null);
    try {
      const data = await apiFetch<LookupResult>(`/api/play/lookup/${encodeURIComponent(cleaned)}`);
      setLookup(data);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Kode kuis tidak ditemukan.');
    } finally {
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (kode) {
      const upper = kode.toUpperCase();
      setCodeInput(upper);
      void performLookup(upper);
    }
  }, [kode, performLookup]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = codeInput.trim().toUpperCase();
    if (cleaned.length < 4) {
      setError('Masukkan kode minimal 4 karakter.');
      return;
    }
    navigate(`/gabung/${cleaned}`, { replace: true });
    void performLookup(cleaned);
  }

  async function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!lookup) return;

    if (!user && nickname.trim().length < 2) {
      setError('Nickname tamu minimal 2 karakter (maksimal 20 karakter).');
      return;
    }

    setJoining(true);
    setError(null);
    try {
      if (lookup.kind === 'live_session') {
        const res = await apiFetch<{ sessionId: string; attemptId: string }>('/api/live/join', {
          method: 'POST',
          body: JSON.stringify({
            sessionId: lookup.sessionId,
            nickname: user ? undefined : nickname.trim(),
          }),
        });
        await refreshAuth();
        navigate(`/live/${res.sessionId}`);
      } else {
        const res = await apiFetch<{ attemptId: string }>('/api/play/self-paced/start', {
          method: 'POST',
          body: JSON.stringify({
            code: lookup.quiz.code,
            nickname: user ? undefined : nickname.trim(),
          }),
        });
        await refreshAuth();
        navigate(`/main/${res.attemptId}`);
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Gagal bergabung ke kuis.');
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-neutral-950">
          Gabung Kuis
        </h1>
        <p className="text-sm text-neutral-600">
          Tempel kode 6 karakter atau pindai QR dengan kamera untuk bermain mandiri maupun sesi live.
        </p>
      </div>

      {/* Step 1: Code Lookup + Camera QR Button */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-white border border-neutral-900 p-5 sm:p-6 space-y-3 shadow-[4px_4px_0_0_#111111]"
      >
        <label htmlFor="join-code-input" className="block text-sm font-bold text-neutral-900">
          Kode Kuis atau Kode Sesi Live
        </label>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="flex flex-1 gap-2">
            <input
              id="join-code-input"
              type="text"
              maxLength={10}
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="Contoh: K3M4N7"
              className="flex-1 min-w-0 px-4 py-3 text-base font-mono font-bold uppercase tracking-widest bg-white border border-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
            />
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              aria-label="Pindai QR dengan Kamera"
              title="Pindai QR dengan Kamera"
              className="px-4 py-3 bg-white hover:bg-[#FF5500] text-neutral-950 hover:text-white border border-neutral-900 transition-colors cursor-pointer shrink-0"
            >
              <Camera className="w-5 h-5" />
            </button>
          </div>
          <button
            type="submit"
            disabled={searching}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 text-sm font-bold cursor-pointer whitespace-nowrap"
          >
            <Search className="w-4 h-4" />
            <span>{searching ? 'Mencari...' : 'Cari Kode'}</span>
          </button>
        </div>
      </form>

      {error && (
        <div className="p-4 bg-red-50 border border-neutral-900 text-sm text-red-900 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-700" />
          <span>{error}</span>
        </div>
      )}

      {/* Step 2: Quiz / Session Preview & Nickname / Join */}
      {lookup && (
        <form
          onSubmit={handleJoinSubmit}
          className="bg-white border border-neutral-900 p-6 sm:p-8 space-y-6 shadow-[4px_4px_0_0_#FF5500]"
        >
          <div className="space-y-2">
            <div className="text-xs text-neutral-600 flex flex-wrap items-center gap-2 tabular-nums">
              <span className="inline-flex items-center gap-1 font-bold text-[#FF5500]">
                {lookup.kind === 'live_session' ? (
                  <>
                    <Radio className="w-3.5 h-3.5" />
                    <span>Sesi Live</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>Main Mandiri</span>
                  </>
                )}
              </span>
              <span aria-hidden="true">·</span>
              <span>{lookup.quiz.questionCount} soal</span>
              <span aria-hidden="true">·</span>
              <span>{lookup.quiz.scoringMode === 'speed' ? 'Skor Cepat' : 'Skor Flat'}</span>
              <span aria-hidden="true">·</span>
              <span>oleh {lookup.quiz.ownerUsername}</span>
            </div>

            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-neutral-950">
              {lookup.quiz.title}
            </h2>
            {lookup.quiz.description && (
              <p className="text-sm text-neutral-600 leading-relaxed">{lookup.quiz.description}</p>
            )}
          </div>

          {lookup.kind === 'self_paced_quiz' && lookup.quiz.visibility === 'private' && (
            <div className="p-4 bg-neutral-50 border border-neutral-900 text-xs text-neutral-800 space-y-1">
              <div>
                Tenggat waktu:{' '}
                <span className="font-bold">{formatWibDateTime(lookup.quiz.deadlineAt)}</span>
              </div>
              <div>
                Batas waktu pengerjaan:{' '}
                <span className="font-bold">{lookup.quiz.timeLimitMinutes} menit</span>
              </div>
            </div>
          )}

          {lookup.kind === 'self_paced_quiz' && lookup.deadlinePassed ? (
            <div className="p-4 bg-amber-50 border border-neutral-900 text-sm text-amber-950">
              Tenggat waktu pengerjaan kuis private ini telah berakhir ({formatWibDateTime(lookup.quiz.deadlineAt)}). Anda tidak dapat memulai percobaan baru.
            </div>
          ) : (
            <div className="space-y-4 pt-3 border-t border-neutral-200">
              {user ? (
                <div className="p-4 bg-orange-50 border border-neutral-900 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-sm text-neutral-900">
                    <UserCheck className="w-4 h-4 text-[#FF5500] shrink-0" />
                    <span>
                      Bermain sebagai akun <span className="font-bold">{user.username}</span>
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-neutral-700">Riwayat tersimpan</span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="guest-nickname" className="text-sm font-bold text-neutral-900">
                      Nickname Pemain (Mode Tamu)
                    </label>
                    {guestSession && (
                      <button
                        type="button"
                        onClick={() => void logoutGuest().then(() => setNickname(''))}
                        className="text-xs text-neutral-600 hover:text-neutral-950 underline cursor-pointer"
                      >
                        Ganti sesi tamu
                      </button>
                    )}
                  </div>
                  <input
                    id="guest-nickname"
                    type="text"
                    required
                    minLength={2}
                    maxLength={20}
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="Contoh: Bima Kelas 8A"
                    className="w-full px-4 py-2.5 text-sm bg-white border border-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
                  />
                  <p className="text-xs text-neutral-600">
                    Bermain sebagai tamu tidak meminta data pribadi; riwayat tidak disimpan permanen setelah sesi berakhir.{' '}
                    <Link to="/masuk" className="text-[#FF5500] font-bold hover:underline">
                      Masuk akun
                    </Link>{' '}
                    bila ingin menyimpan riwayat.
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={joining}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 text-sm font-bold transition-colors cursor-pointer"
              >
                <span>
                  {joining
                    ? 'Mempersiapkan...'
                    : lookup.kind === 'live_session'
                      ? 'Masuk ke Lobi Sesi Live'
                      : 'Mulai Kerjakan Kuis'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </form>
      )}

      <QrScannerModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        onDetected={(detectedCode) => {
          setCodeInput(detectedCode);
          navigate(`/gabung/${detectedCode}`);
          void performLookup(detectedCode);
        }}
      />
    </div>
  );
}
