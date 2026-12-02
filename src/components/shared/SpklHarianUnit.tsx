import type { ReactNode } from "react";
import { FiCheckCircle, FiClock, FiExternalLink, FiInbox } from "react-icons/fi";
import { Paginasi, hitungPaginasi } from "../tables/Paginasi";
import { spklHarianSiap } from "../../business-logic/perintahLembur";
import type { BarisDaftarSpklHarian, RekapSpklHarian } from "../../lib/lembur/rekapSpklHarian";
import { tanggalIsoTeks } from "../../lib/lembur/waktuTampil";
import { susunBarisLampiranSpklHarian } from "../../lib/tte/spklHarianPdf";

// ============================================================================
// SPKL HARIAN UNIT - tampilan bersama (Kasubag TU, PPABP/ADMIN lihat-saja, dan
// Pimpinan untuk unitnya sendiri): kartu kepala (judul, filter, ringkasan),
// daftar tanggal ber-perintah, rincian per pemberi perintah, tombol buka PDF,
// dan lampiran di layar.
//
// Murni tampilan: pemanggil yang memuat data, menjaga wewenang, dan memilih
// `basePath` halamannya sendiri. Tombol PDF SELALU ada: sebelum 15.00 WIB
// isinya masih bisa bertambah; PDF-nya sendiri tanpa cap (lihat /berkas/spkl-harian).
//
// Gaya kepala mengikuti /tukin/presensi: judul di LUAR kartu (keputusan user
// 2026-11-30), lalu satu kartu berisi filter dan ringkasan.
// ============================================================================

/**
 * Kepala halaman lembur: judul + chip satker dan keterangan di luar kartu,
 * lalu kartu berisi filter dan (opsional) ringkasan di bawah garis. Dipakai juga sendiri oleh pemanggil
 * saat SPKL belum berlaku di periode itu (tanpa ringkasan).
 */
export function KartuKepalaLembur({
  judul,
  satuanKerja,
  keterangan,
  filter,
  children,
}: {
  judul: string;
  satuanKerja: string;
  keterangan: ReactNode;
  filter?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <>
      <div className="min-w-0">
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-extrabold tracking-tight text-navy sm:text-3xl">
          {judul}
          <span className="chip chip-navy text-xs font-semibold">{satuanKerja}</span>
        </h1>
        <p className="mt-1 text-sm text-muted">{keterangan}</p>
      </div>
      {(filter || children) && (
        <section className="card p-5 sm:p-6" aria-label={`Filter dan ringkasan ${judul}`}>
          {filter}
          {children && <div className={filter ? "mt-5 border-t border-line-2 pt-5" : ""}>{children}</div>}
        </section>
      )}
    </>
  );
}

export interface MetrikLembur {
  judul: string;
  nilai: number;
  sub: string;
  /** Biru = angka utama; kuning = perlu perhatian. */
  nada?: "biru" | "kuning";
}

