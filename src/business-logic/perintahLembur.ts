/**
 * Logika murni perintah lembur (SPKL): batas kirim, validasi isi, bentrok.
 * Nol I/O - data masuk lewat parameter.
 */

/**
 * Batas jam kirim perintah pada hari lemburnya, WIB.
 * Dasar: keputusan user 2026-11-19.
 */
export const JAM_BATAS_KIRIM_WIB = 15;

/**
 * Batas kewajaran jam per anggota per perintah (satu hari = 24 jam), BUKAN
 * batas resmi.
 * TODO(confirm): batas jam lembur resmi per hari belum dikonfirmasi.
 */
export const BATAS_JAM_PER_PERINTAH = 24;

// WIB tidak mengenal DST: offset tetap +7 (pola sama dengan src/auth/akunPenguji.ts).
const OFFSET_WIB_MS = 7 * 60 * 60 * 1000;

export interface HasilBatasKirim {
  boleh: boolean;
  alasan?: string;
}

/**
 * Perintah boleh dikirim bila `sekarang` <= tanggal lembur pukul 15:00:00 WIB.
 * Batas INKLUSIF: tepat 15:00:00.000 masih diterima, 15:00:00.001 ditolak.
 * Tanggal yang akan datang selalu boleh; tanggal lampau ditolak. Hasilnya
 * tidak bergantung zona waktu proses (semua hitungan dalam epoch UTC).
 */
export function batasKirimPerintah(tanggalIso: string, sekarang: Date): HasilBatasKirim {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tanggalIso);
  if (!m) return { boleh: false, alasan: "Tanggal lembur tidak valid." };
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const cek = new Date(Date.UTC(y, mo - 1, d));
  if (cek.getUTCFullYear() !== y || cek.getUTCMonth() !== mo - 1 || cek.getUTCDate() !== d) {
    return { boleh: false, alasan: "Tanggal lembur tidak valid." };
  }
  const batas = Date.UTC(y, mo - 1, d, JAM_BATAS_KIRIM_WIB) - OFFSET_WIB_MS;
  if (sekarang.getTime() <= batas) return { boleh: true };
  return {
    boleh: false,
    alasan: `Perintah lembur harus dikirim paling lambat pukul ${String(JAM_BATAS_KIRIM_WIB).padStart(2, "0")}.00 WIB pada hari lemburnya.`,
  };
}

/**
 * SPKL harian satu tanggal sudah TERKUNCI: hanya sesudah 15:00:00.000 WIB pada
 * tanggal itu (kebalikan `batasKirimPerintah`: tepat 15:00:00.000 masih
 * terbuka, 15:00:00.001 terkunci). Tanggal yang akan datang tidak terkunci.
 * Berbasis waktu, tanpa job; tidak bergantung zona waktu proses.
 */
export function spklHarianTerkunci(tanggalIso: string, sekarang: Date): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tanggalIso);
  if (!m) return false;
  const batas = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), JAM_BATAS_KIRIM_WIB) - OFFSET_WIB_MS;
  return sekarang.getTime() > batas;
}

/**
 * Tenggang sesudah pengunci sebelum PDF/pesan dilayani: perintah yang lolos
 * pemeriksaan batas pada 14:59:59.9 masih sedang ditulis ke database.
 * TODO(confirm): 60 detik adalah perkiraan, bukan angka resmi.
 */
export const TENGGANG_SIAP_MS = 60_000;

/** SPKL harian siap diunduh / dikirim ke grup: terkunci + masa tenggang lewat. */
export function spklHarianSiap(tanggalIso: string, sekarang: Date): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tanggalIso);
  if (!m) return false;
  const batas = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), JAM_BATAS_KIRIM_WIB) - OFFSET_WIB_MS;
  return sekarang.getTime() > batas + TENGGANG_SIAP_MS;
}

