export function PrivacyPolicyPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-6">
      <div className="bg-white border border-neutral-900 p-6 sm:p-8 space-y-5 shadow-[6px_6px_0_0_#111111]">
        <h1 className="font-display text-2xl font-extrabold text-neutral-950">Kebijakan Privasi Orticle</h1>
        <p className="text-sm text-neutral-600">
          Pembaruan dokumen: 14 Des 2026 · Berlaku untuk seluruh fitur Orticle Kuis.
        </p>

        <div className="space-y-4 text-sm text-neutral-800 leading-relaxed">
          <section className="space-y-1.5">
            <h2 className="font-display font-bold text-neutral-950 text-base">1. Minimisasi Data Pengguna Anak</h2>
            <p>
              Pengguna Orticle mencakup siswa sekolah di Indonesia (sebagian besar di bawah 18 tahun). Kami hanya mengumpulkan data minimum: username, kata sandi terenkripsi (argon2id), email opsional untuk pemulihan kata sandi, nickname sesi tamu, serta jawaban dan skor kuis. Kami tidak pernah meminta nama lengkap, tanggal lahir, alamat rumah, atau nomor telepon.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-display font-bold text-neutral-950 text-base">2. Persetujuan Orang Tua atau Wali (UU 27/2022 Pasal 25)</h2>
            <p>
              Pendaftaran akun oleh pengguna di bawah 18 tahun mensyaratkan persetujuan orang tua atau wali sebelum pembuatan akun dan dicatat beserta versi dokumen persetujuannya.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-display font-bold text-neutral-950 text-base">3. Masa Simpan Data</h2>
            <p>
              Hasil kuis disimpan hingga 12 bulan sebelum dianonimkan. Sesi tamu otomatis kedaluwarsa setelah 24 jam tanpa aktivitas. Gambar soal yang diunggah terikat pada kuis pemiliknya.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-display font-bold text-neutral-950 text-base">4. Hak Subjek Data & Pengaduan</h2>
            <p>
              Pengguna dapat mengunduh salinan data pribadinya dalam format JSON atau mengajukan penghapusan akun kapan saja melalui halaman Pengaturan (Data Saya). Orang tua atau wali dapat mengajukan permintaan akses atau penghapusan data anak melalui jalur pengaduan resmi sekolah/platform.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

export function TermsPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-6">
      <div className="bg-white border border-neutral-900 p-6 sm:p-8 space-y-5 shadow-[6px_6px_0_0_#111111]">
        <h1 className="font-display text-2xl font-extrabold text-neutral-950">Syarat Layanan Orticle</h1>
        <p className="text-sm text-neutral-600">
          Pembaruan dokumen: 14 Des 2026 · Seluruh fitur dasar gratis tanpa iklan dan tanpa paywall.
        </p>

        <div className="space-y-4 text-sm text-neutral-800 leading-relaxed">
          <section className="space-y-1.5">
            <h2 className="font-display font-bold text-neutral-950 text-base">1. Penggunaan untuk Pembelajaran</h2>
            <p>
              Orticle disediakan gratis bagi siswa dan guru untuk membuat, membagikan, dan mengerjakan kuis pembelajaran. Tidak ada iklan komersial atau pelacakan pihak ketiga.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-display font-bold text-neutral-950 text-base">2. Standar Konten Kuis</h2>
            <p>
              Pembuat kuis bertanggung jawab atas kesesuaian materi kuis publik maupun privat. Dilarang mengunggah konten yang tidak pantas, menyinggung, memuat data pribadi orang lain, atau spam.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="font-display font-bold text-neutral-950 text-base">3. Integritas Skor & Sesi</h2>
            <p>
              Penilaian, pewaktuan soal, dan penguncian jawaban dilakukan secara otoritatif di server. Segala upaya memanipulasi hasil atau mengganggu sesi kelas akan ditindak sesuai kebijakan moderasi.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
