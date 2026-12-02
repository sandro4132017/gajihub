import { RiLock2Line } from "react-icons/ri";
import { KirimRekapForm } from "../kirim/KirimRekapForm";
import { KepalaTahap } from "./KepalaTahap";
import { CHIP_PENGIRIMAN, type ButirChecklist } from "../../../business-logic/tahapKalkulasiUnit";
import {
  LABEL_KOMPONEN_KIRIM,
  type KeadaanPengiriman,
  type KomponenKirim,
} from "../../../business-logic/pengirimanUnit";

/** Keadaan & syarat kirim SATU komponen - disusun halaman dari business-logic yang sama dengan server. */
export interface PanelKirim {
  komponen: KomponenKirim;
  keadaan: KeadaanPengiriman;
  terkunci: boolean;
  alasanKembali: string | null;
  jumlahKalkulasi: number;
  checklist: readonly ButirChecklist[];
  /** Nama pegawai bertukin bersih 0 - hanya relevan untuk Tukin. */
  daftarNominalNol: readonly string[];
  alasanTertahan: string | null;
}

/**
 * TAHAP 4 - Pengiriman & penguncian periode, PER KOMPONEN.
 *
 * Keputusan user 2026-12-01: Tukin dan Uang Makan & Lembur dikirim terpisah,
 * karena predikat kinerja hanya dipakai Tukin - uang makan tidak boleh ikut
 * menunggunya. Satu panel per komponen, masing-masing dengan chip status,
 * checklist, pernyataan, dan tombol Kirim sendiri.
 *
 * KirimRekapForm SENGAJA TIDAK DIBUNGKUS `{!terkunci && ...}`. Aksi kirim
 * memanggil revalidatePath, jadi begitu berhasil halaman ini langsung
 * dirender ulang dalam keadaan terkunci - dan komponen yang ikut dilepas di
 * situ membawa serta popup "berhasil dikirim"-nya sebelum sempat terbaca.
 */
export function TahapPengiriman({
  panel,
  periodeBulan,
  periodeTahun,
  satuanKerja,
}: {
  panel: readonly PanelKirim[];
  periodeBulan: number;
  periodeTahun: number;
  satuanKerja: string;
}) {
  return (
    <section id="tahap-4" className="card scroll-mt-4 p-4 sm:p-5" aria-labelledby="judul-tahap-4">
      {/* Tautan lama dari dashboard & chip "Revisi dari PPABP" memakai #kirim. */}
      <span id="kirim" aria-hidden className="block h-0 -translate-y-4 scroll-mt-4" />
      <div id="judul-tahap-4">
        <KepalaTahap nomor={4} judul="Pengiriman & Penguncian Periode" />
      </div>
      <p className="mt-1 text-xs text-muted">
        Dikirim per komponen. Uang Makan &amp; Lembur tidak menunggu predikat kinerja.
      </p>
      <div className="mt-4 space-y-4">
        {panel.map((p) => {
          const chip = CHIP_PENGIRIMAN[p.keadaan];
          const label = LABEL_KOMPONEN_KIRIM[p.komponen];
          return (
            <div
              key={p.komponen}
              className="rounded-xl border border-line p-3.5"
              aria-labelledby={`judul-kirim-${p.komponen}`}
              role="group"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id={`judul-kirim-${p.komponen}`} className="text-sm font-bold text-ink">
                  {label}
                </h3>
                {!p.terkunci && <span className={chip.kelas}>{chip.label}</span>}
              </div>
              {/* Terkunci: KirimRekapForm cuma mengembalikan popup hasilnya,
                  jadi panel ini akan kosong tanpa penggantinya. */}
              {p.terkunci && (
                <div className="mt-3 rounded-xl border border-green/30 bg-green-tint/70 px-4 py-3">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-green">
                    <RiLock2Line aria-hidden className="size-4" />
                    {label} Terkunci
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-green">
                    Rekap {label} sudah dikirim ke PPABP. Hanya PPABP yang dapat mengembalikannya ke unit kerja jika
                    diperlukan perbaikan.
                  </p>
                </div>
              )}
              <KirimRekapForm
                komponen={p.komponen}
                terkunci={p.terkunci}
                alasanKembali={p.alasanKembali}
                periodeBulan={periodeBulan}
                periodeTahun={periodeTahun}
                satuanKerja={satuanKerja}
                jumlahKalkulasi={p.jumlahKalkulasi}
                checklist={p.checklist}
                daftarNominalNol={p.daftarNominalNol}
                alasanTertahan={p.alasanTertahan}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
