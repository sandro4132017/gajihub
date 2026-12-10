// ============================================================================
// SELISIH UPLOAD REKAP e-KINERJA vs DATA PredikatKinerja YANG SUDAH TERSIMPAN
//
// PURE - nol I/O. Data lama diambil Server Action, di sini cuma membandingkan.
//
// Aturan (keputusan user 2026-12):
//  - Yang menentukan Tukin (bobot 70%) HANYA `predikat` + `nilaiAngka`. Selisih
//    di dua kolom itu = "berubahNilai"; kalkulasi Tukin yang sudah dibuat jadi
//    basi dan `sourceSyncedAt` dicap ulang.
//  - Selisih di keterangan saja (rating hasil/perilaku, unit penilai, sumber,
//    cara input) = "berubahKeterangan": ditulis, tapi `sourceSyncedAt` TIDAK
//    disentuh - kalau dicap, penanda "predikat kinerja berubah" di kalkulasi
//    menyala padahal angkanya sama.
//  - Baris sama persis = "sama": tidak ditulis.
//  - File BKN tetap boleh menimpa input manual (MANUAL_ENTRY/MANUAL_EDIT);
//    yang predikatnya berbeda dihitung sebagai `menimpaManual` supaya terlihat
//    di laporan dan audit.
//  - NIP kembar dengan predikat BERBEDA untuk periode yang sama (antar sheet
//    atau antar file dalam satu upload) -> SEMUA barisnya ditolak, bukan
//    memilih salah satu. Predikat sama digabung, baris pertama dipakai.
// ============================================================================

import type { PredikatKinerja } from "./konversiPredikat";
import { ALASAN_NIP_KEMBAR_BEDA } from "./rekapPredikatKinerja";

export type JenisSelisih = "baru" | "berubahNilai" | "berubahKeterangan" | "sama";

export const SUMBER_UPLOAD_BKN = "e-Kinerja BKN";
export const CARA_INPUT_UPLOAD = "MANUAL_UPLOAD";

export interface DataLamaPredikat {
  predikat: string;
  nilaiAngka: number;
  hasilKerja: string | null;
  perilakuKerja: string | null;
  unitPenilaian: string | null;
  sourceSystem: string;
  inputMethod: string;
}

export interface BarisFilePredikat {
  predikat: PredikatKinerja;
  nilaiAngka: number;
  ratingHasilKinerja: string | null;
  ratingPerilakuKerja: string | null;
  unitPenilaian: string | null;
}

export interface HasilKlasifikasi {
  jenis: JenisSelisih;
  /** Input manual yang predikat/nilainya BERBEDA dan akan ditimpa file BKN. */
  menimpaManual: boolean;
}

const sama = (a: string | null | undefined, b: string | null | undefined) => (a ?? null) === (b ?? null);

function inputManual(inputMethod: string): boolean {
  return inputMethod === "MANUAL_ENTRY" || inputMethod === "MANUAL_EDIT";
}

/** Bandingkan baris file dengan data lama (undefined = belum ada). Nilai sudah dinormalisasi. */
export function klasifikasiBaris(baris: BarisFilePredikat, lama: DataLamaPredikat | undefined): HasilKlasifikasi {
  if (!lama) return { jenis: "baru", menimpaManual: false };

  if (lama.predikat !== baris.predikat || lama.nilaiAngka !== baris.nilaiAngka) {
    return { jenis: "berubahNilai", menimpaManual: inputManual(lama.inputMethod) };
  }

  // Predikat sama. Input manual yang predikatnya sama "naik" jadi sumber file
  // BKN (keterangannya berbeda) tanpa dianggap menimpa nilai.
  const keteranganSama =
    sama(lama.hasilKerja, baris.ratingHasilKinerja) &&
    sama(lama.perilakuKerja, baris.ratingPerilakuKerja) &&
    sama(lama.unitPenilaian, baris.unitPenilaian) &&
    lama.sourceSystem === SUMBER_UPLOAD_BKN &&
    lama.inputMethod === CARA_INPUT_UPLOAD;

  return { jenis: keteranganSama ? "sama" : "berubahKeterangan", menimpaManual: false };
}

/** `sourceSyncedAt` hanya dicap ulang kalau barisnya baru atau nilainya berubah. */
export function perluCapSyncUlang(jenis: JenisSelisih): boolean {
  return jenis === "baru" || jenis === "berubahNilai";
}

