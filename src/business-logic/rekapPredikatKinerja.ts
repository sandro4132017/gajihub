// ============================================================================
// REKAP PENILAIAN e-KINERJA BKN -> PredikatKinerja (bobot 70% Tukin)
//
// PURE - pembacaan XLSX-nya di Server Action & MockEKinerjaAdapter; yang masuk
// ke sini cuma matriks baris yang sudah dibaca.
//
// Bentuk file (export portal e-Kinerja BKN):
//   baris 1 : "3013 - Kementerian Ketenagakerjaan"   (instansi)
//   baris 2 : "Subbagian Tata Usaha"                 (unit penilaian)
//   baris 3 : "Periode Bulanan 6 Tahun 2026"         (periode)
//   baris 5 : header | baris 6+: data
//   Kolom: No | NIP | Nama | Jabatan | Rating Hasil Kinerja |
//          Rating Perilaku Kerja | Predikat Kinerja Periodik
//
// PENTING - baris "unit" di kepala file adalah nama SUB-unit penilaian, BUKAN
// `Pegawai.satuanKerja`. Itu cuma informasi untuk ditampilkan; scoping
// kewenangan WAJIB dari `Pegawai.satuanKerja` hasil lookup NIP. Kalau
// tertukar, Kasubag TU bisa menulis predikat unit lain.
//
// Baris periode punya dua gaya di portal BKN: angka biasa dan ROMAWI
// ("Periode Bulanan V Tahun 2026"). Keduanya didukung.
// Rekap TAHUNAN DITOLAK dengan pesan jelas - skema PredikatKinerja per bulan.
//
// "Rating Hasil Kinerja" & "Rating Perilaku Kerja" disimpan tapi TIDAK dipakai
// menghitung: yang menentukan tetap "Predikat Kinerja Periodik" sesuai
// Permenaker 15/2024 + Kepsekjen 82/2025.
// ============================================================================

import { konversiPredikatKeNilaiPersen, type PredikatKinerja } from "./konversiPredikat";

/**
 * Label predikat di file e-Kinerja BKN -> enum internal.
 *
 * Pencocokan EXACT (setelah normalisasi spasi & huruf besar), SENGAJA BUKAN
 * "includes"/fuzzy: salah menebak predikat langsung mengubah komponen 70%
 * tunjangan kinerja orang. Label yang tidak ada di daftar ini DILEWATI
 * dengan alasan eksplisit supaya ketahuan, bukan diam-diam diasumsikan.
 *
 * "PERLU PERBAIKAN" dan "BUTUH PERBAIKAN" dipetakan ke slot yang sama -
 * lihat TODO(confirm) di konversiPredikat.ts soal padanan istilah ini.
 */
const PETA_PREDIKAT: Record<string, PredikatKinerja> = {
  "SANGAT BAIK": "SANGAT_BAIK",
  BAIK: "BAIK",
  "PERLU PERBAIKAN": "PERLU_PERBAIKAN",
  "BUTUH PERBAIKAN": "PERLU_PERBAIKAN",
  KURANG: "KURANG",
  "SANGAT KURANG": "SANGAT_KURANG",
};

/** Daftar label yang dikenali - buat ditampilkan di pesan error UI. */
export const LABEL_PREDIKAT_DIKENALI = Object.keys(PETA_PREDIKAT);

export interface BarisRekapPredikat {
  nip: string;
  nama: string | null;
  jabatan: string | null;
  /** Disimpan apa adanya di PredikatKinerja.hasilKerja - tidak dipakai hitung. */
  ratingHasilKinerja: string | null;
  ratingPerilakuKerja: string | null;
  /** Teks asli dari file, buat ditampilkan apa adanya. */
  predikatLabel: string;
  predikat: PredikatKinerja;
  nilaiAngka: number;
  /** Nomor baris Excel asal baris ini - dipakai melaporkan NIP kembar. */
  nomorBaris?: number;
}

export interface BarisRekapDilewati {
  /** Nomor baris di file (1-indexed, seperti yang dilihat user di Excel). */
  nomorBaris: number;
  nip: string | null;
  alasan: string;
}

export interface HasilParseRekapPredikat {
  /** Terisi kalau file tidak bisa diproses sama sekali. Kalau ada, `baris` pasti kosong. */
  error?: string;
  periodeBulan: number;
  periodeTahun: number;
  instansi: string | null;
  /** Nama unit penilaian dari kepala file - INFORMASI SAJA, jangan buat scoping. */
  unitPenilaian: string | null;
  baris: BarisRekapPredikat[];
  dilewati: BarisRekapDilewati[];
  /** Berapa baris NIP kembar (predikat sama) yang digabung diam-diam. */
  jumlahKembarDigabung?: number;
}

