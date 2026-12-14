import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Settings } from 'lucide-react';

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-systematic-grid text-neutral-950">
      {/* Top Bar Contract: brand on left, nav links in center, settings icon on top-right */}
      <header className="sticky top-0 z-30 bg-white border-b border-neutral-900">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="font-display text-xl font-extrabold tracking-tight text-neutral-950 whitespace-nowrap shrink-0"
          >
            Orticle
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-neutral-700">
            <NavLink
              to="/kuis"
              end
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  isActive
                    ? 'border-[#FF5500] text-neutral-950 font-bold'
                    : 'border-transparent hover:text-neutral-950'
                }`
              }
            >
              Galeri
            </NavLink>
            <NavLink
              to="/gabung"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  isActive
                    ? 'border-[#FF5500] text-neutral-950 font-bold'
                    : 'border-transparent hover:text-neutral-950'
                }`
              }
            >
              Gabung
            </NavLink>
            <NavLink
              to="/kuis/baru"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  isActive
                    ? 'border-[#FF5500] text-neutral-950 font-bold'
                    : 'border-transparent hover:text-neutral-950'
                }`
              }
            >
              Buat Kuis
            </NavLink>
            <NavLink
              to="/riwayat"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  isActive
                    ? 'border-[#FF5500] text-neutral-950 font-bold'
                    : 'border-transparent hover:text-neutral-950'
                }`
              }
            >
              Kuis & Riwayat
            </NavLink>
          </nav>

          <div className="flex items-center shrink-0">
            <NavLink
              to="/setelan"
              aria-label="Pengaturan Aplikasi"
              title="Pengaturan Aplikasi"
              className={({ isActive }) =>
                `w-10 h-10 inline-flex items-center justify-center border border-neutral-900 transition-colors shrink-0 ${
                  isActive
                    ? 'bg-[#FF5500] text-white'
                    : 'bg-white text-neutral-950 hover:bg-[#FF5500] hover:text-white'
                }`
              }
            >
              <Settings className="w-5 h-5" />
            </NavLink>
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav className="md:hidden border-t border-neutral-900 px-4 py-2 flex items-center justify-between gap-4 overflow-x-auto text-xs font-semibold text-neutral-800 bg-white">
          <NavLink to="/kuis" end className="whitespace-nowrap shrink-0 py-1">
            Galeri
          </NavLink>
          <NavLink to="/gabung" className="whitespace-nowrap shrink-0 py-1">
            Gabung
          </NavLink>
          <NavLink to="/kuis/baru" className="whitespace-nowrap shrink-0 py-1">
            Buat Kuis
          </NavLink>
          <NavLink to="/riwayat" className="whitespace-nowrap shrink-0 py-1">
            Kuis & Riwayat
          </NavLink>
        </nav>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="bg-white border-t border-neutral-900 mt-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm text-neutral-700">
          <div>
            <span className="font-display font-extrabold text-neutral-950">Orticle</span>
            <span className="mx-2 text-neutral-400" aria-hidden="true">·</span>
            <span>Platform kuis gratis untuk sekolah di Indonesia</span>
          </div>
          <div className="flex items-center gap-6 font-medium">
            <Link to="/kebijakan-privasi" className="hover:text-[#FF5500] transition-colors">
              Kebijakan Privasi
            </Link>
            <Link to="/syarat-layanan" className="hover:text-[#FF5500] transition-colors">
              Syarat Layanan
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
