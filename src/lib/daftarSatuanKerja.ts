import { cache } from "react";
import { prisma } from "./prisma";

/**
 * Daftar satuan kerja untuk dropdown/filter - SATU baris per unit.
 *
 * Memakai GROUP BY di database, BUKAN `findMany({ distinct })`: di Prisma 5
 * (tanpa preview `nativeDistinct`) `distinct` menarik SEMUA baris pegawai
 * (~5.000) lalu membuang duplikatnya di Node, hanya untuk ~100 nama unit.
 *
 * Bentuk hasil sengaja `{ satuanKerja }[]` - sama dengan bentuk lama, jadi
 * pemanggil tidak berubah. `cache()` menyatukan panggilan ganda dalam SATU
 * render (layout + halaman); tidak ada cache lintas request, jadi unit baru
 * dari sinkron SIAP langsung terlihat.
 */
export const daftarSatuanKerja = cache(
  // Parameter PRIMITIF (bukan objek opsi): cache() mencocokkan argumen menurut
  // identitas, jadi objek literal baru di tiap panggilan tidak akan ter-dedup.
  async (hanyaAktif: boolean = false): Promise<{ satuanKerja: string }[]> => {
    const baris = await prisma.pegawai.groupBy({
      by: ["satuanKerja"],
      where: hanyaAktif ? { statusPegawai: "AKTIF" } : undefined,
      orderBy: { satuanKerja: "asc" },
    });
    return baris.map((b) => ({ satuanKerja: b.satuanKerja }));
  }
);
