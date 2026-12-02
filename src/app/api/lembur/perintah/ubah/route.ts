import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ambilUserSesi } from "@/auth/getSessionAccount";
import { canBuatPerintahLembur, type AuthUser } from "@/auth/permissions";
import {
  bolehUbahPerintah,
  cariBentrok,
  rencanaUbahAnggota,
  validasiAlasan,
  validasiPerintah,
  type AnggotaPerintahInput,
} from "@/business-logic/perintahLembur";
import { namaCetakPegawai } from "@/business-logic/namaPegawai";
import { pesanGalatUntukLayar } from "@/lib/koneksi/galatSumber";
import { periksaAnggotaPerintah } from "@/lib/lembur/periksaAnggotaPerintah";
import { kunciSatkerPeriode, satkerPeriodeTerkunci } from "@/lib/kunciKirimDb";
import { TTE_LEMBUR_AKTIF } from "@/lib/lembur/sakelarTteLembur";

export const dynamic = "force-dynamic";

/**
 * POST /api/lembur/perintah/ubah - UBAH atau BATALKAN perintah lembur yang
 * sudah terkirim (keputusan user 2026-12-01).
 *
 *   { action: "ubah",  perintahId, versi, uraianTugas, anggota[{pegawaiId,jam}], alasan? }
 *   { action: "batal", perintahId, versi, alasan }
 *
 * ATURAN (semua diperiksa di SERVER):
 *  - Hanya PEMBUAT perintah (kepalaTimId), dengan role aktif yang masih boleh
 *    membuat perintah (canBuatPerintahLembur). Perintah orang lain = 404,
 *    supaya keberadaannya tidak bisa ditebak.
 *  - Hanya perintah HARI INI (WIB) dan sampai 15:00:00.000 WIB - tanggalnya
 *    dari DATABASE, waktu dari jam server. Diperiksa ulang di dalam transaksi.
 *  - Ditolak bila rekap unit periode itu sudah dikirim ke PPABP (komponen mana
 *    pun) - sama dengan gerbang buat perintah & tarik presensi.
 *  - Alasan wajib untuk BATAL, opsional untuk UBAH.
 *  - Ubah: keadaan AKHIR anggota dikirim lengkap; minimal satu anggota (untuk
 *    nol anggota pakai Batalkan). Anggota baru diperiksa dengan aturan yang sama
 *    dengan buat (periksaAnggotaPerintah) dan cek bentrok.
 *  - Kunci optimistis `versi` (updatedAt): dua tab yang mengubah bersamaan,
 *    yang kedua mendapat 409.
 *  - Baris TIDAK dihapus: perintah -> DIBATALKAN, anggota yang keluar ->
 *    terkirim=null + dibatalkanPada. Jejaknya bukti untuk audit; AuditTrail
 *    menyimpan sebelum/sesudah dengan pegawaiId (bukan NIP/nama).
 *  - Selama TTE lembur menyala: 404 - perintah bertanda tangan tidak boleh
 *    berubah diam-diam.
 *
 * JSON POST (bukan Server Action / PATCH) karena FortiWeb - lihat
 * api/lembur/perintah/route.ts. Tanpa revalidatePath; klien router.refresh().
 */

const MAKS_ANGGOTA = 200;
const MAKS_URAIAN = 1000;

interface Masukan {
  action: string;
  perintahId: string;
  versi: string;
  uraianTugas: string;
  anggota: AnggotaPerintahInput[];
  alasan: string;
}

/** DAFTAR PUTIH: hanya field ini yang dibaca dari badan permintaan. */
function bacaMasukan(body: unknown): Masukan {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const anggotaMentah = Array.isArray(b.anggota) ? b.anggota.slice(0, MAKS_ANGGOTA + 1) : [];
  const anggota: AnggotaPerintahInput[] = anggotaMentah.map((a) => {
    const r = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
    const jam =
      typeof r.jam === "number" ? r.jam : typeof r.jam === "string" && r.jam.trim() !== "" ? Number(r.jam) : NaN;
    return { pegawaiId: typeof r.pegawaiId === "string" ? r.pegawaiId : "", jam };
  });
  const teks = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    action: teks(b.action),
    perintahId: teks(b.perintahId).trim(),
    versi: teks(b.versi).trim(),
    uraianTugas: teks(b.uraianTugas),
    anggota,
    alasan: teks(b.alasan),
  };
}