/** Tanggal hari ini menurut WIB, `YYYY-MM-DD`; tidak bergantung zona waktu proses. */
export function tanggalIsoWib(sekarang: Date): string {
  return new Date(sekarang.getTime() + OFFSET_WIB_MS).toISOString().slice(0, 10);
}

/**
 * Sisa waktu menuju batas kirim (ms), dihitung dari jam yang diberikan
 * pemanggil. Nol atau negatif = batas sudah lewat (batas inklusif: tepat di
 * batas masih 0 ms tersisa dan masih boleh, jadi pemanggil memakai
 * `batasKirimPerintah` untuk keputusan, ini hanya untuk tampilan). null =
 * tanggal tidak sah.
 */
export function sisaMenujuBatasMs(tanggalIso: string, sekarang: Date): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tanggalIso);
  if (!m) return null;
  const batas = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), JAM_BATAS_KIRIM_WIB) - OFFSET_WIB_MS;
  return batas - sekarang.getTime();
}

/** "2 jam 05 menit", "4 menit 09 detik"; ms <= 0 menjadi "0 detik". */
export function formatSisaWaktu(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const jam = Math.floor(total / 3600);
  const menit = Math.floor((total % 3600) / 60);
  const detik = total % 60;
  if (jam >= 24) return `${Math.floor(jam / 24)} hari ${jam % 24} jam`;
  if (jam > 0) return `${jam} jam ${String(menit).padStart(2, "0")} menit`;
  if (menit > 0) return `${menit} menit ${String(detik).padStart(2, "0")} detik`;
  return `${detik} detik`;
}

export interface AnggotaPerintahInput {
  pegawaiId: string;
  jam: number;
}

export interface PerintahInput {
  anggota: AnggotaPerintahInput[];
  uraianTugas: string;
}

/** Daftar galat yang bisa ditampilkan; kosong = sah. */
export function validasiPerintah(input: PerintahInput): string[] {
  const galat: string[] = [];
  if (input.anggota.length < 1) galat.push("Pilih minimal satu anggota.");

  const terlihat = new Set<string>();
  let adaDuplikat = false;
  let jamTakSah = false;
  for (const a of input.anggota) {
    if (terlihat.has(a.pegawaiId)) adaDuplikat = true;
    terlihat.add(a.pegawaiId);
    if (!Number.isInteger(a.jam) || a.jam < 1 || a.jam > BATAS_JAM_PER_PERINTAH) jamTakSah = true;
  }
  if (adaDuplikat) galat.push("Ada anggota yang dipilih lebih dari sekali.");
  if (jamTakSah) {
    galat.push(`Jam lembur tiap anggota harus bilangan bulat 1 sampai ${BATAS_JAM_PER_PERINTAH}.`);
  }
  if (input.uraianTugas.trim() === "") galat.push("Uraian tugas wajib diisi.");
  return galat;
}

/**
 * Pegawai di `anggotaBaru` yang sudah punya perintah TERKIRIM pada tanggal yang
 * sama. Keputusan default: satu perintah per pegawai per tanggal.
 */
export function cariBentrok(
  anggotaBaru: string[],
  sudahTerkirim: { pegawaiId: string }[],
): string[] {
  const ada = new Set(sudahTerkirim.map((x) => x.pegawaiId));
  return [...new Set(anggotaBaru.filter((id) => ada.has(id)))];
}

// ---------------------------------------------------------------------------
// UBAH & BATAL PERINTAH (keputusan user 2026-12-01)
//
// Pembuat perintah boleh mengubah (anggota, jam, uraian) atau membatalkan
// perintah yang SUDAH terkirim, HANYA untuk perintah HARI INI (WIB) dan hanya
// sampai 15:00:00.000 WIB - batas yang sama dengan kirim. Sesudah itu SPKL
// harian terkunci. Perintah tanggal yang akan datang TIDAK bisa diubah
// (keputusan user: "hanya hari ini").
// ---------------------------------------------------------------------------

/** Batas panjang alasan ubah/batal. */
export const MAKS_ALASAN_UBAH = 500;