/** Kalkulasi Tukin yang sudah ada jadi basi hanya kalau nilainya yang berubah/baru. */
export function perluHitungUlangTukin(jenis: JenisSelisih): boolean {
  return jenis === "baru" || jenis === "berubahNilai";
}

export function perluDitulis(jenis: JenisSelisih): boolean {
  return jenis !== "sama";
}

/** Kunci pegawai + periode. */
export function kunciPegawaiPeriode(pegawaiId: string, bulan: number, tahun: number): string {
  return `${pegawaiId}|${bulan}|${tahun}`;
}

/** Kunci NIP + periode (NIP asli dari file, sebelum jadi pegawaiId). */
export function kunciNipPeriode(nip: string, bulan: number, tahun: number): string {
  return `${nip}|${bulan}|${tahun}`;
}

/**
 * Deduplikasi antar sheet/file dalam satu upload per pegawai + bulan + tahun.
 *  - `dipakai`: satu baris per kelompok (yang pertama) bila predikatnya sama.
 *  - `digabung`: duplikat berpredikat sama yang dibuang diam-diam.
 *  - `ditolak`: SEMUA baris kelompok yang predikatnya berbeda-beda, ditambah
 *    baris yang NIP + periodenya sudah ditolak parser di sheet lain karena
 *    kembar beda predikat (`nipDitolakParser`, kunci `kunciNipPeriode`) -
 *    kalau tidak, sheet yang kebetulan memuat NIP itu satu kali lolos dan
 *    menulis salah satu dari predikat yang saling bertentangan.
 */
export function deduplikasiAntarSheet<
  T extends { pegawaiId: string; nip: string; periodeBulan: number; periodeTahun: number; predikat: string },
>(
  items: T[],
  nipDitolakParser: ReadonlySet<string> = new Set()
): { dipakai: T[]; digabung: T[]; ditolak: T[]; alasanDitolak: string } {
  const kelompok = new Map<string, T[]>();
  const ditolak: T[] = [];
  for (const it of items) {
    if (nipDitolakParser.has(kunciNipPeriode(it.nip, it.periodeBulan, it.periodeTahun))) {
      ditolak.push(it);
      continue;
    }
    const k = kunciPegawaiPeriode(it.pegawaiId, it.periodeBulan, it.periodeTahun);
    const daftar = kelompok.get(k);
    if (daftar) daftar.push(it);
    else kelompok.set(k, [it]);
  }
  const dipakai: T[] = [];
  const digabung: T[] = [];
  for (const daftar of kelompok.values()) {
    if (daftar.some((d) => d.predikat !== daftar[0].predikat)) {
      ditolak.push(...daftar);
    } else {
      dipakai.push(daftar[0]);
      digabung.push(...daftar.slice(1));
    }
  }
  return { dipakai, digabung, ditolak, alasanDitolak: ALASAN_NIP_KEMBAR_BEDA };
}

export interface BarisUpsertPredikat extends BarisFilePredikat {
  pegawaiId: string;
  periodeBulan: number;
  periodeTahun: number;
  jenis: JenisSelisih;
}

/**
 * Payload upsert PredikatKinerja untuk satu baris, atau null kalau barisnya
 * "sama" (tidak ditulis). `create` SELALU memuat sourceSyncedAt; `update`
 * memuatnya HANYA untuk berubahNilai - perubahan keterangan tidak boleh
 * menyalakan penanda "predikat kinerja berubah" di kalkulasi.
 */