/** Deret kartu ringkas di dalam KartuKepalaLembur (pola sama dengan /ppabp/adk). */
export function RingkasanLembur({ metrik, label }: { metrik: readonly MetrikLembur[]; label: string }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label={label}>
      {metrik.map((k) => (
        <div key={k.judul} className="rounded-xl border border-line bg-surface-2/40 p-4">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">{k.judul}</dt>
          <dd
            className={`mt-1 font-mono text-xl font-bold ${
              k.nada === "biru" ? "text-biru-deep" : k.nada === "kuning" ? "text-gold-deep" : "text-ink"
            }`}
          >
            {k.nilai}
          </dd>
          <dd className={`mt-0.5 text-[11px] ${k.nada === "kuning" ? "font-medium text-gold-deep" : "text-muted"}`}>
            {k.sub}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export interface SpklHarianUnitProps {
  /** Halaman pemanggil, dipakai untuk tautan "Lihat" dan paginasi. */
  basePath: string;
  /** Judul halaman di kartu kepala ("SPKL Harian", "Monitoring Lembur"). */
  judul: string;
  /** Filter periode/satker milik pemanggil, dirender di dalam kartu kepala. */
  filter?: ReactNode;
  satuanKerja: string;
  labelPeriode: string;
  daftar: readonly BarisDaftarSpklHarian[];
  /** Pegawai unik (NIP berbeda) di seluruh periode; bukan jumlah orang-hari. */
  jumlahPegawaiUnik: number;
  tanggalDipilih: string | null;
  rekap: RekapSpklHarian | null;
  sekarang: Date;
  /** Parameter dasar URL (bulan, tahun, satker) yang dibawa ke tautan. */
  paramDasar: URLSearchParams;
  hal?: string;
  per?: string;
}

export const KETERANGAN_SPKL_HARIAN =
  "SPKL harian terbentuk otomatis berdasarkan perintah lembur yang diterbitkan pada tanggal terkait.";

export function SpklHarianUnit({
  basePath,
  judul,
  filter,
  satuanKerja,
  labelPeriode,
  daftar,
  jumlahPegawaiUnik,
  tanggalDipilih,
  rekap,
  sekarang,
  paramDasar,
  hal,
  per,
}: SpklHarianUnitProps) {
  const baris = rekap && tanggalDipilih ? susunBarisLampiranSpklHarian(rekap.baris, tanggalDipilih) : [];
  const paginasi = hitungPaginasi(baris.length, hal, per);
  const barisHalaman = baris.slice(paginasi.mulai, paginasi.selesai);
  const paramPaginasi = new URLSearchParams(paramDasar);
  if (tanggalDipilih) paramPaginasi.set("tanggal", tanggalDipilih);

  const totalJam = daftar.reduce((n, d) => n + d.totalJam, 0);
  const jumlahSementara = daftar.filter((d) => !spklHarianSiap(d.tanggalIso, sekarang)).length;

  return (
    <div className="space-y-4">
      <KartuKepalaLembur judul={judul} satuanKerja={satuanKerja} keterangan={KETERANGAN_SPKL_HARIAN} filter={filter}>
        <RingkasanLembur
          label="Ringkasan SPKL harian"
          metrik={[
            { judul: "Tanggal Perintah", nilai: daftar.length, sub: labelPeriode, nada: "biru" },
            { judul: "Jumlah Pegawai", nilai: jumlahPegawaiUnik, sub: "orang berbeda" },
            { judul: "Total Jam Perintah", nilai: totalJam, sub: "jam diperintahkan" },
            {
              judul: "Belum Final",
              nilai: jumlahSementara,
              sub: jumlahSementara > 0 ? "terkunci pukul 15.00 WIB" : "semua tanggal selesai",
              nada: jumlahSementara > 0 ? "kuning" : undefined,
            },
          ]}
        />
      </KartuKepalaLembur>

      <section className="card overflow-hidden" aria-labelledby="spkl-daftar">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4">
          <div className="min-w-0">
            <h2 id="spkl-daftar" className="text-base font-bold text-ink">
              Tanggal Perintah ({daftar.length})
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Periode {labelPeriode}. Perintah lembur masih dapat diterbitkan hingga pukul 15.00 WIB. SPKL belum
              menggunakan tanda tangan elektronik.
            </p>
          </div>
        </div>
        {daftar.length === 0 ? (
          <div className="border-t border-line-2 p-8 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-muted">
              <FiInbox className="size-6" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-sm font-bold text-ink">Belum ada perintah lembur yang diterbitkan</h3>
            <p className="mx-auto mt-1 max-w-sm text-xs text-muted">
              Belum ada perintah untuk {labelPeriode} di unit ini. SPKL harian terbentuk otomatis dari perintah yang
              diterbitkan; pilih bulan lain di filter bila perintahnya ada di bulan lain.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-line bg-surface-2 text-xs font-bold uppercase tracking-wide text-muted">
                  <th className="px-3 py-2.5">No.</th>
                  <th className="px-3 py-2.5">Tanggal</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Pegawai</th>
                  <th className="px-3 py-2.5">Total jam</th>
                  <th className="col-nama px-3 py-2.5">Pemberi Perintah</th>
                  <th className="px-3 py-2.5">Lampiran</th>
                  <th className="px-3 py-2.5">SPKL</th>
                </tr>
              </thead>
              <tbody>
                {daftar.map((d, i) => {
                  const siap = spklHarianSiap(d.tanggalIso, sekarang);
                  const dipilih = d.tanggalIso === tanggalDipilih;
                  const linkLampiran = new URLSearchParams(paramDasar);
                  linkLampiran.set("tanggal", d.tanggalIso);
                  const linkPdf = new URLSearchParams({ tanggal: d.tanggalIso, satker: satuanKerja });
                  return (
                    <tr
                      key={d.tanggalIso}
                      className={`border-b border-line-2 align-top last:border-b-0 ${dipilih ? "bg-surface-2" : ""}`}
                      aria-current={dipilih ? "true" : undefined}
                    >
                      <td className="px-3 py-2.5 font-mono text-xs text-muted">{i + 1}</td>
                      <td className="px-3 py-2.5 font-mono text-ink-2">{tanggalIsoTeks(d.tanggalIso)}</td>
                      <td className="px-3 py-2.5">
                        {/* Dua status saja (keputusan user 2026-11-23): hijau Selesai, kuning Sementara. */}
                        {siap ? (
                          <span className="chip chip-ok">
                            <FiCheckCircle className="size-3.5" aria-hidden="true" />
                            Selesai
                          </span>
                        ) : (
                          <span
                            className="chip chip-wait"
                            title="Perintah masih bisa masuk sampai pukul 15.00 WIB pada hari lemburnya"
                          >
                            <FiClock className="size-3.5" aria-hidden="true" />
                            Sementara
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-ink-2">{d.jumlahPegawai}</td>
                      <td className="px-3 py-2.5 font-mono font-semibold text-ink">{d.totalJam}</td>
                      <td className="col-nama px-3 py-2.5 text-xs text-ink-2">
                        <ul className="space-y-0.5">
                          {d.perPemberi.map((p) => (
                            <li key={p.nama}>{p.nama}</li>
                          ))}
                        </ul>
                      </td>
                      <td className="px-3 py-2.5">
                        <a
                          href={`${basePath}?${linkLampiran.toString()}#spkl-lampiran`}
                          className={`btn btn-sm whitespace-nowrap ${dipilih ? "btn-secondary" : "btn-ghost"}`}
                        >
                          Lihat Lampiran
                        </a>
                      </td>
                      <td className="px-3 py-2.5">
                        <a
                          href={`/berkas/spkl-harian?${linkPdf.toString()}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-ghost btn-sm whitespace-nowrap"
                        >
                          <FiExternalLink className="size-3.5" aria-hidden="true" />
                          Lihat SPKL
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Lampiran tanggal terpilih: di kartu yang sama, di bawah daftarnya. */}
        {tanggalDipilih && rekap && (
          <div className="border-t border-line bg-surface-2/40" aria-labelledby="spkl-lampiran">
            <div className="px-5 pt-4 pb-3">
              <h3 id="spkl-lampiran" className="scroll-mt-24 text-base font-bold text-ink">
                Lampiran Perintah Lembur – {tanggalIsoTeks(tanggalDipilih)}
              </h3>
              <p className="mt-0.5 text-xs text-muted">Isi yang sama dengan lampiran di PDF</p>
            </div>
            {baris.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-ink-2">Tidak ada perintah lembur yang diterbitkan pada tanggal ini.</p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full bg-surface text-sm">
                    <thead>
                      <tr className="border-y border-line bg-surface-2 text-xs font-bold uppercase tracking-wide text-muted">
                        <th className="px-3 py-2.5">No.</th>
                        <th className="col-nama px-3 py-2.5">Nama / NIP</th>
                        <th className="px-3 py-2.5">Golongan</th>
                        <th className="px-3 py-2.5">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {barisHalaman.map((r, i) => {
                        const [nama, nip] = r[1].split("\n");
                        return (
                          <tr key={`${nip}-${paginasi.mulai + i}`} className="border-b border-line-2 align-top">
                            <td className="px-3 py-2.5 font-mono text-xs text-muted">{r[0]}</td>
                            <td className="col-nama px-3 py-2.5">
                              <span className="font-bold text-ink">{nama}</span>
                              <span className="block font-mono text-xs text-muted">{nip}</span>
                            </td>
                            <td className="px-3 py-2.5">
                              <span className="chip chip-draft font-mono">{r[2]}</span>
                            </td>
                            <td className="whitespace-pre-line px-3 py-2.5 text-ink-2">{r[4]}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="px-4 py-3 sm:px-6">
                  <Paginasi
                    basePath={basePath}
                    params={paramPaginasi}
                    info={paginasi}
                    totalBaris={baris.length}
                    labelBaris="pegawai"
                  />
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
