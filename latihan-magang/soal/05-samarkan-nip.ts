// ============================================================================
// SOAL 5 (BONUS) - Menyamarkan NIP
//
// NIP 18 digit memuat tanggal lahir dan tanggal pengangkatan pegawai, jadi
// termasuk data sensitif. Di Gajihub, NIP tidak boleh tercetak utuh di log,
// pesan galat, atau tempat yang bisa dibaca orang yang tidak berhak.
// ============================================================================

/**
 * Samarkan NIP: ganti 14 digit pertama dengan "*" dan sisakan 4 digit
 * terakhir.
 *
 * Contoh (NIP palsu): "199001012015031001" -> "**************1001" // sensitive-ok
 *
 * Aturan:
 * - Spasi di mana pun dibuang dulu ("19900101 201503 1 001" sah).
 * - Setelah spasi dibuang, NIP harus tepat 18 digit angka. Selain itu,
 *   lempar Error.
 * - PENTING: pesan Error TIDAK BOLEH memuat nilai yang dimasukkan. Pesan galat
 *   bisa masuk log, dan log bukan tempat data pegawai.
 */
export function samarkanNip(nip: string): string {
  throw new Error("Soal 5 belum dikerjakan");
}