function galat(pesan: string, status: number) {
  return NextResponse.json({ error: pesan }, { status });
}

class GalatAturan extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

function kodePrisma(err: unknown): string | undefined {
  return typeof err === "object" && err !== null && "code" in err
    ? String((err as { code: unknown }).code)
    : undefined;
}

const PESAN_TIDAK_ADA = "Perintah lembur tidak ditemukan atau sudah tidak bisa diubah.";
const PESAN_VERSI = "Perintah ini baru saja berubah. Muat ulang halaman lalu ulangi.";

export async function POST(req: NextRequest) {
  try {
    if (TTE_LEMBUR_AKTIF) return galat("Fitur ubah perintah tidak tersedia.", 404);

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return galat("Format permintaan tidak valid.", 400);
    }
    const m = bacaMasukan(body);
    if (m.action !== "ubah" && m.action !== "batal") return galat("Aksi tidak dikenali.", 400);

    const user = await ambilUserSesi();
    if (!user) return galat("Sesi tidak ditemukan. Silakan login kembali.", 401);

    // ---- Bentuk isian ----
    if (!m.perintahId || Number.isNaN(Date.parse(m.versi))) return galat("Perintah tidak dikenali.", 400);
    const galatAlasan = validasiAlasan(m.alasan, m.action === "batal");
    if (galatAlasan) return galat(galatAlasan, 400);
    if (m.action === "ubah") {
      if (m.anggota.length > MAKS_ANGGOTA) return galat(`Maksimal ${MAKS_ANGGOTA} anggota dalam satu perintah.`, 400);
      if (m.uraianTugas.trim().length > MAKS_URAIAN) return galat(`Uraian tugas maksimal ${MAKS_URAIAN} karakter.`, 400);
      if (m.anggota.length === 0) {
        return galat("Perintah harus punya minimal satu anggota. Untuk membatalkan semuanya, pakai Batalkan perintah.", 400);
      }
      const galatIsian = validasiPerintah({ anggota: m.anggota, uraianTugas: m.uraianTugas });
      if (galatIsian.length > 0) return galat(galatIsian.join(" "), 400);
    }

    // ---- Perintah: milik pembuatnya, masih TERKIRIM ----
    const perintah = await prisma.perintahLembur.findFirst({
      where: { id: m.perintahId, kepalaTimId: user.id, status: "TERKIRIM" },
      select: {
        id: true,
        tanggal: true,
        satuanKerja: true,
        uraianTugas: true,
        updatedAt: true,
        anggota: { select: { id: true, pegawaiId: true, jamDiperintahkan: true, terkirim: true } },
      },
    });
    if (!perintah) return galat(PESAN_TIDAK_ADA, 404);

    const tanggalIso = perintah.tanggal.toISOString().slice(0, 10);
    const kepala = await prisma.pegawai.findUnique({
      where: { nip: user.nip },
      select: { id: true, satuanKerja: true },
    });
    const authUser: AuthUser = { nip: user.nip, role: user.role, satuanKerja: user.satuanKerja, aktif: user.aktif };
    const satkerKepala = kepala?.satuanKerja?.trim() ?? "";
    if (!kepala || !canBuatPerintahLembur(authUser, satkerKepala, perintah.satuanKerja, tanggalIso)) {
      return galat("Anda tidak berwenang mengubah perintah lembur ini.", 403);
    }

    // ---- Waktu: hanya hari ini, sampai 15.00 WIB ----
    const boleh = bolehUbahPerintah(tanggalIso, new Date());
    if (!boleh.boleh) return galat(boleh.alasan ?? "Perintah ini sudah tidak bisa diubah.", 422);

    // ---- Kunci rekap ----
    const [tahun, bulan] = tanggalIso.split("-").map(Number);
    const terkunci = await satkerPeriodeTerkunci(prisma, [{ bulan, tahun }], "APA_PUN");
    if (terkunci.has(kunciSatkerPeriode(perintah.satuanKerja, bulan, tahun))) {
      return galat(
        "Rekap unit periode ini sudah dikirim ke PPABP dan terkunci, jadi perintah lembur tidak bisa diubah. Minta PPABP mengembalikan rekapnya dulu.",
        409,
      );
    }

    const versi = new Date(m.versi);
    if (versi.getTime() !== perintah.updatedAt.getTime()) return galat(PESAN_VERSI, 409);

    const anggotaAktifLama = perintah.anggota.filter((a) => a.terkirim === true);
    const sebelum = {
      tanggal: tanggalIso,
      uraianTugas: perintah.uraianTugas,
      anggota: anggotaAktifLama.map((a) => ({ pegawaiId: a.pegawaiId, jam: a.jamDiperintahkan })),
    };
    const alasan = m.alasan.trim() || null;
    const sekarang = new Date();

    // ================= BATAL =================
    if (m.action === "batal") {
      try {
        await prisma.$transaction(async (tx) => {
          const ulang = bolehUbahPerintah(tanggalIso, new Date());
          if (!ulang.boleh) throw new GalatAturan(ulang.alasan ?? "Batas waktu sudah lewat.", 422);
          const diubah = await tx.perintahLembur.updateMany({
            where: { id: perintah.id, kepalaTimId: user.id, status: "TERKIRIM", updatedAt: perintah.updatedAt },
            data: { status: "DIBATALKAN", dibatalkanPada: sekarang, alasanBatal: alasan },
          });
          if (diubah.count === 0) throw new GalatAturan(PESAN_VERSI, 409);
          await tx.perintahLemburAnggota.updateMany({
            where: { perintahLemburId: perintah.id, terkirim: true },
            data: { terkirim: null, dibatalkanPada: sekarang, alasanBatal: alasan },
          });
          await tx.auditTrail.create({
            data: {
              entitas: "perintah_lembur",
              entitasId: perintah.id,
              aksi: "DELETE",
              aktor: user.nip,
              satuanKerja: perintah.satuanKerja,
              dataSebelum: sebelum,
              dataSesudah: { jenis: "BATAL", tanggal: tanggalIso, alasan },
            },
          });
        });
      } catch (err) {
        if (err instanceof GalatAturan) return galat(err.message, err.status);
        throw err;
      }
      return NextResponse.json({ success: true, dibatalkan: true });
    }

    // ================= UBAH =================
    const rencana = rencanaUbahAnggota(
      perintah.anggota.map((a) => ({
        id: a.id,
        pegawaiId: a.pegawaiId,
        jam: a.jamDiperintahkan,
        aktif: a.terkirim === true,
      })),
      m.anggota
    );
    const uraianBaru = m.uraianTugas.trim();
    const uraianBerubah = uraianBaru !== perintah.uraianTugas;
    if (!rencana.adaPerubahan && !uraianBerubah) return galat("Tidak ada yang diubah.", 400);

    // Semua anggota keadaan akhir diperiksa ulang (aktif, satker, bukan diri sendiri).
    const peta = await periksaAnggotaPerintah(
      prisma,
      m.anggota.map((a) => a.pegawaiId),
      { authUser, pegawaiId: kepala.id, satuanKerja: satkerKepala },
      tanggalIso
    );
    if (!peta) {
      return galat("Ada anggota yang bukan anggota tim Anda atau sudah tidak aktif. Muat ulang halaman lalu pilih ulang.", 403);
    }

    // Anggota yang MASUK tidak boleh sudah punya perintah lain tanggal itu.
    const namaBentrok = async (): Promise<string[]> => {
      if (rencana.pegawaiMasuk.length === 0) return [];
      const ada = await prisma.perintahLemburAnggota.findMany({
        where: {
          pegawaiId: { in: rencana.pegawaiMasuk },
          tanggal: perintah.tanggal,
          terkirim: true,
          perintahLemburId: { not: perintah.id },
        },
        select: { pegawaiId: true },
      });
      return cariBentrok(rencana.pegawaiMasuk, ada).map((id) => namaCetakPegawai(peta.get(id)!));
    };
    const pesanBentrok = (nama: string[]) =>
      `Sudah ada perintah lembur lain untuk ${nama.join(", ")} hari ini. Satu pegawai hanya boleh punya satu perintah per tanggal.`;
    const bentrok = await namaBentrok();
    if (bentrok.length > 0) return galat(pesanBentrok(bentrok), 409);

    try {
      await prisma.$transaction(async (tx) => {
        const ulang = bolehUbahPerintah(tanggalIso, new Date());
        if (!ulang.boleh) throw new GalatAturan(ulang.alasan ?? "Batas waktu sudah lewat.", 422);
        // Kunci optimistis + mengunci baris perintah sampai transaksi selesai.
        const diubah = await tx.perintahLembur.updateMany({
          where: { id: perintah.id, kepalaTimId: user.id, status: "TERKIRIM", updatedAt: perintah.updatedAt },
          data: { uraianTugas: uraianBaru, diubahPada: sekarang },
        });
        if (diubah.count === 0) throw new GalatAturan(PESAN_VERSI, 409);
        // Keluarkan dulu, baru masukkan - supaya tidak bentrok dengan diri sendiri.
        if (rencana.nonaktifkan.length > 0) {
          await tx.perintahLemburAnggota.updateMany({
            where: { id: { in: rencana.nonaktifkan } },
            data: { terkirim: null, dibatalkanPada: sekarang, alasanBatal: alasan },
          });
        }
        for (const a of rencana.aktifkanUlang) {
          await tx.perintahLemburAnggota.update({
            where: { id: a.id },
            data: { terkirim: true, jamDiperintahkan: a.jam, dibatalkanPada: null, alasanBatal: null },
          });
        }
        if (rencana.buatBaru.length > 0) {
          await tx.perintahLemburAnggota.createMany({
            data: rencana.buatBaru.map((a) => ({
              perintahLemburId: perintah.id,
              pegawaiId: a.pegawaiId,
              tanggal: perintah.tanggal,
              jamDiperintahkan: a.jam,
              terkirim: true,
            })),
          });
        }
        for (const a of rencana.ubahJam) {
          await tx.perintahLemburAnggota.update({ where: { id: a.id }, data: { jamDiperintahkan: a.jam } });
        }
        await tx.auditTrail.create({
          data: {
            entitas: "perintah_lembur",
            entitasId: perintah.id,
            aksi: "UPDATE",
            aktor: user.nip,
            satuanKerja: perintah.satuanKerja,
            dataSebelum: sebelum,
            dataSesudah: {
              jenis: "UBAH",
              tanggal: tanggalIso,
              uraianTugas: uraianBaru,
              anggota: m.anggota.map((a) => ({ pegawaiId: a.pegawaiId, jam: a.jam })),
              alasan,
            },
          },
        });
      });
    } catch (err) {
      if (err instanceof GalatAturan) return galat(err.message, err.status);
      if (kodePrisma(err) === "P2002") {
        const nama = await namaBentrok().catch(() => [] as string[]);
        return galat(
          nama.length > 0
            ? pesanBentrok(nama)
            : "Perintah lain untuk salah satu anggota terkirim lebih dulu. Muat ulang halaman lalu periksa anggotanya.",
          409,
        );
      }
      throw err;
    }
    return NextResponse.json({ success: true, jumlahAnggota: m.anggota.length });
  } catch (err) {
    return NextResponse.json(
      { error: pesanGalatUntukLayar("api.lembur.perintah.ubah", err, "Terjadi kendala saat mengubah perintah lembur") },
      { status: 500 },
    );
  }
}
