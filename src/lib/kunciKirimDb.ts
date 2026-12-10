// Pemeriksaan kunci kiriman rekap unit untuk jalur TULIS massal (sinkron
// presensi, upload/hapus predikat). Satu query untuk banyak unit & periode.

import type { PrismaClient } from "@prisma/client";
import { KOMPONEN_KIRIM, LABEL_KOMPONEN_KIRIM, type KomponenKirim } from "../business-logic/pengirimanUnit";

/** Kunci gabungan satker + periode, dipakai sebagai isi Set hasil. */
export function kunciSatkerPeriode(satuanKerja: string, bulan: number, tahun: number): string {
  return `${satuanKerja}|${bulan}|${tahun}`;
}

/**
 * Pasangan (satker, periode) yang SUDAH TERKIRIM ke PPABP - artinya terkunci.
 *
 * `komponen`: "APA_PUN" = terkunci kalau komponen mana pun terkirim (untuk
 * PRESENSI, yang membentuk Tukin DAN uang makan); "TUKIN" = hanya kiriman
 * Tukin (untuk PREDIKAT KINERJA, yang hanya dipakai Tukin). Keputusan user
 * 2026-12-01.
 */
export async function satkerPeriodeTerkunci(
  db: Pick<PrismaClient, "pengirimanUnit">,
  periode: readonly { bulan: number; tahun: number }[],
  komponen: KomponenKirim | "APA_PUN"
): Promise<Set<string>> {
  const unik = [...new Map(periode.map((p) => [`${p.bulan}|${p.tahun}`, p])).values()];
  if (unik.length === 0) return new Set();
  const baris = await db.pengirimanUnit.findMany({
    where: {
      status: "TERKIRIM",
      ...(komponen === "APA_PUN" ? {} : { komponen }),
      OR: unik.map((p) => ({ periodeBulan: p.bulan, periodeTahun: p.tahun })),
    },
    select: { satuanKerja: true, periodeBulan: true, periodeTahun: true },
  });
  return new Set(baris.map((b) => kunciSatkerPeriode(b.satuanKerja, b.periodeBulan, b.periodeTahun)));
}

/**
 * KOMPONEN yang masih terkirim per (satker, periode) - untuk menerangkan
 * KENAPA presensi terkunci. Pengembalian oleh PPABP berlaku per komponen,
 * sementara presensi terkunci selama komponen APA PUN masih terkirim; tanpa
 * nama komponennya, unit mengira satu pengembalian sudah cukup.
 */
export async function komponenTerkirimPerSatker(
  db: Pick<PrismaClient, "pengirimanUnit">,
  periode: readonly { bulan: number; tahun: number }[]
): Promise<Map<string, KomponenKirim[]>> {
  const unik = [...new Map(periode.map((p) => [`${p.bulan}|${p.tahun}`, p])).values()];
  const hasil = new Map<string, KomponenKirim[]>();
  if (unik.length === 0) return hasil;
  const baris = await db.pengirimanUnit.findMany({
    where: {
      status: "TERKIRIM",
      OR: unik.map((p) => ({ periodeBulan: p.bulan, periodeTahun: p.tahun })),
    },
    select: { satuanKerja: true, periodeBulan: true, periodeTahun: true, komponen: true },
  });
  for (const b of baris) {
    const k = kunciSatkerPeriode(b.satuanKerja, b.periodeBulan, b.periodeTahun);
    hasil.set(k, [...(hasil.get(k) ?? []), b.komponen as KomponenKirim]);
  }
  // Urutan tetap (sama dengan KOMPONEN_KIRIM) supaya alasan yang sama
  // terkelompok jadi satu baris di laporan.
  // Komponen yang tidak dikenali TETAP dihitung terkunci (ditaruh di belakang):
  // salah membaca nama komponen tidak boleh membuka kunci.
  for (const [k, daftar] of hasil) {
    const dikenal = KOMPONEN_KIRIM.filter((x) => daftar.includes(x));
    const lain = daftar.filter((x) => !KOMPONEN_KIRIM.includes(x));
    hasil.set(k, [...dikenal, ...lain]);
  }
  return hasil;
}

/** Alasan tolak presensi yang menyebut komponen mana yang masih terkirim. */
export function alasanPresensiTerkunci(komponen: readonly KomponenKirim[]): string {
  const label = komponen.map((k) => LABEL_KOMPONEN_KIRIM[k] ?? "unit").join(" dan ");
  return (
    `rekap ${label} unit periode ini masih terkirim ke PPABP (terkunci) - ` +
    `minta PPABP mengembalikan ${komponen.length > 1 ? "keduanya" : "rekap " + label} dulu, ` +
    `karena presensi membentuk Tukin dan Uang Makan sekaligus`
  );
}
