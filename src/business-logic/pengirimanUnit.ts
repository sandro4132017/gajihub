// ============================================================================
// PENGIRIMAN REKAP UNIT - keadaan satu unit pada satu periode.
//
// PURE - nol I/O. Pemanggilnya yang membaca baris PengirimanUnit dari
// database lalu menyerahkannya ke sini.
//
// MENGGANTIKAN APPROVAL BERJENJANG (keputusan user 2026-09-02). Yang lama:
// tiap kalkulasi disetujui satu per satu, Kasubag TU jenjang 1 lalu PPABP
// jenjang final, dan kalkulasi ulang MERESET seluruh siklus itu ke DRAFT.
// Untuk unit berisi ratusan pegawai, satu kali hitung ulang membatalkan
// ratusan persetujuan yang isinya sama - di Biro Keuangan periode 7/2026
// tercatat 278 baris ApprovalLog untuk 47 pegawai, siklusnya terulang tiga
// kali.
//
// Yang baru: SATU keputusan per unit per periode PER KOMPONEN. Kasubag TU
// menekan Kirim ketika dia yakin, dan sejak itu angka komponen itu terkunci.
//
// PER KOMPONEN (keputusan user 2026-12-01): TUKIN dan UANG_MAKAN (menaungi
// juga Uang Lembur) dikirim terpisah, karena predikat kinerja hanya dipakai
// Tukin - uang makan tidak boleh ikut menunggunya. Presensi terkunci begitu
// komponen MANA PUN terkirim (lihat `terkunciApaPun`).
// ============================================================================

import { alasanTteBelumLengkap, ringkasSyaratTte, type MasukanSyaratTte } from "./sptjmUnit";

/** Bentuk minimal baris PengirimanUnit yang dibutuhkan modul ini. */
export interface BarisPengiriman {
  status: string;
  dikirimPada: Date;
  alasanKembali: string | null;
}

export type KeadaanPengiriman = "BELUM_KIRIM" | "TERKIRIM" | "DIKEMBALIKAN";

// ---------------------------------------------------------------------------
// KOMPONEN KIRIMAN
// ---------------------------------------------------------------------------

export type KomponenKirim = "TUKIN" | "UANG_MAKAN";

/** Urutan tampil: Uang Makan dulu, karena biasanya siap lebih dulu. */
export const KOMPONEN_KIRIM: readonly KomponenKirim[] = ["UANG_MAKAN", "TUKIN"];

export const LABEL_KOMPONEN_KIRIM: Record<KomponenKirim, string> = {
  TUKIN: "Tukin",
  UANG_MAKAN: "Uang Makan & Lembur",
};

/** Whitelist untuk nilai dari form - jangan percaya string mentah. */
export function adalahKomponenKirim(x: unknown): x is KomponenKirim {
  return x === "TUKIN" || x === "UANG_MAKAN";
}

/** Baris PengirimanUnit beserta komponennya. */
export interface BarisPengirimanKomponen extends BarisPengiriman {
  komponen: string;
}

/** Baris milik satu komponen, atau `null` kalau komponen itu belum pernah dikirim. */
export function barisKomponen<T extends BarisPengirimanKomponen>(
  baris: readonly T[],
  komponen: KomponenKirim
): T | null {
  return baris.find((b) => b.komponen === komponen) ?? null;
}

/** Status tiap komponen dari baris (unit, periode) yang dibaca dari database. */
export function statusPerKomponen(baris: readonly BarisPengirimanKomponen[]): Record<KomponenKirim, StatusUnit> {
  return {
    TUKIN: statusUnit(barisKomponen(baris, "TUKIN")),
    UANG_MAKAN: statusUnit(barisKomponen(baris, "UANG_MAKAN")),
  };
}

/**
 * Terkunci kalau komponen MANA PUN sudah terkirim. Dipakai untuk hal yang
 * membentuk KEDUA komponen - presensi dan pengecualian pegawai: mengubahnya
 * setelah salah satu komponen terkirim membuat angka terkirim berbeda dari
 * faktanya tanpa ada yang tahu (keputusan user 2026-12-01).
 */
