// Pemeriksaan kunci kiriman rekap unit untuk jalur TULIS massal (sinkron
// presensi, upload/hapus predikat). Satu query untuk banyak unit & periode.

import type { PrismaClient } from "@prisma/client";
import type { KomponenKirim } from "../business-logic/pengirimanUnit";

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
