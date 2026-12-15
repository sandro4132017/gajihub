// ============================================================================
// SOAL 1 - Membaca golongan PNS
//
// Di Gajihub, tarif uang makan & uang lembur ditentukan GOLONGAN pegawai
// (SBM 2026). Data golongan dari SIAP berbentuk teks seperti "III/d" atau
// "IV/a". Fungsi ini mengambil angka romawinya saja.
//
// Prinsip proyek yang diuji di sini: JANGAN MENEBAK. Salah golongan berarti
// salah tarif, dan salah tarif berarti salah bayar. Kalau formatnya tidak
// dikenali, kembalikan null - jangan dipaksa jadi golongan terdekat.
// ============================================================================

export type GolonganRomawi = "I" | "II" | "III" | "IV";

/**
 * Ambil golongan romawi dari golongan PNS.
 *
 * Contoh: "III/d" -> "III", "iv/a" -> "IV", " II / b " -> "II".
 *
 * Aturan format yang SAH:
 * - angka romawi I, II, III, atau IV,
 * - lalu garis miring "/",
 * - lalu SATU huruf a sampai e (ruang golongan).
 * - Huruf besar/kecil bebas. Spasi di awal, di akhir, dan di sekitar "/"
 *   boleh ada.
 *
 * Selain itu kembalikan null, misalnya:
 * - null, undefined, atau teks kosong;
 * - golongan PPPK yang hanya angka romawi tanpa huruf ("IX", "III");
 * - romawi di luar I-IV ("V/a");
 * - huruf ruang di luar a-e ("III/f");
 * - pemisah selain "/" ("III-d").
 */
export function golonganRomawi(golongan: string | null | undefined): GolonganRomawi | null {
  throw new Error("Soal 1 belum dikerjakan");
}
