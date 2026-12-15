// ============================================================================
// SOAL 4 - Jam lembur yang dibayar
//
// Di Gajihub, pulang malam BUKAN lembur. Lembur hanya sah kalau ada SPKL
// (Surat Perintah Kerja Lembur) dari atasan, dan pegawai mengunggah laporan
// lembur yang disetujui Kasubag TU.
//
// Versi latihan ini disederhanakan dari aturan Gajihub yang sebenarnya.
// ============================================================================

import type { StatusKehadiran } from "./02-uang-makan";

export type StatusLaporan = "MENUNGGU" | "DISETUJUI" | "DITOLAK";

export interface HariLembur {
  /** Format YYYY-MM-DD. */
  tanggal: string;
  hariLibur: boolean;
  statusKehadiran: StatusKehadiran;
  /** Jam yang tertulis di SPKL; null bila tidak ada perintah lembur. */
  jamPerintah: number | null;
  /** Jam lembur menurut mesin presensi, boleh pecahan (1.75 = 1 jam 45 menit). */
  jamNyata: number;
  /** Status laporan lembur; null bila pegawai belum mengunggah. */
  laporan: StatusLaporan | null;
}

export interface JamDibayar {
  jam: number;
  /** Alasan jam = 0; null bila lembur dibayar. */
  alasan: string | null;
}

/**
 * 4a. Hitung jam lembur yang dibayar untuk SATU hari.
 *
 * Periksa BERURUTAN; aturan pertama yang cocok menentukan hasilnya:
 * 1. jamPerintah null atau 0  -> 0, alasan "Tanpa perintah lembur".
 * 2. Hari kerja (bukan libur) dengan statusKehadiran selain WFO
 *                              -> 0, alasan "Hari kerja bukan WFO".
 * 3. laporan bukan DISETUJUI   -> 0, alasan "Laporan lembur belum disetujui".
 * 4. Selain itu: jam = yang LEBIH KECIL antara jamPerintah dan jamNyata yang
 *    dibulatkan ke BAWAH ke jam penuh (sisa menit tidak dibayar).
 *    alasan null.
 */
export function jamLemburDibayar(hari: HariLembur): JamDibayar {
  throw new Error("Soal 4a belum dikerjakan");
}

export interface RekapLembur {
  jamHariKerja: number;
  jamHariLibur: number;
  /** Jumlah hari dengan jam dibayar minimal 2 (syarat uang makan lembur). */
  hariMakanLembur: number;
}

/**
 * 4b. Rekap sebulan: jumlahkan hasil 4a, dipisah hari kerja dan hari libur
 * (tarif hari libur berbeda), lalu hitung hari yang berhak uang makan lembur.
 */
export function rekapLembur(hari: HariLembur[]): RekapLembur {
  throw new Error("Soal 4b belum dikerjakan");
}
