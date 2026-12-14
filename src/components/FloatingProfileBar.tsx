import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, LogIn, LogOut, Settings, User, UserPlus, BookOpen } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function FloatingProfileBar() {
  const { user, guestSession, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState<'profile' | 'bell' | null>(null);
  const [hiddenOnScroll, setHiddenOnScroll] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    lastScrollYRef.current = Math.max(0, window.scrollY);
    function handleScroll() {
      const currentY = Math.max(0, window.scrollY);
      const delta = currentY - lastScrollYRef.current;

      if (currentY <= 20) {
        setHiddenOnScroll(false);
        lastScrollYRef.current = currentY;
        return;
      }

      if (delta > 6) {
        setHiddenOnScroll(true);
        setMenuOpen(null);
        lastScrollYRef.current = currentY;
      } else if (delta < -6) {
        setHiddenOnScroll(false);
        lastScrollYRef.current = currentY;
      }
    }

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const displayName = user ? user.username : guestSession ? guestSession.nickname : 'Masuk Akun';
  const subLabel = user
    ? user.role === 'moderator'
      ? 'Moderator'
      : 'Akun Aktif'
    : guestSession
      ? 'Mode Tamu'
      : 'Ketuk untuk masuk';

  const avatarInitial = user
    ? user.username.slice(0, 1).toUpperCase()
    : guestSession
      ? guestSession.nickname.slice(0, 1).toUpperCase()
      : null;

  async function handleLogout() {
    setMenuOpen(null);
    await logout();
    navigate('/');
  }

  return (
    <div
      ref={containerRef}
      className={`fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 w-[calc(100vw-2rem)] max-w-[340px] will-change-transform transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
        hiddenOnScroll ? 'translate-y-[calc(100%+2.5rem)] pointer-events-none' : 'translate-y-0'
      }`}
    >
      <div className="relative">
        {/* Compact Profile Options Popover with smooth enter/exit animation */}
        <div
          aria-hidden={menuOpen !== 'profile'}
          className={`absolute bottom-full left-0 mb-2 w-48 bg-[#FFF5EC]/95 dark:bg-[#23160F]/95 backdrop-blur-md border border-[#FF5500]/40 rounded-xl p-1 shadow-lg text-neutral-950 dark:text-neutral-100 text-xs origin-bottom-left transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            menuOpen === 'profile'
              ? 'opacity-100 translate-y-0 scale-100'
              : 'opacity-0 translate-y-2 scale-95 pointer-events-none'
          }`}
        >
          {user ? (
            <div className="flex flex-col">
              <Link
                to="/riwayat"
                tabIndex={menuOpen === 'profile' ? 0 : -1}
                onClick={() => setMenuOpen(null)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#FFE3C8] dark:hover:bg-[#3A2215] font-medium transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5 text-neutral-800 dark:text-neutral-200 shrink-0" />
                <span>Kuis & Riwayat Saya</span>
              </Link>
              <Link
                to="/pengaturan"
                tabIndex={menuOpen === 'profile' ? 0 : -1}
                onClick={() => setMenuOpen(null)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#FFE3C8] dark:hover:bg-[#3A2215] font-medium transition-colors"
              >
                <Settings className="w-3.5 h-3.5 text-neutral-800 dark:text-neutral-200 shrink-0" />
                <span>Pengaturan Akun</span>
              </Link>
              <button
                type="button"
                tabIndex={menuOpen === 'profile' ? 0 : -1}
                onClick={() => void handleLogout()}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#FFE3C8] dark:hover:bg-[#3A2215] font-medium text-left text-red-700 dark:text-red-400 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Keluar</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col">
              <Link
                to="/masuk"
                tabIndex={menuOpen === 'profile' ? 0 : -1}
                onClick={() => setMenuOpen(null)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#FFE3C8] dark:hover:bg-[#3A2215] font-semibold transition-colors"
              >
                <LogIn className="w-3.5 h-3.5 text-neutral-800 dark:text-neutral-200 shrink-0" />
                <span>Masuk ke Akun</span>
              </Link>
              <Link
                to="/daftar"
                tabIndex={menuOpen === 'profile' ? 0 : -1}
                onClick={() => setMenuOpen(null)}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-[#FFE3C8] dark:hover:bg-[#3A2215] font-medium transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5 text-neutral-800 dark:text-neutral-200 shrink-0" />
                <span>Daftar Akun Baru</span>
              </Link>
            </div>
          )}
        </div>

        {/* Bell Popover with smooth enter/exit animation */}
        <div
          aria-hidden={menuOpen !== 'bell'}
          className={`absolute bottom-full right-0 mb-2 w-52 bg-[#FFF5EC]/95 dark:bg-[#23160F]/95 backdrop-blur-md border border-[#FF5500]/40 rounded-xl p-3 shadow-lg text-neutral-950 dark:text-neutral-100 text-xs origin-bottom-right transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            menuOpen === 'bell'
              ? 'opacity-100 translate-y-0 scale-100'
              : 'opacity-0 translate-y-2 scale-95 pointer-events-none'
          }`}
        >
          <p className="font-bold text-neutral-950 dark:text-neutral-100">Notifikasi</p>
          <p className="text-neutral-700 dark:text-neutral-300 mt-1">Belum ada pemberitahuan baru.</p>
        </div>

        {/* Floating Profile Bar (avatar circle gently extends beyond the card box like the reference) */}
        <div className="relative bg-[#FFF0E2]/95 dark:bg-[#23160F]/95 backdrop-blur-md border border-[#FF5500]/35 dark:border-[#FF5500]/50 rounded-3xl h-[52px] sm:h-[56px] pl-1.5 pr-2 shadow-[0_10px_28px_rgba(17,17,17,0.14)] flex items-center justify-between gap-3 overflow-visible">
          {/* Left: Slightly Oversized Circular Avatar + Account Name + Subtitle */}
          <button
            type="button"
            aria-expanded={menuOpen === 'profile'}
            onClick={() => setMenuOpen((prev) => (prev === 'profile' ? null : 'profile'))}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-2xl hover:bg-[#FFE3C8]/50 dark:hover:bg-[#3A2215]/70 pr-2 py-0.5 transition-colors cursor-pointer"
          >
            <div className="-ml-2 -mt-2 -mb-0.5 w-[56px] h-[56px] sm:w-[60px] sm:h-[60px] rounded-full bg-neutral-950 dark:bg-[#FF5500] text-white ring-[3px] ring-[#FFF0E2] dark:ring-[#23160F] flex items-center justify-center shrink-0 font-display font-extrabold text-lg select-none shadow-sm">
              {avatarInitial ? avatarInitial : <User className="w-6 h-6" />}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 text-neutral-950 dark:text-neutral-100">
                <span className="font-display font-bold text-sm sm:text-[15px] leading-tight truncate">
                  {displayName}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-neutral-900 dark:text-neutral-200 shrink-0 transition-transform duration-200 ${
                    menuOpen === 'profile' ? 'rotate-180' : ''
                  }`}
                />
              </div>
              <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-tight truncate mt-0.5">{subLabel}</p>
            </div>
          </button>

          {/* Far Right Corner: Empty Bell Button */}
          <button
            type="button"
            aria-expanded={menuOpen === 'bell'}
            onClick={() => setMenuOpen((prev) => (prev === 'bell' ? null : 'bell'))}
            aria-label="Notifikasi"
            title="Notifikasi"
            className="w-11 h-10 rounded-2xl bg-[#FFE0C2] hover:bg-[#FFD2A6] dark:bg-[#3A2215] dark:hover:bg-[#4D2D1B] text-neutral-950 dark:text-neutral-100 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <Bell className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