export function terkunciApaPun(baris: readonly BarisPengirimanKomponen[]): boolean {
  return baris.some((b) => statusUnit(b).terkunci);
}

/**
 * Satu baris wakil untuk tampilan yang hanya punya satu chip per unit
 * (papan progres, dashboard). Urutan prioritas: ada yang DIKEMBALIKAN ->
 * baris itu (perlu tindakan); ada komponen yang BELUM dikirim -> `null`
 * (belum kirim); semua TERKIRIM -> kiriman paling akhir.
 */
export function barisWakil<T extends BarisPengirimanKomponen>(baris: readonly T[]): T | null {
  // Urutan tetap (KOMPONEN_KIRIM), bukan urutan baris dari database.
  for (const k of KOMPONEN_KIRIM) {
    const b = barisKomponen(baris, k);
    if (b && b.status !== "TERKIRIM") return b;
  }
  if (KOMPONEN_KIRIM.some((k) => !barisKomponen(baris, k))) return null;
  const waktu = (b: T) => (b.dikirimPada instanceof Date ? b.dikirimPada.getTime() : 0);
  return [...baris].sort((a, b) => waktu(b) - waktu(a))[0] ?? null;
}

/** Kelompokkan baris per kunci (mis. satker, atau `bulan|tahun`). */
export function kelompokkanBaris<T>(baris: readonly T[], kunci: (b: T) => string): Map<string, T[]> {
  const peta = new Map<string, T[]>();
  for (const b of baris) {
    const k = kunci(b);
    const ada = peta.get(k);
    if (ada) ada.push(b);
    else peta.set(k, [b]);
  }
  return peta;
}

export interface StatusUnit {
  keadaan: KeadaanPengiriman;
  /**
   * Terkunci = kalkulasi periode ini tidak boleh dihitung ulang, disunting,
   * atau dihapus. Ini satu-satunya sumber kebenaran soal kunci - jangan
   * membandingkan string status di tempat lain.
   */
  terkunci: boolean;
  /** Kalau DIKEMBALIKAN, apa yang diminta PPABP untuk diperbaiki. */
  alasanKembali: string | null;
}

/**
 * `null` berarti unit ini belum pernah mengirim untuk periode tersebut -
 * memang tidak ada barisnya. Sengaja begitu, bukan baris berstatus "DRAFT":
 * "belum pernah kirim" dan "sudah kirim lalu dikembalikan" adalah dua
 * keadaan yang berbeda dan berbeda pula tindak lanjutnya.
 */
/**
 * "A", "A dan B", "A, B, dan C" - bukan "A dan B dan C".
 *
 * Tiga tabel wajib diperiksa, jadi bentuk tiga butir itu yang paling sering
 * muncul dan paling janggal kalau disambung dengan "dan" berulang.
 */
function daftarTeks(butir: readonly string[]): string {
  if (butir.length <= 1) return butir[0] ?? "";
  if (butir.length === 2) return `${butir[0]} dan ${butir[1]}`;
  return `${butir.slice(0, -1).join(", ")}, dan ${butir[butir.length - 1]}`;
}
export function statusUnit(baris: BarisPengiriman | null): StatusUnit {
  if (baris === null) {
    return { keadaan: "BELUM_KIRIM", terkunci: false, alasanKembali: null };
  }
  if (baris.status === "TERKIRIM") {
    return { keadaan: "TERKIRIM", terkunci: true, alasanKembali: null };
  }
  return { keadaan: "DIKEMBALIKAN", terkunci: false, alasanKembali: baris.alasanKembali };
}

// ---------------------------------------------------------------------------
// VERIFIKASI TABEL - Kasubag TU memeriksa tiap tabel sebelum rekapnya dikirim.
//
// Keputusan user 2026-09-22: "kasubag TU perlu cek 3 tabel ... jika 3 itu udah
// di cek baru bisa di kirim ke PPABP".
// ---------------------------------------------------------------------------

