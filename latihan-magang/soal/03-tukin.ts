// ============================================================================
// SOAL 3 - Tunjangan Kinerja (Tukin) dan potongan kehadiran
//
// Dasar: Permenaker 15/2024.
// - Pasal 5  : Tukin = 30% komponen KEHADIRAN + 70% komponen KINERJA.
// - Pasal 13 : potongan kehadiran dihitung dari BOBOT KEHADIRAN (30%),
//              bukan dari total Tukin.
//
// Versi latihan ini disederhanakan: cuti (Pasal 14), hukuman disiplin
// (Pasal 15), upacara, dan pengecualian pejabat tidak ikut dihitung.
// ============================================================================

export interface RekapKehadiran {
  /** Hari tidak masuk kerja tanpa keterangan sah. */
  hariTanpaKeterangan: number;
  /** Berapa KALI tidak presensi masuk atau pulang (lupa absen pagi + sore = 2). */
  kejadianTidakPresensi: number;
  menitTerlambat: number;
  menitPulangCepat: number;
}

export type Predikat = "SANGAT_BAIK" | "BAIK" | "PERLU_PERBAIKAN" | "KURANG" | "SANGAT_KURANG";

/** Persentase capaian kinerja per predikat, seperti dipakai Gajihub. */
export const KONVERSI_PREDIKAT: Record<Predikat, number> = {
  SANGAT_BAIK: 100,
  BAIK: 100,
  PERLU_PERBAIKAN: 85,
  KURANG: 60,
  SANGAT_KURANG: 60,
};

export interface KomponenKehadiran {
  /** 30% dari Tukin pokok. */
  bobotKehadiran: number;
  /** Total potongan dalam PERSEN, misalnya 5.45 artinya 5,45%. */
  potonganPersen: number;
  /** bobotKehadiran x potonganPersen / 100. */
  potonganRupiah: number;
  /** bobotKehadiran - potonganRupiah, tidak boleh kurang dari 0. */
  komponenKehadiran: number;
}

/**
 * 3a. Hitung komponen kehadiran.
 *
 * Tarif potongan Pasal 13 (persen dari bobot kehadiran):
 * - tidak hadir tanpa keterangan sah : 3% per hari      (ayat 1)
 * - tidak presensi masuk/pulang      : 1% per kejadian  (ayat 2)
 * - terlambat dan pulang lebih awal  : 0,01% per menit  (ayat 3)
 *
 * Tidak ada batas maksimum persentase, tetapi komponenKehadiran tidak
 * boleh negatif.
 *
 * Lempar Error bila tukinPokok atau salah satu angka rekap bernilai negatif.
 */
export function hitungKomponenKehadiran(tukinPokok: number, rekap: RekapKehadiran): KomponenKehadiran {
  throw new Error("Soal 3a belum dikerjakan");
}

/**
 * 3b. Hitung total Tukin.
 *
 * total = komponenKehadiran (dari 3a)
 *       + 70% x tukinPokok x KONVERSI_PREDIKAT[predikat] / 100
 */
export function hitungTukin(tukinPokok: number, rekap: RekapKehadiran, predikat: Predikat): number {
  throw new Error("Soal 3b belum dikerjakan");
}
