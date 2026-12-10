import { GajihubLogo } from "../../components/layout/GajihubLogo";
import { LoginForm } from "./LoginForm";
import { konfigurasiSso, ssoAktif, urlKeluarAkunKemnaker } from "../../auth/sso";
import { adaLoginKataSandi } from "../../auth/kredensialLogin";
import { PesanSso } from "./PesanSso";
import { PesanSesi } from "./PesanSesi";
import { SlideFitur } from "./SlideFitur";
import { cookies, headers } from "next/headers";
import { COOKIE_PESAN_SSO } from "../../auth/penandaMasukSso";
import { HEADER_PESAN_SESI } from "../../auth/tujuanKembali";

export const dynamic = "force-dynamic";

function bacaPesanSso(nilai: string | undefined): string | undefined {
  if (!nilai) return undefined;
  try {
    return decodeURIComponent(nilai).slice(0, 300);
  } catch {
    return undefined;
  }
}

/** Panel kanan masuk berjenjang waktu halaman dibuka - irama & kurva sama
 *  dengan kartu dashboard (.gj-masuk, dikali --tempo). */
function masuk(urut: number) {
  return { animationDelay: `calc(${urut * 110}ms * var(--tempo))` };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ sso?: string; sesi?: string }>;
}) {
  const { sso, sesi: sesiLama } = await searchParams;
  // Rincian SSO dari cookie httpOnly yang diisi callback - `?pesan=` di URL
  // sengaja tidak dibaca lagi supaya tidak bisa dipakai menulis teks bebas
  // (phishing) di halaman login resmi.
  const pesan = bacaPesanSso((await cookies()).get(COOKIE_PESAN_SSO)?.value);
  // Pesan sesi berakhir datang dari middleware (cookie sekali pakai). `?sesi=`
  // tetap dibaca untuk tautan lama yang masih beredar.
  const sesi = (await headers()).get(HEADER_PESAN_SESI) ?? sesiLama;
  const adaSso = ssoAktif();
  // Form username/password hanya untuk akun uji coba atau akun penguji.
  const tampilkanFormLokal = adaLoginKataSandi(process.env);

  return (
    <div className="grid h-dvh overflow-hidden lg:grid-cols-2">
      {/* PANEL KIRI - slide fitur, murni CSS tanpa JavaScript.
          Disembunyikan di bawah lg (lihat SlideFitur.tsx). */}
      <SlideFitur />

      <main className="min-h-0 overflow-y-auto px-6 sm:px-10">
        <div className="flex min-h-full items-center justify-center py-8">
        <div className="w-full max-w-sm">
          <div className="gj-masuk flex justify-center" style={masuk(0)}>
            <GajihubLogo rupa="login" />
          </div>

          <h1 style={masuk(1)} className="gj-masuk mt-6 text-center text-[clamp(1.75rem,3.6vh,2.25rem)] font-extrabold tracking-tight text-navy">Login Gajihub.</h1>

          <p style={masuk(2)} className="gj-masuk mt-2.5 text-center text-sm font-semibold leading-relaxed text-biru">
            Hadir tercatat, tunjangan tepat.
          </p>

          {/* Hasil percobaan SSO (kalau ada) muncul di ATAS pilihan masuk */}
          <PesanSso kode={sso} pesan={pesan} />
          {/* Sesi berakhir (menganggur / 8 jam / dicabut) - nada info, bukan galat */}
          <PesanSesi kode={sesi} />

          {/* JALUR UTAMA: SSO NACO (AKUN SIAP ID) */}
          {adaSso && (
            <div className="gj-masuk mt-7" style={masuk(3)}>
              <a
                href="/login/sso"
                className="btn btn-primary flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-base shadow-sm transition hover:shadow-md"
              >
                <svg className="size-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
                Masuk dengan Akun SIAP ID
              </a>
              {/* Akun Kemnaker menyimpan login-nya sendiri di browser (dipakai
                  bersama aplikasi Kemnaker lain), jadi tombol di atas bisa
                  langsung masuk sebagai akun terakhir tanpa form. Tautan ini
                  keluar dari Akun Kemnaker dulu supaya bisa memilih akun lain. */}
              <p className="mt-3 text-center text-xs text-muted">
                Bukan akunmu?{" "}
                <a href={urlKeluarAkunKemnaker(konfigurasiSso()!)} className="font-semibold text-biru-deep hover:underline">
                  Keluar dari Akun Kemnaker
                </a>
              </p>
            </div>
          )}

          {/* Form login lokal (akun uji coba / akun penguji) */}
          {tampilkanFormLokal && (
            <div className="gj-masuk mt-7" style={masuk(4)}>
              {/* Pemisah bergaris - cukup satu label pendek, tanpa kotak. */}
              <div className="mb-5 flex items-center gap-3 text-xs text-muted" role="separator" aria-label="atau akun uji coba">
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
                atau akun uji coba
                <span className="h-px flex-1 bg-line" aria-hidden="true" />
              </div>
              <LoginForm />
            </div>
          )}

          {/* Tanpa SSO dan tanpa akun lokal, halaman tidak boleh buntu tanpa penjelasan */}
          {!adaSso && !tampilkanFormLokal && (
            <p role="status" className="mt-7 rounded-xl bg-line px-4 py-3 text-center text-sm font-semibold text-ink-2">
              Masuk belum diaktifkan di server ini. Hubungi Admin Gajihub.
            </p>
          )}

          <p style={masuk(5)} className="gj-masuk mt-8 text-center text-xs text-muted">Kementerian Ketenagakerjaan Republik Indonesia</p>
        </div>
        </div>
      </main>
    </div>
  );
}