export type JenisTabelKalkulasi =
  | "PERUBAHAN_PEGAWAI"
  | "TUKIN"
  | "UANG_MAKAN"
  | "UANG_LEMBUR";

/**
 * Urutan tampil di panel - mengikuti urutan orang memeriksanya.
 *
 * PERUBAHAN_PEGAWAI ditaruh PALING ATAS, bukan ditambahkan di ekor daftar:
 * kelas jabatan, satuan kerja, dan status kepegawaian adalah BAHAN ketiga
 * tabel di bawahnya. Memeriksa angka tukin sebelum memastikan kelas
 * jabatannya masih yang benar berarti memeriksa hasil dari bahan yang belum
 * diperiksa.
 */
export const TABEL_KALKULASI: readonly JenisTabelKalkulasi[] = [
  "PERUBAHAN_PEGAWAI",
  "TUKIN",
  "UANG_MAKAN",
  "UANG_LEMBUR",
];

/**
 * Tabel yang WAJIB tercentang sebelum Kirim terbuka.
 *
 * UANG_MAKAN sengaja di luar daftar ini ("untuk uang makan kita belum dulu",
 * user 2026-09-22) - tetap tampil di panel supaya ketiganya kelihatan sebagai
 * satu rangkaian, tapi belum menahan pengiriman. Memindahkannya jadi wajib
 * cukup menambahkannya di sini; tidak ada tempat lain yang perlu diubah.
 *
 * KOSONG sejak 2026-11-16 (keputusan user): menandatangani SPTJM lewat TTE
 * sudah setara dengan menyatakan tabelnya diperiksa, jadi centang "Tandai
 * sudah diperiksa" tidak lagi menahan pengiriman. Yang menahan sekarang SPTJM
 * (sptjmUnit.ts). Termasuk Jam Lembur, walau SPTJM Lembur belum diwajibkan
 * selama uang lembur ditunda - diterima user secara sadar.
 *
 * Fungsi & tabel verifikasi dibiarkan ada supaya catatan lama tetap terbaca
 * dan syarat bisa dihidupkan lagi cukup dengan mengisi daftar ini.
 */
export const TABEL_WAJIB_DIVERIFIKASI: readonly JenisTabelKalkulasi[] = [];

/**
 * Komponen kiriman pemilik tiap tabel periksa. PERUBAHAN_PEGAWAI ikut Tukin
 * (kelas jabatan & status adalah bahan Tukin); Jam Lembur ikut Uang Makan.
 */
export const KOMPONEN_TABEL: Record<JenisTabelKalkulasi, KomponenKirim> = {
  PERUBAHAN_PEGAWAI: "TUKIN",
  TUKIN: "TUKIN",
  UANG_MAKAN: "UANG_MAKAN",
  UANG_LEMBUR: "UANG_MAKAN",
};

export const TABEL_PER_KOMPONEN: Record<KomponenKirim, readonly JenisTabelKalkulasi[]> = {
  TUKIN: ["PERUBAHAN_PEGAWAI", "TUKIN"],
  UANG_MAKAN: ["UANG_MAKAN", "UANG_LEMBUR"],
};

export const LABEL_TABEL_KALKULASI: Record<JenisTabelKalkulasi, string> = {
  PERUBAHAN_PEGAWAI: "Daftar Perubahan Data Pegawai",
  TUKIN: "Tabel Tukin",
  UANG_MAKAN: "Tabel Uang Makan",
  UANG_LEMBUR: "Tabel Jam Lembur",
};

/** PURE. Daftar tabel wajib yang BELUM dicentang - kosong berarti sudah lengkap. */
export function tabelBelumDiverifikasi(
  sudah: readonly JenisTabelKalkulasi[]
): JenisTabelKalkulasi[] {
  const punya = new Set(sudah);
  return TABEL_WAJIB_DIVERIFIKASI.filter((t) => !punya.has(t));
}