/** Apakah perintah bertanggal `tanggalIso` masih boleh diubah/dibatalkan sekarang. */
export function bolehUbahPerintah(tanggalIso: string, sekarang: Date): HasilBatasKirim {
  if (tanggalIso !== tanggalIsoWib(sekarang)) {
    return { boleh: false, alasan: "Hanya perintah lembur hari ini yang bisa diubah atau dibatalkan." };
  }
  const batas = batasKirimPerintah(tanggalIso, sekarang);
  if (!batas.boleh) {
    return {
      boleh: false,
      alasan: `Perintah lembur hanya bisa diubah atau dibatalkan sampai pukul ${String(JAM_BATAS_KIRIM_WIB).padStart(2, "0")}.00 WIB.`,
    };
  }
  return { boleh: true };
}

/** Alasan: wajib untuk BATAL, opsional untuk UBAH. Mengembalikan pesan galat atau null. */
export function validasiAlasan(alasan: string, wajib: boolean): string | null {
  const t = alasan.trim();
  if (wajib && t.length === 0) return "Alasan pembatalan wajib diisi.";
  if (t.length > MAKS_ALASAN_UBAH) return `Alasan maksimal ${MAKS_ALASAN_UBAH} karakter.`;
  return null;
}

/** Baris anggota perintah yang sudah ada (aktif = terkirim true). */
export interface BarisAnggotaLama {
  id: string;
  pegawaiId: string;
  jam: number;
  aktif: boolean;
}

export interface RencanaUbahAnggota {
  /** id baris yang dikeluarkan (terkirim -> null). */
  nonaktifkan: string[];
  /** Baris lama yang pernah dikeluarkan lalu dimasukkan lagi. */
  aktifkanUlang: { id: string; pegawaiId: string; jam: number }[];
  /** Anggota yang belum pernah ada di perintah ini. */
  buatBaru: AnggotaPerintahInput[];
  /** Anggota aktif yang jamnya berubah. */
  ubahJam: { id: string; jam: number }[];
  /** Ada anggota baru di perintah ini (perlu cek bentrok). */
  pegawaiMasuk: string[];
  adaPerubahan: boolean;
}

/**
 * Selisih anggota lama vs keadaan akhir yang dikirim klien. PURE. Urutan
 * masukan tidak berpengaruh. `sesudah` diasumsikan sudah lolos
 * validasiPerintah (tanpa duplikat, jam sah).
 */
export function rencanaUbahAnggota(
  lama: readonly BarisAnggotaLama[],
  sesudah: readonly AnggotaPerintahInput[]
): RencanaUbahAnggota {
  const petaLama = new Map(lama.map((b) => [b.pegawaiId, b]));
  const setSesudah = new Set(sesudah.map((a) => a.pegawaiId));
  const nonaktifkan = lama.filter((b) => b.aktif && !setSesudah.has(b.pegawaiId)).map((b) => b.id);
  const aktifkanUlang: RencanaUbahAnggota["aktifkanUlang"] = [];
  const buatBaru: AnggotaPerintahInput[] = [];
  const ubahJam: RencanaUbahAnggota["ubahJam"] = [];
  for (const a of sesudah) {
    const b = petaLama.get(a.pegawaiId);
    if (!b) buatBaru.push(a);
    else if (!b.aktif) aktifkanUlang.push({ id: b.id, pegawaiId: a.pegawaiId, jam: a.jam });
    else if (b.jam !== a.jam) ubahJam.push({ id: b.id, jam: a.jam });
  }
  const pegawaiMasuk = [...buatBaru.map((a) => a.pegawaiId), ...aktifkanUlang.map((a) => a.pegawaiId)];
  return {
    nonaktifkan,
    aktifkanUlang,
    buatBaru,
    ubahJam,
    pegawaiMasuk,
    adaPerubahan: nonaktifkan.length + aktifkanUlang.length + buatBaru.length + ubahJam.length > 0,
  };
}
