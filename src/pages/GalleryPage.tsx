import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Camera, Plus, Search } from 'lucide-react';
import { FloatingProfileBar } from '../components/FloatingProfileBar';
import { QrScannerModal } from '../components/QrScannerModal';
import { apiFetch } from '../lib/api';

interface GalleryQuiz {
  id: string;
  title: string;
  description: string;
  isOfficial: boolean;
  code: string;
  scoringMode: 'flat' | 'speed';
  basePoints: number;
  revealMode: 'after_each' | 'at_end';
  coverUrl: string | null;
  ownerUsername: string;
  questionCount: number;
  attemptCount: number;
}

export function GalleryPage() {
  const navigate = useNavigate();
  const [quizzes, setQuizzes] = useState<GalleryQuiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'official' | 'community'>('all');
  const [joinCode, setJoinCode] = useState('');
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (search.trim()) params.set('q', search.trim());
        params.set('filter', filter);
        const data = await apiFetch<{ quizzes: GalleryQuiz[] }>(
          `/api/quizzes/gallery?${params.toString()}`,
        );
        if (active) setQuizzes(data.quizzes);
      } catch {
        if (active) setError('Gagal memuat galeri kuis.');
      } finally {
        if (active) setLoading(false);
      }
    }
    const timer = setTimeout(load, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [search, filter]);

  function handleJoinSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length >= 4) {
      navigate(`/gabung/${cleaned}`);
    } else {
      navigate('/gabung');
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-14">
      {/* Opening Focal Stage: Systematic Grid "Orticle" Logo + Kahoot-style Centered PIN & Camera QR Box */}
      <section className="flex flex-col items-center justify-center gap-8 py-4 sm:py-6">
        {/* Swiss Systematic Grid Poster Logo Block ("Orticle") */}
        <div className="relative w-full max-w-2xl border border-neutral-900 bg-neutral-900">
          <div className="grid grid-cols-6 gap-px bg-neutral-900">
            {/* Row 1 */}
            <div className="bg-[#FF5500] h-14 sm:h-16 p-2 flex items-end">
              <span className="font-mono text-[10px] font-bold text-white leading-tight">
                01. Kuis
              </span>
            </div>
            <div className="bg-white h-14 sm:h-16 p-2 hidden sm:block" />
            <div className="bg-white h-14 sm:h-16 p-2 col-span-2 sm:col-span-1 flex items-start">
              <span className="font-mono text-[10px] text-neutral-700 leading-tight">
                Sekolah Indonesia
              </span>
            </div>
            <div className="bg-white h-14 sm:h-16 p-2 hidden sm:block" />
            <div className="bg-white h-14 sm:h-16 p-2 col-span-3 sm:col-span-2 flex items-start justify-end text-right">
              <span className="font-mono text-[10px] text-neutral-700 leading-tight">
                Mandiri · Sesi Live · QR
              </span>
            </div>

            {/* Row 2 & 3: Underlying Grid Cells for Center Grid Logo "Orticle" */}
            <div className="bg-white h-14 sm:h-20" />
            <div className="bg-white h-14 sm:h-20" />
            <div className="bg-white h-14 sm:h-20" />
            <div className="bg-white h-14 sm:h-20" />
            <div className="bg-white h-14 sm:h-20" />
            <div className="bg-white h-14 sm:h-20 p-2 flex items-end justify-end">
              <span className="font-mono text-[10px] text-neutral-600 hidden sm:inline">
                4 Tipe Soal
              </span>
            </div>

            <div className="bg-white h-14 sm:h-20 p-2 flex items-end">
              <span className="font-mono text-[10px] text-neutral-600 hidden sm:inline">
                Gratis
              </span>
            </div>
            <div className="bg-white h-14 sm:h-20" />
            <div className="bg-white h-14 sm:h-20" />
            <div className="bg-white h-14 sm:h-20" />
            <div className="bg-white h-14 sm:h-20" />
            <div className="bg-white h-14 sm:h-20" />

            {/* Row 4: Orange Structural Blocks */}
            <div className="bg-white h-12 sm:h-14" />
            <div className="bg-[#FF5500] col-span-2 h-12 sm:h-14" />
            <div className="bg-white h-12 sm:h-14" />
            <div className="bg-[#FF5500] col-span-2 h-12 sm:h-14 p-2 flex items-end justify-end">
              <span className="font-mono text-[10px] font-semibold text-white">
                Ekspor PNG & PDF
              </span>
            </div>
          </div>

          {/* Centered Bold Grid Wordmark "Orticle" spanning across the middle grid rows */}
          <div className="pointer-events-none absolute inset-x-0 top-14 sm:top-16 h-28 sm:h-40 flex items-center justify-center px-4">
            <h1 className="font-display text-6xl sm:text-8xl font-extrabold tracking-tight text-[#FF5500] leading-none select-none drop-shadow-[0_1px_0_rgba(255,255,255,0.95)] dark:drop-shadow-[0_1px_0_rgba(17,17,17,0.95)]">
              Orticle
            </h1>
          </div>
        </div>

        {/* Kahoot-inspired Centered PIN / Code Entry Card + Camera QR Button */}
        <div className="w-full max-w-md bg-white border border-neutral-900 p-5 sm:p-6 space-y-4 shadow-[6px_6px_0_0_#111111]">
          <div className="text-center space-y-1">
            <h2 className="font-display text-lg font-extrabold text-neutral-950">
              Masukkan Kode Kuis
            </h2>
            <p className="text-xs text-neutral-600">
              Tempel kode 6 karakter atau pindai QR dengan kamera
            </p>
          </div>

          <form onSubmit={handleJoinSubmit} className="space-y-3">
            <div className="flex items-stretch gap-2">
              <input
                type="text"
                maxLength={10}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Contoh: K3M4N7"
                aria-label="Kode Kuis"
                className="flex-1 min-w-0 px-4 py-3 text-center text-base font-mono font-bold uppercase tracking-widest bg-white border border-neutral-900 text-neutral-950 placeholder:text-neutral-400 placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
              />
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                aria-label="Pindai QR dengan Kamera"
                title="Pindai QR dengan Kamera"
                className="px-4 py-3 bg-white hover:bg-[#FF5500] text-neutral-950 hover:text-white border border-neutral-900 transition-colors cursor-pointer flex items-center justify-center shrink-0"
              >
                <Camera className="w-5 h-5" />
              </button>
            </div>

            <button
              type="submit"
              className="w-full py-3 px-5 bg-[#FF5500] hover:bg-[#E04800] text-white font-display font-bold text-base border border-neutral-900 transition-colors cursor-pointer"
            >
              Gabung
            </button>
          </form>

          <div className="pt-2 border-t border-neutral-200 flex items-center justify-center gap-4 text-xs font-semibold text-neutral-700">
            <Link
              to="/kuis/baru"
              className="inline-flex items-center gap-1 hover:text-[#FF5500] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Buat Kuis Baru</span>
            </Link>
            <span className="text-neutral-300" aria-hidden="true">·</span>
            <a href="#galeri-publik" className="hover:text-[#FF5500] transition-colors">
              Lihat Galeri Publik
            </a>
          </div>
        </div>
      </section>

      {/* Public Quiz Gallery in Systematic Grid Layout */}
      <section id="galeri-publik" className="pt-8 border-t border-neutral-900 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-extrabold text-neutral-950">
              Galeri Kuis Publik
            </h2>
            <p className="text-sm text-neutral-600 mt-1">
              Kuis terbit yang dapat dikerjakan mandiri atau dijalankan live bersama kelas.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Segmented filter tabs */}
            <div className="flex items-center border border-neutral-900 bg-white">
              {(
                [
                  ['all', 'Semua'],
                  ['official', 'Official'],
                  ['community', 'Komunitas'],
                ] as const
              ).map(([key, label], idx) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    idx > 0 ? 'border-l border-neutral-900' : ''
                  } ${
                    filter === key
                      ? 'bg-[#FF5500] text-white'
                      : 'bg-white text-neutral-800 hover:bg-neutral-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari judul atau pembuat..."
                className="w-full sm:w-60 pl-9 pr-3 py-2 text-sm bg-white border border-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-72 bg-white border border-neutral-900" />
            ))}
          </div>
        ) : error ? (
          <div className="p-6 bg-red-50 border border-neutral-900 text-sm text-red-900">{error}</div>
        ) : quizzes.length === 0 ? (
          <div className="p-10 bg-white border border-neutral-900 text-center space-y-3">
            <BookOpen className="w-8 h-8 text-[#FF5500] mx-auto" />
            <p className="font-bold text-neutral-900">Belum ada kuis publik yang cocok</p>
            <p className="text-sm text-neutral-600">
              Coba kata kunci lain atau buat kuis pertama Anda untuk dibagikan ke kelas.
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {quizzes.map((quiz) => (
              <article
                key={quiz.id}
                className="bg-white border border-neutral-900 flex flex-col hover:shadow-[4px_4px_0_0_#FF5500] transition-shadow"
              >
                <div className="aspect-4/3 bg-neutral-100 border-b border-neutral-900 relative overflow-hidden">
                  {quiz.coverUrl ? (
                    <img
                      src={quiz.coverUrl}
                      alt={quiz.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-[#FF5500] flex flex-col items-center justify-center p-6 text-center text-white">
                      <BookOpen className="w-8 h-8 mb-2" />
                      <span className="font-mono text-lg font-bold tracking-wider">
                        {quiz.code}
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="text-xs text-neutral-600 flex flex-wrap items-center gap-1.5 tabular-nums">
                      {quiz.isOfficial && (
                        <>
                          <span className="font-bold text-[#FF5500]">Official</span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span>{quiz.questionCount} soal</span>
                      <span aria-hidden="true">·</span>
                      <span>{quiz.scoringMode === 'speed' ? 'Skor Cepat' : 'Skor Flat'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-neutral-900">{quiz.code}</span>
                    </div>

                    <h3 className="font-display text-lg font-bold text-neutral-950 leading-snug">
                      {quiz.title}
                    </h3>
                    {quiz.description && (
                      <p className="text-sm text-neutral-600 line-clamp-2">{quiz.description}</p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-neutral-200 flex items-center justify-between gap-3">
                    <span className="text-xs text-neutral-600 truncate">
                      oleh <span className="font-semibold text-neutral-900">{quiz.ownerUsername}</span>
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                      <Link
                        to={`/kuis/${quiz.id}`}
                        className="text-xs font-bold text-neutral-800 hover:text-[#FF5500] whitespace-nowrap"
                      >
                        Detail
                      </Link>
                      <Link
                        to={`/gabung/${quiz.code}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 text-xs font-bold whitespace-nowrap"
                      >
                        <span>Main</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <QrScannerModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        onDetected={(detectedCode) => {
          setJoinCode(detectedCode);
          navigate(`/gabung/${detectedCode}`);
        }}
      />

      <FloatingProfileBar />
    </div>
  );
}