export interface KesiapanKirim {
  totalPegawai: number;
  jumlahKalkulasi: number;
  /**
   * Kalkulasi yang sumbernya sudah berubah atau DIHAPUS setelah angkanya
   * dibekukan. Opsional supaya pemanggil lama tidak berubah perilakunya;
   * tidak diisi berarti "tidak ada yang basi".
   */
  jumlahBasi?: number;
  /**
   * Tabel yang sudah dicentang "saya sudah periksa" oleh Kasubag TU.
   *
   * Opsional dengan alasan yang sama seperti `jumlahBasi`: pemanggil lama
   * (dan test lama) tidak berubah perilakunya. Tidak diisi = syarat
   * verifikasi tidak ditagih.
   */
  tabelDiverifikasi?: readonly JenisTabelKalkulasi[];
  /**
   * Keadaan TTE SPTJM (src/business-logic/sptjmUnit.ts). Diisi = TTE ditagih
   * sebagai syarat kirim. Opsional HANYA supaya pemanggil/test lama tetap
   * jalan; gerbang di server (kirimRekapUnitAction) WAJIB mengisinya.
   */
  sptjm?: MasukanSyaratTte;
  /** Komponen yang akan dikirim - hanya untuk bunyi pesan. */
  komponen?: KomponenKirim;
}

export interface HasilCekKirim {
  boleh: boolean;
  /** Diisi HANYA kalau `boleh` false - kalimat yang ditampilkan apa adanya. */
  alasan: string | null;
}

/**
 * Apakah unit ini boleh menekan Kirim sekarang.
 *
 * SYARATNYA CUMA SATU DAN SENGAJA KERAS: setiap pegawai aktif di unit itu
 * harus sudah punya kalkulasi. Mengirim rekap yang sebagian orangnya belum
 * terhitung berarti mengirim daftar yang orangnya hilang - dan karena
 * kirimannya TERKUNCI, orang yang hilang itu baru bisa ditambahkan setelah
 * PPABP mengembalikan seluruh kiriman. Menahannya di sini jauh lebih murah.
 *
 * TIDAK ada syarat "tidak boleh ada anomali". Anomali adalah hal yang
 * memang dinilai manusia - itulah gunanya tombol Kirim dipegang Kasubag TU
 * dan bukan dijalankan otomatis.
 */
export function cekBolehKirim(k: KesiapanKirim, status: StatusUnit): HasilCekKirim {
  const label = k.komponen ? LABEL_KOMPONEN_KIRIM[k.komponen] : null;
  if (status.terkunci) {
    return {
      boleh: false,
      alasan: label
        ? `Rekap ${label} periode ini sudah dikirim dan sedang dikunci di PPABP.`
        : "Rekap periode ini sudah dikirim dan sedang dikunci di PPABP.",
    };
  }
  if (k.totalPegawai <= 0) {
    return { boleh: false, alasan: "Tidak ada pegawai aktif di unit ini pada periode tersebut." };
  }
  if (k.jumlahKalkulasi < k.totalPegawai) {
    const kurang = k.totalPegawai - k.jumlahKalkulasi;
    return {
      boleh: false,
      alasan: `${kurang} dari ${k.totalPegawai} pegawai belum punya hasil kalkulasi${label ? ` ${label}` : ""}. Jalankan kalkulasi dulu - kiriman yang sudah terkunci tidak bisa ditambahi.`,
    };
  }
  // PUNYA BARIS TUKIN TIDAK SAMA DENGAN SIAP KIRIM.
  //
  // Baris yang presensi atau predikatnya berubah - atau DIHAPUS - setelah
  // angkanya dibekukan tetap berdiri dengan nilai lama. Tanpa penjagaan ini
  // ia ikut terkirim, terkunci, lalu masuk ADK dan dibayar: angka yang
  // dihitung dari data yang sudah tidak ada.
  if ((k.jumlahBasi ?? 0) > 0) {
    return {
      boleh: false,
      alasan: `${k.jumlahBasi} pegawai angkanya sudah basi - sumbernya berubah atau dihapus setelah ${label ?? "Tukin"} dihitung. Hitung ulang dulu; kiriman yang terkunci tidak bisa diperbaiki sendiri.`,
    };
  }
  // VERIFIKASI DITAGIH PALING AKHIR, sesudah seluruh syarat data terpenuhi.
  //
  // Urutannya disengaja: mencentang "sudah saya periksa" mendahului kalkulasi
  // yang lengkap berarti memeriksa tabel yang masih akan berubah. Dengan
  // ditagih terakhir, yang muncul lebih dulu selalu pesan tentang datanya -
  // dan centangnya baru diminta ketika memang sudah ada yang bisa diperiksa.
  if (k.tabelDiverifikasi !== undefined) {
    const kurang = tabelBelumDiverifikasi(k.tabelDiverifikasi);
    if (kurang.length > 0) {
      return {
        boleh: false,
        // NAMA TABELNYA TETAP DISEBUT. Daftar syarat di sebelahnya cuma
        // menghitung ("0 dari 3") - ia tidak menjawab tabel MANA, dan
        // checklist-nya berada di kolom lain yang di layar sempit jauh
        // dari sini.
        //
        // Ekornya ("itu yang membuka tombol kirim") dibuang: terlalu kasual
        // untuk layar yang menahan pengiriman pembayaran, dan pembacanya
        // sudah paham maksud daftar syarat.
        alasan: `Belum diperiksa: ${daftarTeks(
          kurang.map((t) => LABEL_TABEL_KALKULASI[t])
        )}. Centang setelah memeriksanya.`,
      };
    }
  }
  // TTE SPTJM DITAGIH PALING AKHIR - sesudah data & pemeriksaan. SPTJM
  // menyatakan hitungan sudah benar; menandatanganinya sebelum kalkulasi
  // lengkap dan diperiksa berarti menyatakan angka yang masih akan berubah.
  // Tanpa jalan darurat bila BSrE gangguan (keputusan user).
  if (k.sptjm !== undefined) {
    const alasanTte = alasanTteBelumLengkap(ringkasSyaratTte(k.sptjm));
    if (alasanTte) return { boleh: false, alasan: alasanTte };
  }
  return { boleh: true, alasan: null };
}

