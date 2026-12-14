import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export function AppSettingsPage() {
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex items-center justify-between gap-4 border-b border-neutral-900 pb-5">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-700 hover:text-[#FF5500] transition-colors cursor-pointer mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali</span>
          </button>
          <h1 className="font-display text-2xl font-extrabold text-neutral-950">
            Pengaturan Aplikasi
          </h1>
        </div>
      </div>

      <section className="bg-white border border-neutral-900 p-6 space-y-5 shadow-[6px_6px_0_0_#111111]">
        <div>
          <h2 className="font-display text-lg font-extrabold text-neutral-950">Tema Aplikasi</h2>
          <p className="mt-1 text-sm text-neutral-600">
            Pilih tampilan antarmuka terang atau gelap sesuai kenyamanan Anda.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setTheme('light')}
            aria-pressed={theme === 'light'}
            className={`p-4 border border-neutral-900 text-left transition-colors cursor-pointer flex flex-col justify-between gap-4 ${
              theme === 'light'
                ? 'bg-[#FF5500] text-white'
                : 'bg-white hover:bg-neutral-100 text-neutral-950'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <Sun className="w-5 h-5" />
              {theme === 'light' && <Check className="w-4 h-4 shrink-0" />}
            </div>
            <div>
              <p className="font-display font-bold text-base">Terang</p>
              <p
                className={`text-xs mt-0.5 ${
                  theme === 'light' ? 'text-white/90' : 'text-neutral-600'
                }`}
              >
                Latar putih bersih
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTheme('dark')}
            aria-pressed={theme === 'dark'}
            className={`p-4 border border-neutral-900 text-left transition-colors cursor-pointer flex flex-col justify-between gap-4 ${
              theme === 'dark'
                ? 'bg-[#FF5500] text-white'
                : 'bg-white hover:bg-neutral-100 text-neutral-950'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <Moon className="w-5 h-5" />
              {theme === 'dark' && <Check className="w-4 h-4 shrink-0" />}
            </div>
            <div>
              <p className="font-display font-bold text-base">Gelap</p>
              <p
                className={`text-xs mt-0.5 ${
                  theme === 'dark' ? 'text-white/90' : 'text-neutral-600'
                }`}
              >
                Latar gelap nyaman di mata
              </p>
            </div>
          </button>
        </div>
      </section>
    </div>
  );
}
