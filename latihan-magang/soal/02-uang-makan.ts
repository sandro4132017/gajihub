// ============================================================================
// SOAL 2 - Menghitung uang makan sebulan
//
// Uang makan ASN dibayar per HARI KERJA yang benar-benar dijalani.
// Tarifnya dari SBM 2026 item 22.1 (sudah disediakan di bawah).
//
// Versi latihan ini disederhanakan dari aturan Gajihub yang sebenarnya.
// ============================================================================

import type { GolonganRomawi } from "./01-golongan";

export type StatusKehadiran =
  | "WFO"
  | "WFH"
  | "WFA"
  | "DINAS_LUAR"
  | "CUTI"
  | "SAKIT"
  | "TANPA_KETERANGAN";

export interface HariPresensi {
  /** Format YYYY-MM-DD. */
  tanggal: string;
  /** true untuk Sabtu, Minggu, dan tanggal merah. */
  hariLibur: boolean;
  status: StatusKehadiran;
}

/** SBM 2026 item 22.1 - uang makan ASN per orang per hari. Gol I dan II satu tarif. */
export const TARIF_UANG_MAKAN_PER_HARI: Record<GolonganRomawi, number> = {
  I: 35_000,
  II: 35_000,
  III: 37_000,
  IV: 41_000,
};

export interface HasilUangMakan {
  hariDibayar: number;
  total: number;
  /** Penjelasan untuk petugas; kosong bila tidak ada yang janggal. */
  catatan: string[];
}

/**
 * Hitung uang makan satu pegawai untuk satu bulan.
 *
 * Aturan:
 * 1. Hari yang DIBAYAR = hari kerja (hariLibur false) dengan status WFO, WFH,
 *    atau WFA. Dinas luar, cuti, sakit, tanpa keterangan, dan semua hari
 *    libur TIDAK dibayar.
 * 2. Kalau tanggal yang sama muncul lebih dari sekali, hitung SEKALI saja
 *    (baris pertama yang dipakai), lalu tambahkan catatan yang memuat
 *    tanggal itu, misalnya "Tanggal 2026-12-03 tercatat lebih dari sekali".
 * 3. total = hariDibayar x tarif golongan.
 * 4. Kalau golongan null: hariDibayar tetap dihitung, total = 0, dan ada
 *    catatan yang memuat kata "golongan". Jangan memakai tarif tebakan.
 */
export function hitungUangMakan(hari: HariPresensi[], golongan: GolonganRomawi | null): HasilUangMakan {
  throw new Error("Soal 2 belum dikerjakan");
}
