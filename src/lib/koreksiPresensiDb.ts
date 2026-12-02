// Pemeriksaan basis data yang dipakai kedua jalur koreksi jam presensi.

import { prisma } from "./prisma";
import { barisKomponen, statusUnit, terkunciApaPun, type KomponenKirim } from "../business-logic/pengirimanUnit";
import { periodeDariTanggal } from "../business-logic/koreksiPresensi";

/**
 * Apakah rekap unit pada periode TANGGAL itu sudah terkirim (terkunci).
 * Periode diturunkan dari tanggal, bukan dari input form.
 *
 * `komponen`: "APA_PUN" (bawaan) = terkunci kalau komponen mana pun sudah
 * terkirim - dipakai untuk koreksi presensi, karena presensi membentuk Tukin
 * DAN uang makan (keputusan user 2026-12-01). Komponen tertentu = hanya
 * kiriman komponen itu yang dihitung (mis. koreksi total uang lembur ->
 * UANG_MAKAN).
 */
export async function rekapUnitTerkunciUntukTanggal(
  satuanKerja: string,
  tanggal: Date,
  komponen: KomponenKirim | "APA_PUN" = "APA_PUN"
): Promise<boolean> {
  const { bulan, tahun } = periodeDariTanggal(tanggal);
  const baris = await prisma.pengirimanUnit.findMany({
    where: { satuanKerja, periodeBulan: bulan, periodeTahun: tahun },
  });
  return komponen === "APA_PUN" ? terkunciApaPun(baris) : statusUnit(barisKomponen(baris, komponen)).terkunci;
}