/** Alasan generik (tanpa NIP/predikat) supaya penggabung alasan bisa mengelompokkannya. */
export const ALASAN_NIP_KEMBAR_BEDA =
  "NIP muncul lebih dari sekali dengan predikat berbeda - tidak bisa dipastikan mana yang benar, periksa file e-Kinerja";

/**
 * Gabungkan baris NIP kembar dalam satu sheet.
 *  - Predikat SAMA: digabung diam-diam, baris pertama dipakai (file e-Kinerja
 *    memuat tiap pegawai dua kali dengan isi identik).
 *  - Predikat BERBEDA: SEMUA baris NIP itu ditolak. Memilih salah satu berarti
 *    menebak angka yang menentukan 70% tunjangan kinerja orang itu.
 */
export function gabungkanBarisKembar<T extends { nip: string; predikat: PredikatKinerja; nomorBaris?: number }>(
  baris: T[]
): { baris: T[]; ditolak: BarisRekapDilewati[]; jumlahKembarDigabung: number } {
  const kelompok = new Map<string, T[]>();
  for (const b of baris) {
    const daftar = kelompok.get(b.nip);
    if (daftar) daftar.push(b);
    else kelompok.set(b.nip, [b]);
  }

  const hasil: T[] = [];
  const ditolak: BarisRekapDilewati[] = [];
  let jumlahKembarDigabung = 0;
  for (const [nip, daftar] of kelompok) {
    if (daftar.length === 1) {
      hasil.push(daftar[0]);
      continue;
    }
    const beda = daftar.some((b) => b.predikat !== daftar[0].predikat);
    if (beda) {
      for (const b of daftar) {
        ditolak.push({ nomorBaris: b.nomorBaris ?? 0, nip, alasan: ALASAN_NIP_KEMBAR_BEDA });
      }
    } else {
      hasil.push(daftar[0]);
      jumlahKembarDigabung += daftar.length - 1;
    }
  }
  // Urutan asli file dipertahankan.
  hasil.sort((a, b) => (a.nomorBaris ?? 0) - (b.nomorBaris ?? 0));
  ditolak.sort((a, b) => a.nomorBaris - b.nomorBaris);
  return { baris: hasil, ditolak, jumlahKembarDigabung };
}

function teks(nilai: unknown): string | null {
  if (nilai === null || nilai === undefined) return null;
  const s = String(nilai).replace(/\s+/g, " ").trim();
  return s === "" ? null : s;
}

/** Normalisasi label predikat jadi enum internal; null kalau tidak dikenali. */
export function normalisasiPredikat(label: unknown): PredikatKinerja | null {
  const bersih = teks(label);
  if (!bersih) return null;
  return PETA_PREDIKAT[bersih.toUpperCase()] ?? null;
}

/**
 * Bulan dalam angka Romawi. Portal e-Kinerja BKN memakai DUA gaya penulisan
 * untuk baris periode yang sama:
 *   "Periode Bulanan 6 Tahun 2026"   (angka biasa - file contoh pertama)
 *   "Periode Bulanan V Tahun 2026"   (Romawi - ketemu waktu upload file Mei 2026)
 * Keduanya harus diterima.
 *
 * SENGAJA daftar tetap, bukan parser Romawi umum: dengan begini "IIII", "VV",
 * atau "XIII" ditolak sebagai tidak dikenali, bukan diterjemahkan diam-diam
 * jadi bulan yang salah. Salah bulan = predikat masuk ke periode yang keliru =
 * tukin bulan itu dihitung dari capaian kinerja orang di bulan lain.
 */
const BULAN_ROMAWI: Record<string, number> = {
  I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6,
  VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12,
};

/**
 * Baca "Periode Bulanan 6 Tahun 2026" atau "Periode Bulanan VI Tahun 2026"
 * jadi { bulan: 6, tahun: 2026 }.
 * Mengembalikan alasan penolakan (string) kalau bentuknya lain.
 */