/**
 * Ringkasan progres seluruh unit, untuk papan di dashboard PPABP & Kasubag TU.
 *
 * Unit yang TIDAK punya baris pengiriman tetap dihitung sebagai "belum
 * kirim" - justru merekalah yang perlu dilihat PPABP. Karena itu daftar
 * unitnya datang dari luar (`semuaUnit`), bukan disimpulkan dari baris
 * pengiriman yang ada.
 */
export interface ProgresUnit {
  satuanKerja: string;
  keadaan: KeadaanPengiriman;
  dikirimPada: Date | null;
  alasanKembali: string | null;
}

export function rangkumProgres(
  semuaUnit: readonly string[],
  pengiriman: ReadonlyMap<string, BarisPengiriman>
): ProgresUnit[] {
  return [...semuaUnit]
    .sort((a, b) => a.localeCompare(b, "id-ID"))
    .map((satuanKerja) => {
      const baris = pengiriman.get(satuanKerja) ?? null;
      const st = statusUnit(baris);
      return {
        satuanKerja,
        keadaan: st.keadaan,
        dikirimPada: baris?.dikirimPada ?? null,
        alasanKembali: st.alasanKembali,
      };
    });
}

/** Cacah per keadaan, buat kalimat "12 dari 20 unit sudah mengirim". */
export function cacahProgres(progres: readonly ProgresUnit[]): Record<KeadaanPengiriman, number> {
  const hasil: Record<KeadaanPengiriman, number> = {
    BELUM_KIRIM: 0,
    TERKIRIM: 0,
    DIKEMBALIKAN: 0,
  };
  for (const p of progres) hasil[p.keadaan]++;
  return hasil;
}


// ---------------------------------------------------------------------------
// SISI SEBERANG: satu unit, BANYAK periode.
//
// `rangkumProgres` di atas menjawab "unit mana yang belum kirim bulan ini" -
// pertanyaan PPABP. Yang di bawah menjawab pertanyaan Kasubag TU: "periode
// mana saja yang sudah SAYA kirim, dan mana yang belum".
//
// Sebelum ini pertanyaan itu cuma bisa dijawab dengan mengganti filter
// periode satu per satu lalu mengingat hasilnya - dan periode yang TIDAK
// dibuka tidak pernah terlihat, persis kelemahan yang sama yang membuat
// `rangkumProgres` harus menerima `semuaUnit` dari luar.
// ---------------------------------------------------------------------------

