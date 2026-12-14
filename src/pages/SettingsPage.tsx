import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Download, KeyRound, LogOut, MailCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiRequestError, apiFetch, formatWibDateTime } from '../lib/api';

export function SettingsPage() {
  const navigate = useNavigate();
  const { user, unverifiedEmailWarning, loading, refreshAuth, logout } = useAuth();

  const [emailInput, setEmailInput] = useState(user?.email ?? '');
  const [verifyToken, setVerifyToken] = useState('');
  const [devVerifyToken, setDevVerifyToken] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (loading) {
    return <div className="max-w-3xl mx-auto px-4 py-12 text-sm text-neutral-600">Memuat pengaturan...</div>;
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 text-center bg-white border border-neutral-900 mt-8 p-8 shadow-[6px_6px_0_0_#111111]">
        <h1 className="font-display text-xl font-extrabold text-neutral-950">Masuk Diperlukan</h1>
        <p className="mt-2 text-sm text-neutral-600">Masuk ke akun untuk mengelola pengaturan dan data pribadi Anda.</p>
        <Link
          to="/masuk"
          className="mt-5 inline-flex px-5 py-2.5 bg-[#FF5500] text-white border border-neutral-900 text-sm font-bold"
        >
          Masuk
        </Link>
      </div>
    );
  }

  async function handleSaveEmail(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const data = await apiFetch<{ devVerificationToken: string; message: string }>('/api/auth/email', {
        method: 'POST',
        body: JSON.stringify({ email: emailInput }),
      });
      setDevVerifyToken(data.devVerificationToken);
      setVerifyToken(data.devVerificationToken);
      setStatusMessage(data.message);
      await refreshAuth();
    } catch (err) {
      setErrorMessage(err instanceof ApiRequestError ? err.message : 'Gagal menyimpan email.');
    }
  }

  async function handleVerifyEmail(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await apiFetch('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token: verifyToken }),
      });
      setDevVerifyToken(null);
      setVerifyToken('');
      setStatusMessage('Email berhasil diverifikasi.');
      await refreshAuth();
    } catch (err) {
      setErrorMessage(err instanceof ApiRequestError ? err.message : 'Gagal memverifikasi email.');
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setStatusMessage(res.message);
    } catch (err) {
      setErrorMessage(err instanceof ApiRequestError ? err.message : 'Gagal mengganti kata sandi.');
    }
  }

  async function handleDownloadMyData() {
    setErrorMessage(null);
    try {
      const data = await apiFetch<Record<string, unknown>>('/api/auth/my-data');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `orticle-data-${user!.username}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMessage(err instanceof ApiRequestError ? err.message : 'Gagal mengunduh data.');
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    try {
      await apiFetch('/api/auth/delete-account', {
        method: 'POST',
        body: JSON.stringify({ password: deletePassword }),
      });
      await refreshAuth();
      navigate('/');
    } catch (err) {
      setErrorMessage(err instanceof ApiRequestError ? err.message : 'Gagal menghapus akun.');
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-900 pb-6">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-neutral-950">Pengaturan Akun</h1>
          <p className="mt-1 text-sm text-neutral-600">
            {user.username} · Peran {user.role === 'moderator' ? 'Moderator' : 'Pengguna'} · Bergabung {formatWibDateTime(user.createdAt)}
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-bold text-neutral-900 bg-white border border-neutral-900 hover:bg-neutral-100 cursor-pointer self-start"
        >
          <LogOut className="w-4 h-4" />
          <span>Keluar</span>
        </button>
      </div>

      {unverifiedEmailWarning && (
        <div className="p-4 bg-amber-50 border border-neutral-900 text-amber-950 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-bold">Peringatan Pemulihan Akun</p>
            <p className="mt-0.5 text-amber-900">
              Akun ini tidak bisa dipulihkan kalau kata sandi lupa karena belum memiliki email yang terverifikasi.
            </p>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="p-3.5 bg-emerald-50 border border-neutral-900 text-sm text-emerald-900">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="p-3.5 bg-red-50 border border-neutral-900 text-sm text-red-900">
          {errorMessage}
        </div>
      )}

      <section className="bg-white border border-neutral-900 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <MailCheck className="w-5 h-5 text-[#FF5500]" />
          <h2 className="font-display text-lg font-extrabold text-neutral-950">Email Pemulihan (Opsional)</h2>
        </div>
        <p className="text-sm text-neutral-600">
          Status saat ini:{' '}
          {user.emailVerifiedAt ? (
            <span className="font-bold text-emerald-700">
              Terverifikasi ({user.email})
            </span>
          ) : user.email ? (
            <span className="font-bold text-amber-700">
              Menunggu verifikasi ({user.email})
            </span>
          ) : (
            <span className="text-neutral-800 font-semibold">Belum diisi</span>
          )}
        </p>

        <form onSubmit={handleSaveEmail} className="flex flex-col sm:flex-row gap-3">
          <input
            type="email"
            required
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="nama@sekolah.sch.id"
            className="flex-1 px-3.5 py-2 text-sm border border-neutral-900"
          />
          <button
            type="submit"
            className="px-4 py-2 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 text-sm font-bold cursor-pointer whitespace-nowrap"
          >
            Simpan & Buat Token Verifikasi
          </button>
        </form>

        {(devVerifyToken || (user.email && !user.emailVerifiedAt)) && (
          <form onSubmit={handleVerifyEmail} className="pt-2 border-t border-neutral-200 space-y-3">
            {devVerifyToken && (
              <p className="text-xs font-mono bg-neutral-100 p-2.5 border border-neutral-900 break-all">
                Token verifikasi pratinjau: {devVerifyToken}
              </p>
            )}
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                required
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                placeholder="Tempel token verifikasi"
                className="flex-1 px-3.5 py-2 text-sm font-mono border border-neutral-900"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white border border-neutral-900 text-sm font-bold cursor-pointer"
              >
                Verifikasi Email
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="bg-white border border-neutral-900 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-[#FF5500]" />
          <h2 className="font-display text-lg font-extrabold text-neutral-950">Ubah Kata Sandi</h2>
        </div>
        <form onSubmit={handleChangePassword} className="grid sm:grid-cols-2 gap-4">
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Kata sandi saat ini"
            className="px-3.5 py-2 text-sm border border-neutral-900"
          />
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Kata sandi baru (min. 8 karakter)"
            className="px-3.5 py-2 text-sm border border-neutral-900"
          />
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="px-4 py-2 bg-neutral-950 hover:bg-neutral-800 text-white border border-neutral-900 text-sm font-bold cursor-pointer"
            >
              Perbarui Kata Sandi
            </button>
          </div>
        </form>
      </section>

      <section className="bg-white border border-neutral-900 p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-extrabold text-neutral-950">Data Saya (Hak Subjek Data)</h2>
          <p className="mt-1 text-sm text-neutral-600">
            Unduh salinan lengkap data akun, persetujuan, daftar kuis, dan riwayat percobaan Anda dalam format JSON, atau ajukan penghapusan akun.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadMyData}
          className="inline-flex items-center gap-2 px-4 py-2 border border-neutral-900 bg-white hover:bg-neutral-100 text-neutral-900 text-sm font-bold cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Unduh Data Saya (JSON)</span>
        </button>

        <form onSubmit={handleDeleteAccount} className="pt-4 border-t border-neutral-200 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-red-700">
            <Trash2 className="w-4 h-4" />
            <span>Hapus Akun</span>
          </div>
          <p className="text-xs text-neutral-600">
            Akun akan langsung dinonaktifkan, riwayat hasil kuis dianonimkan, dan data akun dijadwalkan hapus permanen dalam 30 hari.
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="password"
              required
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Masukkan kata sandi untuk konfirmasi"
              className="flex-1 px-3.5 py-2 text-sm border border-neutral-900"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white border border-neutral-900 text-sm font-bold cursor-pointer whitespace-nowrap"
            >
              Nonaktifkan & Hapus Akun
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