export function parsePeriodeRekap(
  baris: string
): { ok: true; bulan: number; tahun: number } | { ok: false; alasan: string } {
  const bersih = baris.replace(/\s+/g, " ").trim();

  const bulanan = bersih.match(/periode\s+bulanan\s+([ivx]{1,4}|\d{1,2})\s+tahun\s+(\d{4})/i);
  if (bulanan) {
    const tokenBulan = bulanan[1];
    const tahun = Number(bulanan[2]);

    if (/^\d+$/.test(tokenBulan)) {
      const bulan = Number(tokenBulan);
      if (bulan < 1 || bulan > 12) return { ok: false, alasan: `bulan "${tokenBulan}" di luar 1-12` };
      return { ok: true, bulan, tahun };
    }

    const bulan = BULAN_ROMAWI[tokenBulan.toUpperCase()];
    if (bulan === undefined) {
      return { ok: false, alasan: `bulan Romawi "${tokenBulan}" tidak dikenali (yang sah: I sampai XII)` };
    }
    return { ok: true, bulan, tahun };
  }

  if (/periode\s+tahunan/i.test(bersih)) {
    return {
      ok: false,
      alasan:
        "file ini rekap TAHUNAN, sementara Gajihub menghitung tukin per bulan - unduh ulang rekap periode BULANAN dari e-Kinerja",
    };
  }

  return { ok: false, alasan: `baris periode tidak dikenali: "${bersih}"` };
}

/** Cari indeks kolom berdasarkan potongan nama header (case-insensitive). */
function cariKolom(header: (string | null)[], ...kandidat: string[]): number {
  for (const kata of kandidat) {
    const idx = header.findIndex((h) => h?.toLowerCase().includes(kata.toLowerCase()));
    if (idx >= 0) return idx;
  }
  return -1;
}

/**
 * Parse SELURUH isi file rekap. `matriks` = seluruh baris sheet (termasuk
 * blok kepala), sel kosong boleh null.
 */
