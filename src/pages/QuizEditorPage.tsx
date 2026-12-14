import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  ImagePlus,
  Plus,
  Rocket,
  Save,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiRequestError, apiFetch } from '../lib/api';

type QuestionType = 'multiple_choice' | 'true_false' | 'short_answer' | 'image';

interface EditorOption {
  id?: string;
  label: string;
  text: string;
  isCorrect: boolean;
}

interface EditorQuestion {
  localKey: string;
  type: QuestionType;
  prompt: string;
  imageUrl: string | null;
  timeLimitSeconds: number;
  pointsOverride: number | null;
  options: EditorOption[];
  acceptedAnswers: string[];
}

interface EditorQuizState {
  id: string;
  title: string;
  description: string;
  visibility: 'private' | 'public';
  isOfficial: boolean;
  code: string;
  status: 'draft' | 'published' | 'archived' | 'removed';
  version: number;
  scoringMode: 'flat' | 'speed';
  basePoints: number;
  revealMode: 'after_each' | 'at_end';
  deadlineAt: string | null;
  timeLimitMinutes: number | null;
  hasFinishedAttempts: boolean;
  questions: EditorQuestion[];
}

function createEmptyQuestion(type: QuestionType): EditorQuestion {
  const localKey = crypto.randomUUID();
  if (type === 'true_false') {
    return {
      localKey,
      type,
      prompt: '',
      imageUrl: null,
      timeLimitSeconds: 20,
      pointsOverride: null,
      options: [
        { label: 'BENAR', text: 'Benar', isCorrect: true },
        { label: 'SALAH', text: 'Salah', isCorrect: false },
      ],
      acceptedAnswers: [],
    };
  }
  if (type === 'short_answer') {
    return {
      localKey,
      type,
      prompt: '',
      imageUrl: null,
      timeLimitSeconds: 30,
      pointsOverride: null,
      options: [],
      acceptedAnswers: [''],
    };
  }
  return {
    localKey,
    type,
    prompt: '',
    imageUrl: null,
    timeLimitSeconds: 30,
    pointsOverride: null,
    options: [
      { label: 'A', text: '', isCorrect: true },
      { label: 'B', text: '', isCorrect: false },
      { label: 'C', text: '', isCorrect: false },
      { label: 'D', text: '', isCorrect: false },
    ],
    acceptedAnswers: [],
  };
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

export function NewQuizPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  if (loading) {
    return <div className="max-w-xl mx-auto px-4 py-12 text-sm text-neutral-600">Memuat...</div>;
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 bg-white border border-neutral-900 mt-8 p-8 text-center space-y-4 shadow-[6px_6px_0_0_#111111]">
        <h1 className="font-display text-xl font-extrabold text-neutral-950">Masuk untuk Membuat Kuis</h1>
        <p className="text-sm text-neutral-600">
          Pembuat kuis perlu akun gratis agar draf tersimpan dan kode bagikan dapat dikelola.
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

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const data = await apiFetch<{ quiz: { id: string } }>('/api/quizzes', {
        method: 'POST',
        body: JSON.stringify({ title, description, visibility }),
      });
      navigate(`/kuis/${data.quiz.id}/edit`);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Gagal membuat draf kuis.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-10">
      <div className="bg-white border border-neutral-900 p-6 sm:p-8 space-y-6 shadow-[6px_6px_0_0_#111111]">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-neutral-950">Buat Kuis Baru</h1>
          <p className="mt-1 text-sm text-neutral-600">
            Mulai dengan judul dan visibilitas. Soal dan pengaturan lanjutan dapat diubah di editor.
          </p>
        </div>

        {error && (
          <div className="p-3.5 bg-red-50 border border-neutral-900 text-sm text-red-900">{error}</div>
        )}

        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-sm font-bold text-neutral-900 mb-1.5">Judul Kuis</label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Matematika Kelas 8 — Persamaan Linear"
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-neutral-900 mb-1.5">Deskripsi Singkat (Opsional)</label>
            <textarea
              rows={2}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ringkasan materi atau petunjuk pengerjaan untuk siswa..."
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
            />
          </div>

          <div>
            <span className="block text-sm font-bold text-neutral-900 mb-2">Visibilitas Kuis</span>
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  ['public', 'Public', 'Tampil di galeri publik tanpa batas waktu'],
                  ['private', 'Private', 'Hanya lewat kode/QR dengan deadline & batas waktu'],
                ] as const
              ).map(([val, label, desc]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setVisibility(val)}
                  className={`p-3.5 text-left border transition-colors cursor-pointer ${
                    visibility === val
                      ? 'border-neutral-900 bg-[#FF5500] text-white'
                      : 'border-neutral-900 bg-white hover:bg-orange-50 text-neutral-950'
                  }`}
                >
                  <div className="font-bold text-sm">{label}</div>
                  <div className={`text-xs mt-1 ${visibility === val ? 'text-white/90' : 'text-neutral-600'}`}>
                    {desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full py-2.5 px-4 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 font-bold text-sm cursor-pointer"
          >
            {creating ? 'Membuat Draf...' : 'Lanjut ke Editor Soal'}
          </button>
        </form>
      </div>
    </div>
  );
}

export function QuizEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [quiz, setQuiz] = useState<EditorQuizState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [actionError, setActionError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const isInitialMount = useRef(true);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!id) return;
      setLoading(true);
      try {
        const data = await apiFetch<{ quiz: Omit<EditorQuizState, 'questions'> & { questions: Array<Omit<EditorQuestion, 'localKey'>> } }>(
          `/api/quizzes/${id}`,
        );
        if (!active) return;
        setQuiz({
          ...data.quiz,
          questions: data.quiz.questions.map((q) => ({
            ...q,
            localKey: crypto.randomUUID(),
          })),
        });
      } catch (err) {
        if (active) {
          setLoadError(err instanceof ApiRequestError ? err.message : 'Gagal memuat editor kuis.');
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

  const persistQuiz = useCallback(async (state: EditorQuizState): Promise<boolean> => {
    setSaveStatus('saving');
    setActionError(null);
    try {
      await apiFetch(`/api/quizzes/${state.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: state.title.trim() || 'Kuis Tanpa Judul',
          description: state.description,
          visibility: state.visibility,
          scoringMode: state.scoringMode,
          basePoints: state.basePoints,
          revealMode: state.revealMode,
          deadlineAt: state.visibility === 'private' ? state.deadlineAt : null,
          timeLimitMinutes: state.visibility === 'private' ? state.timeLimitMinutes : null,
          questions: state.questions.map((q) => ({
            type: q.type,
            prompt: q.prompt.trim() || 'Pertanyaan baru',
            imageUrl: q.type === 'image' ? q.imageUrl : null,
            timeLimitSeconds: q.timeLimitSeconds,
            pointsOverride: q.pointsOverride,
            options:
              q.type === 'short_answer'
                ? undefined
                : q.options.map((o) => ({
                    label: o.label,
                    text: o.text.trim() || '-',
                    isCorrect: o.isCorrect,
                  })),
            acceptedAnswers: q.type === 'short_answer' ? q.acceptedAnswers : undefined,
          })),
        }),
      });
      setSaveStatus('saved');
      return true;
    } catch (err) {
      setSaveStatus('error');
      setActionError(err instanceof ApiRequestError ? err.message : 'Gagal menyimpan draf.');
      return false;
    }
  }, []);

  useEffect(() => {
    if (!quiz || quiz.isOfficial) return;
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void persistQuiz(quiz);
    }, 900);
    return () => clearTimeout(timer);
  }, [quiz, persistQuiz]);

  async function handlePublish() {
    if (!quiz) return;
    setActionError(null);
    setPublishing(true);
    try {
      const savedOk = await persistQuiz(quiz);
      if (!savedOk) {
        setPublishing(false);
        return;
      }
      await apiFetch(`/api/quizzes/${quiz.id}/publish`, { method: 'POST' });
      navigate(`/kuis/${quiz.id}`);
    } catch (err) {
      setActionError(err instanceof ApiRequestError ? err.message : 'Gagal menerbitkan kuis.');
    } finally {
      setPublishing(false);
    }
  }

  async function handleImageUpload(localKey: string, file: File) {
    setActionError(null);
    setUploadingKey(localKey);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const res = await fetch('/api/uploads/question-image', {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });
      const json = (await res.json()) as {
        success: boolean;
        data: { imageUrl: string } | null;
        error: { message: string } | null;
      };
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Gagal mengunggah gambar.');
      }
      setQuiz((prev) =>
        prev
          ? {
              ...prev,
              questions: prev.questions.map((q) =>
                q.localKey === localKey ? { ...q, imageUrl: json.data!.imageUrl } : q,
              ),
            }
          : prev,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal mengunggah gambar.');
    } finally {
      setUploadingKey(null);
    }
  }

  if (loading) {
    return <div className="max-w-6xl mx-auto px-4 py-12 text-sm text-neutral-600">Memuat editor kuis...</div>;
  }

  if (loadError || !quiz) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12">
        <div className="p-6 bg-red-50 border border-neutral-900 text-sm text-red-900">
          {loadError || 'Kuis tidak ditemukan.'}
        </div>
      </div>
    );
  }

  if (quiz.isOfficial) {
    return (
      <div className="max-w-xl mx-auto px-4 py-12 bg-white border border-neutral-900 mt-8 p-6 space-y-4">
        <h1 className="font-display text-xl font-bold text-neutral-950">Kuis Official Tidak Dapat Disunting</h1>
        <p className="text-sm text-neutral-600">Kuis resmi platform bersifat baca-saja untuk menjaga keaslian materi.</p>
        <Link to={`/kuis/${quiz.id}`} className="inline-flex px-4 py-2 bg-[#FF5500] text-white border border-neutral-900 text-sm font-bold">
          Kembali ke Detail Kuis
        </Link>
      </div>
    );
  }

  function updateQuestion(localKey: string, updater: (q: EditorQuestion) => EditorQuestion) {
    setQuiz((prev) =>
      prev ? { ...prev, questions: prev.questions.map((q) => (q.localKey === localKey ? updater(q) : q)) } : prev,
    );
  }

  function moveQuestion(index: number, delta: -1 | 1) {
    setQuiz((prev) => {
      if (!prev) return prev;
      const target = index + delta;
      if (target < 0 || target >= prev.questions.length) return prev;
      const copy = [...prev.questions];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return { ...prev, questions: copy };
    });
  }

  function deleteQuestion(localKey: string) {
    setQuiz((prev) => {
      if (!prev || prev.questions.length <= 1) return prev;
      return { ...prev, questions: prev.questions.filter((q) => q.localKey !== localKey) };
    });
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="bg-white border border-neutral-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-neutral-600 flex items-center gap-2 tabular-nums">
            <span>Status: {quiz.status === 'published' ? 'Terbit' : quiz.status === 'archived' ? 'Diarsipkan' : 'Draf'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono font-bold">{quiz.code}</span>
            <span aria-hidden="true">·</span>
            <span>Versi {quiz.version}</span>
            <span aria-hidden="true">·</span>
            <span className={saveStatus === 'error' ? 'text-red-700 font-bold' : 'text-emerald-700 font-bold'}>
              {saveStatus === 'saving'
                ? 'Menyimpan...'
                : saveStatus === 'saved'
                ? 'Tersimpan otomatis'
                : saveStatus === 'error'
                ? 'Gagal menyimpan'
                : 'Siap'}
            </span>
          </div>
          <h1 className="font-display text-xl font-extrabold text-neutral-950 mt-1">Editor Kuis</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to={`/kuis/${quiz.id}`}
            className="px-3.5 py-2 text-sm font-bold text-neutral-900 border border-neutral-900 bg-white hover:bg-neutral-100"
          >
            Pratinjau & QR
          </Link>
          <button
            type="button"
            onClick={() => void persistQuiz(quiz)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-bold text-neutral-900 border border-neutral-900 bg-white hover:bg-neutral-100 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Simpan Draf</span>
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={handlePublish}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-bold text-white bg-[#FF5500] hover:bg-[#E04800] border border-neutral-900 cursor-pointer"
          >
            <Rocket className="w-4 h-4" />
            <span>{publishing ? 'Menerbitkan...' : 'Publikasikan'}</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="p-4 bg-red-50 border border-neutral-900 text-sm text-red-900 flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 bg-white border border-neutral-900 p-5 space-y-4">
          <h2 className="font-display text-base font-extrabold text-neutral-950">Pengaturan Kuis</h2>

          <div>
            <label className="block text-xs font-bold text-neutral-800 mb-1">Judul Kuis</label>
            <input
              type="text"
              value={quiz.title}
              onChange={(e) => setQuiz({ ...quiz, title: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-neutral-900"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-800 mb-1">Deskripsi</label>
            <textarea
              rows={2}
              value={quiz.description}
              onChange={(e) => setQuiz({ ...quiz, description: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-neutral-900"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-800 mb-1">Visibilitas</label>
            <select
              value={quiz.visibility}
              onChange={(e) => {
                const vis = e.target.value as 'public' | 'private';
                setQuiz({
                  ...quiz,
                  visibility: vis,
                  deadlineAt:
                    vis === 'private'
                      ? quiz.deadlineAt || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
                      : null,
                  timeLimitMinutes: vis === 'private' ? quiz.timeLimitMinutes || 30 : null,
                });
              }}
              className="w-full px-3 py-2 text-sm border border-neutral-900 bg-white"
            >
              <option value="public">Public (tampil di galeri, tanpa deadline)</option>
              <option value="private">Private (kode/QR saja, wajib deadline)</option>
            </select>
          </div>

          {quiz.visibility === 'private' && (
            <div className="p-3.5 bg-orange-50 border border-neutral-900 space-y-3">
              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  Deadline Kuis Private
                </label>
                <input
                  type="datetime-local"
                  value={toDatetimeLocalValue(quiz.deadlineAt)}
                  onChange={(e) =>
                    setQuiz({
                      ...quiz,
                      deadlineAt: e.target.value ? new Date(e.target.value).toISOString() : null,
                    })
                  }
                  className="w-full px-3 py-2 text-xs border border-neutral-900 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-800 mb-1">
                  Batas Waktu Pengerjaan (menit)
                </label>
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={quiz.timeLimitMinutes ?? 30}
                  onChange={(e) =>
                    setQuiz({ ...quiz, timeLimitMinutes: Math.max(1, Number(e.target.value) || 30) })
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-neutral-900 bg-white"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-neutral-800 mb-1">
              Mode Skor {quiz.hasFinishedAttempts ? '(Terkunci)' : ''}
            </label>
            <select
              disabled={quiz.hasFinishedAttempts}
              value={quiz.scoringMode}
              onChange={(e) => setQuiz({ ...quiz, scoringMode: e.target.value as 'flat' | 'speed' })}
              className="w-full px-3 py-2 text-sm border border-neutral-900 bg-white disabled:bg-neutral-100"
            >
              <option value="flat">Skor Flat (poin tetap per benar)</option>
              <option value="speed">Skor Cepat (berdasarkan sisa waktu)</option>
            </select>
            {quiz.hasFinishedAttempts && (
              <p className="mt-1 text-xs text-neutral-500">
                Mode skor tidak dapat diubah karena sudah ada percobaan yang selesai.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-800 mb-1">
              Poin Dasar Per Soal (10–1000)
            </label>
            <input
              type="number"
              min={10}
              max={1000}
              value={quiz.basePoints}
              onChange={(e) =>
                setQuiz({
                  ...quiz,
                  basePoints: Math.min(1000, Math.max(10, Number(e.target.value) || 100)),
                })
              }
              className="w-full px-3 py-2 text-sm font-mono border border-neutral-900"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-800 mb-1">
              Tampilkan Kunci Jawaban
            </label>
            <select
              value={quiz.revealMode}
              onChange={(e) =>
                setQuiz({ ...quiz, revealMode: e.target.value as 'after_each' | 'at_end' })
              }
              className="w-full px-3 py-2 text-sm border border-neutral-900 bg-white"
            >
              <option value="after_each">Setiap selesai menjawab soal</option>
              <option value="at_end">Di akhir setelah kuis selesai</option>
            </select>
          </div>
        </aside>

        <div className="lg:col-span-8 space-y-5">
          {quiz.questions.map((q, index) => (
            <div key={q.localKey} className="bg-white border border-neutral-900 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm font-extrabold text-[#FF5500] tabular-nums">
                    Soal #{index + 1}
                  </span>
                  <select
                    value={q.type}
                    onChange={(e) => {
                      const nextType = e.target.value as QuestionType;
                      const fresh = createEmptyQuestion(nextType);
                      updateQuestion(q.localKey, (curr) => ({
                        ...fresh,
                        localKey: curr.localKey,
                        prompt: curr.prompt,
                        timeLimitSeconds: curr.timeLimitSeconds,
                      }));
                    }}
                    className="px-2.5 py-1.5 text-xs font-bold border border-neutral-900 bg-white"
                  >
                    <option value="multiple_choice">Pilihan Ganda (A–D)</option>
                    <option value="true_false">Benar / Salah</option>
                    <option value="short_answer">Jawaban Singkat</option>
                    <option value="image">Soal Bergambar</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => moveQuestion(index, -1)}
                    disabled={index === 0}
                    title="Naikkan urutan"
                    className="p-1.5 text-neutral-700 hover:bg-neutral-100 border border-neutral-900 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveQuestion(index, 1)}
                    disabled={index === quiz.questions.length - 1}
                    title="Turunkan urutan"
                    className="p-1.5 text-neutral-700 hover:bg-neutral-100 border border-neutral-900 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteQuestion(q.localKey)}
                    disabled={quiz.questions.length <= 1}
                    title="Hapus soal"
                    className="p-1.5 text-red-700 hover:bg-red-50 border border-neutral-900 disabled:opacity-30 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-12 gap-4">
                <div className="sm:col-span-9">
                  <label className="block text-xs font-bold text-neutral-800 mb-1">Pertanyaan</label>
                  <textarea
                    rows={2}
                    value={q.prompt}
                    onChange={(e) =>
                      updateQuestion(q.localKey, (curr) => ({ ...curr, prompt: e.target.value }))
                    }
                    placeholder="Tulis pertanyaan soal di sini..."
                    className="w-full px-3 py-2 text-sm border border-neutral-900"
                  />
                </div>
                <div className="sm:col-span-3 space-y-2">
                  <div>
                    <label className="block text-xs font-bold text-neutral-800 mb-1">Timer (dtk)</label>
                    <input
                      type="number"
                      min={5}
                      max={300}
                      value={q.timeLimitSeconds}
                      onChange={(e) =>
                        updateQuestion(q.localKey, (curr) => ({
                          ...curr,
                          timeLimitSeconds: Math.min(300, Math.max(5, Number(e.target.value) || 30)),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono border border-neutral-900"
                    />
                  </div>
                </div>
              </div>

              {q.type === 'image' && (
                <div className="p-3.5 bg-orange-50 border border-neutral-900 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-neutral-800">
                      Gambar Soal (JPG/PNG/WebP, maks. 2 MB)
                    </span>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-white border border-neutral-900 hover:bg-neutral-100 cursor-pointer">
                      <ImagePlus className="w-4 h-4 text-[#FF5500]" />
                      <span>{uploadingKey === q.localKey ? 'Mengunggah...' : 'Pilih Gambar'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleImageUpload(q.localKey, file);
                        }}
                      />
                    </label>
                  </div>
                  {q.imageUrl && (
                    <img
                      src={q.imageUrl}
                      alt={`Ilustrasi soal ${index + 1}`}
                      referrerPolicy="no-referrer"
                      className="max-h-56 border border-neutral-900 object-contain bg-white"
                    />
                  )}
                </div>
              )}

              {q.type === 'short_answer' ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-neutral-800">
                      Variasi Jawaban Diterima (huruf besar-kecil & tanda baca akhir diabaikan)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateQuestion(q.localKey, (curr) => ({
                          ...curr,
                          acceptedAnswers: [...curr.acceptedAnswers, ''],
                        }))
                      }
                      className="text-xs font-bold text-[#FF5500] hover:underline cursor-pointer"
                    >
                      + Tambah Variasi
                    </button>
                  </div>
                  {q.acceptedAnswers.map((ans, aIdx) => (
                    <div key={aIdx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={ans}
                        onChange={(e) =>
                          updateQuestion(q.localKey, (curr) => ({
                            ...curr,
                            acceptedAnswers: curr.acceptedAnswers.map((v, i) =>
                              i === aIdx ? e.target.value : v,
                            ),
                          }))
                        }
                        placeholder={`Jawaban benar #${aIdx + 1}`}
                        className="flex-1 px-3 py-2 text-sm border border-neutral-900"
                      />
                      {q.acceptedAnswers.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestion(q.localKey, (curr) => ({
                              ...curr,
                              acceptedAnswers: curr.acceptedAnswers.filter((_, i) => i !== aIdx),
                            }))
                          }
                          className="p-2 text-red-700 hover:bg-red-50 border border-neutral-900 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {q.options.map((opt, oIdx) => (
                    <div
                      key={oIdx}
                      className={`p-3 border flex items-center gap-2.5 ${
                        opt.isCorrect ? 'border-emerald-700 bg-emerald-50/70' : 'border-neutral-900 bg-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          updateQuestion(q.localKey, (curr) => ({
                            ...curr,
                            options: curr.options.map((o, i) => ({
                              ...o,
                              isCorrect: i === oIdx,
                            })),
                          }))
                        }
                        title="Tandai sebagai jawaban benar"
                        className={`w-7 h-7 flex items-center justify-center text-xs font-bold shrink-0 cursor-pointer border border-neutral-900 transition-colors ${
                          opt.isCorrect
                            ? 'bg-emerald-600 text-white'
                            : 'bg-neutral-100 text-neutral-800 hover:bg-neutral-200'
                        }`}
                      >
                        {opt.isCorrect ? <Check className="w-4 h-4" /> : opt.label}
                      </button>

                      {q.type === 'true_false' ? (
                        <span className="text-sm font-bold text-neutral-950">{opt.text}</span>
                      ) : (
                        <input
                          type="text"
                          value={opt.text}
                          onChange={(e) =>
                            updateQuestion(q.localKey, (curr) => ({
                              ...curr,
                              options: curr.options.map((o, i) =>
                                i === oIdx ? { ...o, text: e.target.value } : o,
                              ),
                            }))
                          }
                          placeholder={`Opsi ${opt.label}`}
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-sm bg-white border border-neutral-300"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}

          <div className="bg-white border border-neutral-900 p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-bold text-neutral-900">Tambah Soal Baru:</span>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['multiple_choice', 'Pilihan Ganda'],
                  ['true_false', 'Benar / Salah'],
                  ['short_answer', 'Jawaban Singkat'],
                  ['image', 'Soal Bergambar'],
                ] as const
              ).map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  disabled={quiz.questions.length >= 100}
                  onClick={() =>
                    setQuiz((prev) =>
                      prev ? { ...prev, questions: [...prev.questions, createEmptyQuestion(t)] } : prev,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-neutral-950 bg-white hover:bg-[#FF5500] hover:text-white border border-neutral-900 cursor-pointer disabled:opacity-40 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
