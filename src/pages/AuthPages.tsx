import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiRequestError, apiFetch } from '../lib/api';

export function LoginPage() {
  const navigate = useNavigate();
  const { guestSession, refreshAuth } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      await refreshAuth();
      navigate('/riwayat');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Gagal masuk ke akun.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="bg-white border border-neutral-900 p-6 sm:p-8 shadow-[6px_6px_0_0_#111111]">
        <h1 className="font-display text-2xl font-extrabold text-neutral-950">Masuk ke Orticle</h1>
        <p className="mt-1.5 text-sm text-neutral-600">
          Gunakan username dan kata sandi akun Anda.
        </p>

        {guestSession && (
          <div className="mt-4 p-3.5 bg-orange-50 border border-neutral-900 text-xs text-neutral-900">
            Sesi tamu aktif (<span className="font-bold">{guestSession.nickname}</span>) akan digabungkan ke akun Anda saat masuk.
          </div>
        )}

        {error && (
          <div className="mt-4 p-3.5 bg-red-50 border border-neutral-900 text-sm text-red-900 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-700" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-username" className="block text-sm font-bold text-neutral-900 mb-1.5">
              Username
            </label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Contoh: budi_sma1"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="login-password" className="block text-sm font-bold text-neutral-900">
                Kata sandi
              </label>
              <Link to="/lupa-password" className="text-xs font-bold text-[#FF5500] hover:underline">
                Lupa kata sandi?
              </Link>
            </div>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 bg-[#FF5500] hover:bg-[#E04800] disabled:opacity-60 text-white border border-neutral-900 font-bold text-sm transition-colors cursor-pointer"
          >
            {submitting ? 'Memproses...' : 'Masuk'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-neutral-600">
          Belum punya akun?{' '}
          <Link to="/daftar" className="font-bold text-[#FF5500] hover:underline">
            Daftar gratis
          </Link>
        </p>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const { guestSession, refreshAuth } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [devToken, setDevToken] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!consentAccepted) {
      setError('Anda harus menyetujui pernyataan perlindungan data sebelum mendaftar.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await apiFetch<{ devVerificationToken: string | null }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username,
          password,
          email: email.trim() || undefined,
          consentAccepted: true,
        }),
      });
      await refreshAuth();
      if (data.devVerificationToken) {
        setDevToken(data.devVerificationToken);
      } else {
        navigate('/riwayat');
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Gagal membuat akun.');
    } finally {
      setSubmitting(false);
    }
  }

  if (devToken) {
    return (
      <div className="max-w-md mx-auto px-4 py-12">
        <div className="bg-white border border-neutral-900 p-6 sm:p-8 shadow-[6px_6px_0_0_#111111] space-y-4">
          <div className="flex items-center gap-2 text-emerald-700 font-bold">
            <CheckCircle2 className="w-5 h-5" />
            <span>Akun berhasil dibuat</span>
          </div>
          <p className="text-sm text-neutral-700">
            Karena penyedia email otomatis belum dihubungkan, gunakan token verifikasi berikut di halaman Pengaturan untuk memverifikasi email Anda:
          </p>
          <div className="p-3 bg-neutral-100 border border-neutral-900 font-mono text-xs break-all select-all text-neutral-950">
            {devToken}
          </div>
          <button
            type="button"
            onClick={() => navigate('/pengaturan')}
            className="w-full py-2.5 px-4 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 font-bold text-sm cursor-pointer"
          >
            Lanjut ke Pengaturan
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto px-4 py-12">
      <div className="bg-white border border-neutral-900 p-6 sm:p-8 shadow-[6px_6px_0_0_#111111]">
        <h1 className="font-display text-2xl font-extrabold text-neutral-950">Daftar Akun Orticle</h1>
        <p className="mt-1.5 text-sm text-neutral-600">
          Simpan kuis buatan Anda dan lihat seluruh riwayat hasil pengerjaan.
        </p>

        {guestSession && (
          <div className="mt-4 p-3.5 bg-orange-50 border border-neutral-900 text-xs text-neutral-900">
            Riwayat bermain tamu (<span className="font-bold">{guestSession.nickname}</span>) akan dipindahkan otomatis ke akun baru ini.
          </div>
        )}

        {error && (
          <div className="mt-4 p-3.5 bg-red-50 border border-neutral-900 text-sm text-red-900 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-700" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="reg-username" className="block text-sm font-bold text-neutral-900 mb-1.5">
              Username
            </label>
            <input
              id="reg-username"
              type="text"
              required
              minLength={3}
              maxLength={20}
              pattern="[a-zA-Z0-9_]+"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="3–20 karakter (huruf, angka, atau _)"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
            />
          </div>

          <div>
            <label htmlFor="reg-password" className="block text-sm font-bold text-neutral-900 mb-1.5">
              Kata sandi
            </label>
            <input
              id="reg-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-sm font-bold text-neutral-900 mb-1.5">
              Email (opsional)
            </label>
            <input
              id="reg-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Hanya dipakai jika lupa kata sandi"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
            />
            <p className="mt-1 text-xs text-neutral-600">
              Email tidak dipakai untuk login dan tidak pernah digunakan untuk iklan.
            </p>
          </div>

          <div className="p-4 bg-orange-50 border border-neutral-900 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-neutral-950">
              <ShieldCheck className="w-4 h-4 text-[#FF5500] shrink-0" />
              <span>Perlindungan Data Siswa (UU 27/2022)</span>
            </div>
            <p className="text-xs text-neutral-700 leading-relaxed">
              Orticle hanya menyimpan username, kata sandi terenkripsi, hasil kuis, dan email opsional. Kami tidak meminta nama lengkap, tanggal lahir, atau nomor telepon. Jika Anda berusia di bawah 18 tahun, pastikan orang tua atau wali mengetahui pendaftaran ini.
            </p>
            <label className="flex items-start gap-2.5 text-xs text-neutral-900 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 border-neutral-900 text-[#FF5500] focus:ring-[#FF5500]"
              />
              <span>
                Saya (dan orang tua/wali jika di bawah 18 tahun) menyetujui{' '}
                <Link to="/kebijakan-privasi" className="text-[#FF5500] font-bold underline">
                  Kebijakan Privasi
                </Link>{' '}
                dan{' '}
                <Link to="/syarat-layanan" className="text-[#FF5500] font-bold underline">
                  Syarat Layanan
                </Link>
                .
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 bg-[#FF5500] hover:bg-[#E04800] disabled:opacity-60 text-white border border-neutral-900 font-bold text-sm transition-colors cursor-pointer"
          >
            {submitting ? 'Mendaftarkan...' : 'Buat Akun'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-neutral-600">
          Sudah punya akun?{' '}
          <Link to="/masuk" className="font-bold text-[#FF5500] hover:underline">
            Masuk di sini
          </Link>
        </p>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [devToken, setDevToken] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleRequest(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      const data = await apiFetch<{ message: string; devResetToken: string | null }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ username, email }),
        },
      );
      setMessage(data.message);
      setDevToken(data.devResetToken);
      if (data.devResetToken) {
        setToken(data.devResetToken);
      }
      setStep('reset');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Gagal mengirim permintaan.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword }),
      });
      navigate('/masuk');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Gagal mengatur ulang kata sandi.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="bg-white border border-neutral-900 p-6 sm:p-8 shadow-[6px_6px_0_0_#111111]">
        <h1 className="font-display text-2xl font-extrabold text-neutral-950">Pemulihan Kata Sandi</h1>
        <p className="mt-1.5 text-sm text-neutral-600">
          Pemulihan hanya tersedia bagi akun yang memiliki email terverifikasi.
        </p>

        {error && (
          <div className="mt-4 p-3.5 bg-red-50 border border-neutral-900 text-sm text-red-900">
            {error}
          </div>
        )}

        {message && (
          <div className="mt-4 p-3.5 bg-orange-50 border border-neutral-900 text-sm text-neutral-900 space-y-2">
            <p>{message}</p>
            {devToken && (
              <p className="font-mono text-xs bg-white p-2 border border-neutral-900 break-all">
                Token pratinjau: {devToken}
              </p>
            )}
          </div>
        )}

        {step === 'request' ? (
          <form onSubmit={handleRequest} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-bold text-neutral-900 mb-1.5">Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-neutral-900"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-neutral-900 mb-1.5">Email Terverifikasi</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-neutral-900"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 font-bold text-sm cursor-pointer"
            >
              {submitting ? 'Memeriksa...' : 'Kirim Token Pemulihan'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleReset} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-bold text-neutral-900 mb-1.5">Token Pemulihan (60 menit)</label>
              <input
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-neutral-900"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-neutral-900 mb-1.5">Kata Sandi Baru</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-neutral-900"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 font-bold text-sm cursor-pointer"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