export function parseRekapPredikatKinerja(matriks: unknown[][]): HasilParseRekapPredikat {
  const kosong: HasilParseRekapPredikat = {
    periodeBulan: 0,
    periodeTahun: 0,
    instansi: null,
    unitPenilaian: null,
    baris: [],
    dilewati: [],
  };

  // --- Cari baris header tabel: harus punya kolom NIP DAN kolom predikat ---
  // Dicari, bukan dipatok di indeks tetap, supaya file dengan jumlah baris
  // kepala berbeda (mis. ada baris nama satker tambahan) tetap terbaca.
  const idxHeader = matriks.findIndex((baris) => {
    const sel = baris.map((s) => teks(s)?.toLowerCase() ?? "");
    return sel.some((s) => s === "nip") && sel.some((s) => s.includes("predikat"));
  });
  if (idxHeader < 0) {
    return {
      ...kosong,
      error:
        'Baris header tidak ketemu - file ini sepertinya bukan "Rekap Penilaian" dari e-Kinerja BKN (dicari kolom "NIP" dan "Predikat Kinerja Periodik").',
    };
  }

  // --- Periode diambil dari blok kepala di atas header ---
  const barisKepala = matriks
    .slice(0, idxHeader)
    .map((b) => b.map((s) => teks(s)).filter(Boolean).join(" "))
    .filter(Boolean);

  let periode: { bulan: number; tahun: number } | null = null;
  let alasanPeriode = "baris periode tidak ditemukan di kepala file";
  for (const baris of barisKepala) {
    if (!/periode/i.test(baris)) continue;
    const hasil = parsePeriodeRekap(baris);
    if (hasil.ok) {
      periode = { bulan: hasil.bulan, tahun: hasil.tahun };
    } else {
      alasanPeriode = hasil.alasan;
    }
    break;
  }
  if (!periode) {
    return { ...kosong, error: `Periode tidak bisa dibaca dari file - ${alasanPeriode}.` };
  }

  const instansi = barisKepala[0] ?? null;
  // Baris kepala yang bukan instansi & bukan periode = unit penilaian.
  const unitPenilaian = barisKepala.slice(1).find((b) => !/periode/i.test(b)) ?? null;

  // --- Petakan kolom ---
  const header = matriks[idxHeader].map((s) => teks(s));
  const kolNip = cariKolom(header, "nip");
  const kolNama = cariKolom(header, "nama");
  const kolJabatan = cariKolom(header, "jabatan");
  const kolPredikat = cariKolom(header, "predikat");
  const kolRatingHasil = cariKolom(header, "rating hasil");
  const kolRatingPerilaku = cariKolom(header, "rating perilaku");

  const baris: BarisRekapPredikat[] = [];
  const dilewati: BarisRekapDilewati[] = [];

  for (let i = idxHeader + 1; i < matriks.length; i++) {
    const row = matriks[i];
    const nomorBaris = i + 1; // 1-indexed, sama dengan nomor baris di Excel
    const nip = teks(row[kolNip]);

    // Baris kosong (mis. footer/pemisah) dilewati diam-diam, bukan dilaporkan
    // sebagai masalah - kalau ADA isi tapi NIP-nya kosong, baru dilaporkan.
    const adaIsi = row.some((sel) => teks(sel) !== null);
    if (!adaIsi) continue;

    const selPredikat = kolPredikat >= 0 ? teks(row[kolPredikat]) : null;

    // Judul kolom yang diulang di tengah sheet (blok kedua) - bukan data.
    if (nip?.toLowerCase() === "nip" || selPredikat?.toLowerCase() === "predikat kinerja periodik") continue;

    // Kepala blok yang diulang (instansi / unit / periode): tanpa NIP, tanpa
    // predikat, dan HANYA satu sel teks di kolom paling kiri yang bukan kolom
    // data. Baris data yang NIP-nya kosong tapi punya predikat/nama TIDAK
    // kena aturan ini - itu tetap dilaporkan di bawah.
    if (!nip && !selPredikat && teksKepalaBlok(row, [kolNip, kolNama, kolJabatan, kolPredikat]) !== null) {
      const kepala = teksKepalaBlok(row, [kolNip, kolNama, kolJabatan, kolPredikat])!;
      if (/periode/i.test(kepala)) {
        const p = parsePeriodeRekap(kepala);
        if (!p.ok) {
          return { ...kosong, error: `Ada baris periode di tengah sheet (baris ${nomorBaris}) yang tidak bisa dibaca - ${p.alasan}.` };
        }
        if (p.bulan !== periode.bulan || p.tahun !== periode.tahun) {
          return {
            ...kosong,
            error: `Sheet ini memuat lebih dari satu periode (baris ${nomorBaris}: bulan ${p.bulan}/${p.tahun}, kepala sheet: ${periode.bulan}/${periode.tahun}) - pisahkan per periode.`,
          };
        }
      }
      continue;
    }
    if (!nip) {
      dilewati.push({ nomorBaris, nip: null, alasan: "kolom NIP kosong" });
      continue;
    }

    const predikatLabel = selPredikat;
    if (!predikatLabel) {
      dilewati.push({ nomorBaris, nip, alasan: "kolom Predikat Kinerja Periodik kosong" });
      continue;
    }

    const predikat = normalisasiPredikat(predikatLabel);
    if (!predikat) {
      dilewati.push({
        nomorBaris,
        nip,
        alasan: `predikat "${predikatLabel}" tidak dikenali (yang dikenali: ${LABEL_PREDIKAT_DIKENALI.join(", ")})`,
      });
      continue;
    }

    baris.push({
      nip,
      nama: kolNama >= 0 ? teks(row[kolNama]) : null,
      jabatan: kolJabatan >= 0 ? teks(row[kolJabatan]) : null,
      ratingHasilKinerja: kolRatingHasil >= 0 ? teks(row[kolRatingHasil]) : null,
      ratingPerilakuKerja: kolRatingPerilaku >= 0 ? teks(row[kolRatingPerilaku]) : null,
      predikatLabel,
      predikat,
      nilaiAngka: konversiPredikatKeNilaiPersen(predikat),
      nomorBaris,
    });
  }

  const gabung = gabungkanBarisKembar(baris);
  for (const d of gabung.ditolak) dilewati.push(d);
  dilewati.sort((a, b) => a.nomorBaris - b.nomorBaris);

  return {
    periodeBulan: periode.bulan,
    periodeTahun: periode.tahun,
    instansi,
    unitPenilaian,
    baris: gabung.baris,
    dilewati,
    jumlahKembarDigabung: gabung.jumlahKembarDigabung,
  };
}

/**
 * Teks kepala blok kalau baris ini cuma berisi SATU sel teks non-angka di
 * kolom pertama yang bukan kolom data; selain itu null.
 */
function teksKepalaBlok(row: unknown[], kolomData: number[]): string | null {
  const terisi = row.map((s, i) => ({ t: teks(s), i })).filter((x) => x.t !== null);
  if (terisi.length !== 1) return null;
  const { t, i } = terisi[0];
  if (kolomData.includes(i) || /^\d+$/.test(t!)) return null;
  return t;
}
