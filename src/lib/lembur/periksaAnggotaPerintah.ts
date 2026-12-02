// Pemeriksaan anggota perintah lembur PER BARIS - dipakai jalur buat
// (api/lembur/perintah) dan ubah (api/lembur/perintah/ubah) supaya aturannya
// SAMA: diambil ulang dari database, aktif, bukan diri sendiri, data uji hanya
// untuk satker uji, dan dalam kewenangan pembuat (canBuatPerintahLembur).

import type { PrismaClient } from "@prisma/client";
import { canBuatPerintahLembur, type AuthUser } from "../../auth/permissions";
import { SATKER_DUMMY, SUMBER_DUMMY } from "../dataUji";

export interface PegawaiAnggota {
  id: string;
  nip: string;
  nama: string;
  jabatan: string | null;
  satuanKerja: string;
  statusPegawai: string;
  sourceSystem: string | null;
}

/**
 * Mengembalikan peta id -> pegawai bila SEMUA id sah, atau `null` bila ada satu
 * saja yang tidak (tanpa menyebut yang mana: id asing tidak boleh dipakai untuk
 * menebak data pegawai lain).
 */
export async function periksaAnggotaPerintah(
  db: Pick<PrismaClient, "pegawai">,
  ids: readonly string[],
  pembuat: { authUser: AuthUser; pegawaiId: string; satuanKerja: string },
  tanggalIso: string
): Promise<Map<string, PegawaiAnggota> | null> {
  const baris = await db.pegawai.findMany({
    where: { id: { in: [...ids] } },
    select: {
      id: true,
      nip: true,
      nama: true,
      jabatan: true,
      satuanKerja: true,
      statusPegawai: true,
      sourceSystem: true,
    },
  });
  const peta = new Map(baris.map((p) => [p.id, p as PegawaiAnggota]));
  const ditolak = ids.some((id) => {
    const p = peta.get(id);
    if (!p) return true;
    if (p.id === pembuat.pegawaiId) return true; // tanpa diri sendiri
    if (p.statusPegawai !== "AKTIF") return true;
    if (p.sourceSystem === SUMBER_DUMMY && pembuat.satuanKerja !== SATKER_DUMMY) return true;
    return !canBuatPerintahLembur(pembuat.authUser, pembuat.satuanKerja, p.satuanKerja, tanggalIso);
  });
  return ditolak ? null : peta;
}