/**
 * Keadaan satu periode bagi satu unit.
 *
 * `BELUM_DIHITUNG` BUKAN salah satu `KeadaanPengiriman` - sengaja. Unit yang
 * belum menghitung dan unit yang sudah menghitung tapi belum menekan Kirim
 * sama-sama "belum kirim", tapi tindak lanjutnya berbeda jauh: yang pertama
 * harus menjalankan kalkulasi dulu, yang kedua tinggal menekan satu tombol.
 * Menyatukan keduanya jadi satu chip abu-abu menyembunyikan beda itu.
 */
export type KeadaanPeriode = KeadaanPengiriman | "BELUM_DIHITUNG";

export interface PeriodeUnit {
  periodeBulan: number;
  periodeTahun: number;
  keadaan: KeadaanPeriode;
  /** Berapa pegawai yang sudah punya kalkulasi Tukin pada periode ini. */
  jumlahKalkulasi: number;
  dikirimPada: Date | null;
  dikirimOleh: string | null;
  alasanKembali: string | null;
}

export interface PeriodeTersedia {
  periodeBulan: number;
  periodeTahun: number;
  /** Cacah kalkulasi Tukin unit ini pada periode itu. 0 = belum dihitung. */
  jumlahKalkulasi: number;
}

/**
 * Riwayat pengiriman unit ini, satu baris per periode, TERBARU DI ATAS.
 *
 * `periodeTersedia` datang dari luar dan harus berisi SELURUH periode yang
 * datanya ada - bukan disimpulkan dari baris pengiriman. Kalau disimpulkan,
 * periode yang belum pernah dikirim tidak akan pernah muncul, padahal justru
 * itu yang dicari.
 */
export function riwayatPengirimanPeriode(
  periodeTersedia: readonly PeriodeTersedia[],
  pengiriman: ReadonlyMap<string, BarisPengiriman & { dikirimOleh?: string | null }>
): PeriodeUnit[] {
  return [...periodeTersedia]
    .sort((a, b) => b.periodeTahun - a.periodeTahun || b.periodeBulan - a.periodeBulan)
    .map((p) => {
      const baris = pengiriman.get(`${p.periodeBulan}|${p.periodeTahun}`) ?? null;
      const st = statusUnit(baris);
      return {
        periodeBulan: p.periodeBulan,
        periodeTahun: p.periodeTahun,
        // Belum dihitung hanya berlaku kalau memang belum dikirim. Periode
        // yang sudah terkirim TIDAK pernah turun pangkat jadi "belum
        // dihitung" gara-gara barisnya dihapus belakangan - yang dikirim
        // sudah dibekukan, dan menampilkannya sebagai belum dihitung akan
        // mengundang orang menghitung ulang kiriman yang terkunci.
        keadaan:
          st.keadaan === "BELUM_KIRIM" && p.jumlahKalkulasi === 0 ? "BELUM_DIHITUNG" : st.keadaan,
        jumlahKalkulasi: p.jumlahKalkulasi,
        dikirimPada: baris?.dikirimPada ?? null,
        dikirimOleh: baris?.dikirimOleh ?? null,
        alasanKembali: st.alasanKembali,
      };
    });
}

/** Cacah per keadaan, buat kalimat "3 dari 8 periode sudah dikirim". */
export function cacahPeriode(riwayat: readonly PeriodeUnit[]): Record<KeadaanPeriode, number> {
  const hasil: Record<KeadaanPeriode, number> = {
    BELUM_DIHITUNG: 0,
    BELUM_KIRIM: 0,
    TERKIRIM: 0,
    DIKEMBALIKAN: 0,
  };
  for (const p of riwayat) hasil[p.keadaan]++;
  return hasil;
}
