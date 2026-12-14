/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AppSettingsPage } from './pages/AppSettingsPage';
import { AttemptResultPage } from './pages/AttemptResultPage';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AuthPages';
import { GalleryPage } from './pages/GalleryPage';
import { HistoryPage } from './pages/HistoryPage';
import { JoinPage } from './pages/JoinPage';
import { PrivacyPolicyPage, TermsPage } from './pages/LegalPages';
import { LiveSessionPage } from './pages/LiveSessionPage';
import { PlaySelfPacedPage } from './pages/PlaySelfPacedPage';
import { QuizDetailPage } from './pages/QuizDetailPage';
import { NewQuizPage, QuizEditorPage } from './pages/QuizEditorPage';
import { QuizResultsPage } from './pages/QuizResultsPage';
import { SettingsPage } from './pages/SettingsPage';

function NotFoundPage() {
  return (
    <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
      <p className="font-mono text-sm font-bold text-[#FF5500]">404</p>
      <h1 className="font-display text-2xl font-extrabold text-neutral-950">
        Halaman Tidak Ditemukan
      </h1>
      <p className="text-sm text-neutral-600">
        Tautan kuis atau halaman yang Anda tuju tidak tersedia atau sudah dipindahkan.
      </p>
      <Link
        to="/"
        className="inline-flex items-center px-5 py-2.5 bg-[#FF5500] hover:bg-[#E04800] text-white border border-neutral-900 text-sm font-bold"
      >
        Kembali ke Galeri Kuis
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <Layout>
            <Routes>
              <Route path="/" element={<GalleryPage />} />
              <Route path="/kuis" element={<GalleryPage />} />
              <Route path="/kuis/baru" element={<NewQuizPage />} />
              <Route path="/kuis/:id/edit" element={<QuizEditorPage />} />
              <Route path="/kuis/:id/hasil" element={<QuizResultsPage />} />
              <Route path="/kuis/:id" element={<QuizDetailPage />} />
              <Route path="/gabung" element={<JoinPage />} />
              <Route path="/gabung/:kode" element={<JoinPage />} />
              <Route path="/main/:attemptId" element={<PlaySelfPacedPage />} />
              <Route path="/live/:sessionId" element={<LiveSessionPage />} />
              <Route path="/hasil/:attemptId" element={<AttemptResultPage />} />
              <Route path="/riwayat" element={<HistoryPage />} />
              <Route path="/masuk" element={<LoginPage />} />
              <Route path="/daftar" element={<RegisterPage />} />
              <Route path="/lupa-password" element={<ForgotPasswordPage />} />
              <Route path="/pengaturan" element={<SettingsPage />} />
              <Route path="/setelan" element={<AppSettingsPage />} />
              <Route path="/kebijakan-privasi" element={<PrivacyPolicyPage />} />
              <Route path="/syarat-layanan" element={<TermsPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Layout>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