export function susunUpsertPredikat(b: BarisUpsertPredikat, sekarang: Date) {
  if (b.jenis === "sama") return null;
  const data = {
    predikat: b.predikat,
    nilaiAngka: b.nilaiAngka,
    // Dua rating penyusun predikat, apa adanya dari file; tidak dipakai menghitung.
    hasilKerja: b.ratingHasilKinerja,
    perilakuKerja: b.ratingPerilakuKerja,
    unitPenilaian: b.unitPenilaian,
    sourceSystem: SUMBER_UPLOAD_BKN,
    inputMethod: CARA_INPUT_UPLOAD,
  };
  return {
    where: {
      pegawaiId_periodeBulan_periodeTahun: {
        pegawaiId: b.pegawaiId,
        periodeBulan: b.periodeBulan,
        periodeTahun: b.periodeTahun,
      },
    },
    create: {
      pegawaiId: b.pegawaiId,
      periodeBulan: b.periodeBulan,
      periodeTahun: b.periodeTahun,
      ...data,
      sourceSyncedAt: sekarang,
    },
    // Cabang update untuk baris "baru" hanya terjadi kalau baris itu keburu
    // dibuat proses lain di antara baca dan tulis - nilainya tidak kita
    // ketahui, jadi dicap seperti perubahan nilai (lebih baik peringatan
    // hitung ulang yang berlebih daripada perubahan yang tidak terdeteksi).
    update: b.jenis === "berubahNilai" || b.jenis === "baru" ? { ...data, sourceSyncedAt: sekarang } : data,
  };
}

export interface ItemRingkasan {
  satuanKerja: string;
  predikatLabel: string;
  jenis: JenisSelisih;
  menimpaManual: boolean;
  terkunci: boolean;
}

export interface RingkasanSheet {
  jumlahBaru: number;
  jumlahBerubah: number;
  jumlahSama: number;
  jumlahMenimpaManual: number;
  /** Yang benar-benar ditulis = baru + berubah. */
  jumlahTersimpan: number;
  ditolak: { alasan: string; jumlah: number }[];
  /** Baris di periode yang rekap Tukin-nya sudah terkirim ke PPABP: tidak ditulis. */
  terkunci: number;
  terkunciSama: number;
  terkunciBerbeda: number;
  jumlahKembarDigabung: number;
  perSatuanKerja: { satuanKerja: string; jumlah: number }[];
  perPredikat: { predikat: string; jumlah: number }[];
}

function hitungPer<T>(items: T[], kunci: (t: T) => string): [string, number][] {
  const peta = new Map<string, number>();
  for (const it of items) peta.set(kunci(it), (peta.get(kunci(it)) ?? 0) + 1);
  return [...peta.entries()].sort((a, b) => b[1] - a[1]);
}

/**
 * Ringkasan satu sheet - termasuk sheet yang SEMUA barisnya ditolak/terkunci
 * (angka tersimpan 0, tapi sheet-nya tetap dilaporkan).
 */
export function susunRingkasanSheet(
  items: ItemRingkasan[],
  alasanDitolak: string[],
  jumlahKembarDigabung: number
): RingkasanSheet {
  const aktif = items.filter((i) => !i.terkunci);
  const terkunci = items.filter((i) => i.terkunci);
  const ditulis = aktif.filter((i) => perluDitulis(i.jenis));

  const peta = new Map<string, number>();
  for (const a of alasanDitolak) peta.set(a, (peta.get(a) ?? 0) + 1);

  const jumlahBaru = aktif.filter((i) => i.jenis === "baru").length;
  const jumlahBerubah = aktif.filter((i) => i.jenis === "berubahNilai" || i.jenis === "berubahKeterangan").length;
  return {
    jumlahBaru,
    jumlahBerubah,
    jumlahSama: aktif.filter((i) => i.jenis === "sama").length,
    jumlahMenimpaManual: aktif.filter((i) => i.menimpaManual).length,
    jumlahTersimpan: jumlahBaru + jumlahBerubah,
    ditolak: [...peta.entries()].map(([alasan, jumlah]) => ({ alasan, jumlah })),
    terkunci: terkunci.length,
    terkunciSama: terkunci.filter((i) => i.jenis === "sama").length,
    terkunciBerbeda: terkunci.filter((i) => i.jenis !== "sama").length,
    jumlahKembarDigabung,
    perSatuanKerja: hitungPer(ditulis, (i) => i.satuanKerja).map(([satuanKerja, jumlah]) => ({ satuanKerja, jumlah })),
    perPredikat: hitungPer(ditulis, (i) => i.predikatLabel).map(([predikat, jumlah]) => ({ predikat, jumlah })),
  };
}

/**
 * Periode yang tidak punya satu baris pun yang diterima: tidak ada yang baru,
 * berubah, maupun sama - semuanya ditolak atau terkunci.
 */
export function semuaBarisDitolak(r: { jumlahBaru: number; jumlahBerubah: number; jumlahSama: number }): boolean {
  return r.jumlahBaru + r.jumlahBerubah + r.jumlahSama === 0;
}
