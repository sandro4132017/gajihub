"use server";

// ============================================================================
// Server Action tombol "Tarik data presensi" di /tukin/presensi.
//
// Memakai modul yang SAMA dengan jalur CLI (src/jobs/importPresensiEpresensi.ts):
//   - src/adapters/EpresensiAdapter.ts  (menarik & menganalisis)
//   - src/jobs/simpanRekapPresensi.ts   (menulis)
// Jadi angka yang dihasilkan tombol ini dan skrip CLI tidak bisa berbeda.
//
// BEDA PENTING dari jalur CLI: di sini kewenangan dicek PER PEGAWAI
// (canUploadRekapPresensi terhadap satuan kerja pegawainya), persis seperti
// jalur upload PDF - satu tarikan berisi pegawai lintas unit, dan Kasubag TU
// hanya boleh menyimpan pegawai unitnya sendiri. Yang di luar kewenangan
// DILEWATI dengan alasan eksplisit, bukan gagal diam-diam.
// ============================================================================

import { revalidatePath } from "next/cache";
import { prisma } from "../../../lib/prisma";
import { getSessionAccount } from "../../../auth/getSessionAccount";
import { ambilUserSesi } from "../../../auth/getSessionAccount";
import { canUploadRekapPresensi, type AuthUser } from "../../../auth/permissions";
import { satkerTerkunciUntukAkun } from "../../dashboardScope";
import { tarikPresensiPeriode } from "../../../adapters/EpresensiAdapter";
import { simpanHasilPresensiMassal } from "../../../jobs/simpanRekapPresensi";
import { alasanPresensiTerkunci, komponenTerkirimPerSatker, kunciSatkerPeriode } from "../../../lib/kunciKirimDb";
import { muatKendalaPeriode, muatKoreksiPeriode } from "../../../lib/kendalaPresensi";
import { muatPerintahLemburPeriode } from "../../../lib/lembur/muatPerintahLembur";
import { muatHariLiburPeriode } from "../../../lib/hariLibur";
import {
  GalatPengguna,
  catatGalat,
  jenisGalat,
  namaSumber,
  pesanGalatAwam,
  type SumberGalat,
} from "../../../lib/koneksi/galatSumber";

export interface SinkronPresensiFormState {
  error?: string;
  ringkasan?: {
    periodeBulan: number;
    periodeTahun: number;
    totalPegawaiSumber: number;
    tersimpan: number;
    dilewati: { alasan: string; jumlah: number }[];
    /** Tanggal kendala e-Presensi yang berlaku di periode ini (Pasal 10 ayat (2)). */
    tanggalKendala: string[];
    /** Total kejadian Pasal 13 ayat (2) yang dibatalkan karenanya. */
    kejadianDikecualikan: number;
    /** Baris koreksi jam manual yang ikut diterapkan di periode ini. */
    koreksiJamDipakai: number;
  };
}

export async function tarikPresensiEpresensiAction(
  _state: SinkronPresensiFormState,
  formData: FormData
): Promise<SinkronPresensiFormState> {
  try {
    const akun = await getSessionAccount();
    if (!akun) return { error: "Sesi login sudah habis - silakan login ulang." };

    const user = await ambilUserSesi();
    if (!user) return { error: "Akun tidak terdaftar sebagai User." };
    const authUser: AuthUser = { nip: user.nip, role: user.role, satuanKerja: user.satuanKerja, aktif: user.aktif };

    const bulan = Number(formData.get("bulan"));
    const tahun = Number(formData.get("tahun"));
    if (!Number.isInteger(bulan) || bulan < 1 || bulan > 12 || !Number.isInteger(tahun) || tahun < 2000) {
      return { error: "Periode tidak valid - pilih bulan 1-12 dan tahun yang benar." };
    }

    // Jika role pengguna terkunci pada satu satuan kerja (mis. Kasubag TU),
    // ambil daftar NIP unit tersebut lebih dulu agar query ke SIAP & e-Presensi
    // hanya menarik pegawai unit itu saja (< 1 detik), bukan seluruh kementerian.
    // Sedangkan untuk PPABP / Admin, tarik seluruh satker sekaligus.
    const terkunciSatuUnit = satkerTerkunciUntukAkun(authUser);
    let filterNipUnit: Set<string> | undefined;
    if (terkunciSatuUnit && authUser.satuanKerja) {
      const pegawaiUnit = await prisma.pegawai.findMany({
        where: { satuanKerja: authUser.satuanKerja },
        select: { nip: true },
      });
      filterNipUnit = new Set(pegawaiUnit.map((p) => p.nip));
    }

    // Penanda kendala e-Presensi (Pasal 10 ayat (2)) dimuat SEBELUM tarikan,
    // lalu dioper ke dalamnya - pengecualiannya terjadi di fungsi yang sama
    // yang menghitung kejadiannya, bukan dikurangkan belakangan.
    const kendala = await muatKendalaPeriode(prisma, bulan, tahun);
    const koreksi = await muatKoreksiPeriode(prisma, bulan, tahun);
    const hariLibur = await muatHariLiburPeriode(bulan, tahun);
    // Perintah lembur (SPKL) dimuat SEBELUM tarikan, sama seperti koreksi jam.
    // Perintah yang terkirim SESUDAH tarikan ini baru berlaku setelah presensi
    // ditarik ulang.
    const perintahLembur = await muatPerintahLemburPeriode(prisma, bulan, tahun);
    const tarikan = await tarikPresensiPeriode(
      bulan,
      tahun,
      kendala.untukNip,
      koreksi.untukNip,
      hariLibur,
      filterNipUnit,
      perintahLembur.untukNip
    );

    const pegawaiDb = await prisma.pegawai.findMany({
      where: { nip: { in: tarikan.pegawai.map((p) => p.nip) } },
      select: { id: true, nip: true, satuanKerja: true },
    });
    const peta = new Map(pegawaiDb.map((p) => [p.nip, p]));

    const alasanDilewati = new Map<string, number>();
    const catat = (alasan: string) => alasanDilewati.set(alasan, (alasanDilewati.get(alasan) ?? 0) + 1);
    for (const d of tarikan.dilewati) catat(d.alasan);

    const siapSimpan: {
      pegawaiId: string;
      nip: string;
      hasil: (typeof tarikan.pegawai)[number]["hasil"];
    }[] = [];

    // Unit yang rekapnya (komponen mana pun) sudah dikirim ke PPABP TIDAK
    // ditimpa presensinya - presensi membentuk Tukin dan uang makan, dan
    // menimpanya membuat angka terkirim basi tanpa jalan perbaikan.
    // Komponennya ikut diambil supaya alasan tolaknya menyebut komponen mana
    // yang masih menahan (pengembalian PPABP berlaku per komponen).
    const terkunci = await komponenTerkirimPerSatker(prisma, [{ bulan, tahun }]);

    let kejadianDikecualikan = 0;
    for (const p of tarikan.pegawai) {
      const pegawai = peta.get(p.nip);
      if (!pegawai) {
        catat("NIP belum ada di data Pegawai Gajihub");
        continue;
      }
      const komponenTertahan = terkunci.get(kunciSatkerPeriode(pegawai.satuanKerja, bulan, tahun));
      if (komponenTertahan?.length) {
        catat(alasanPresensiTerkunci(komponenTertahan));
        continue;
      }
      if (!canUploadRekapPresensi(authUser, pegawai.satuanKerja)) {
        catat(
          terkunciSatuUnit
            ? "di luar unit kamu"
            : `di luar kewenangan kamu (pegawai ${pegawai.satuanKerja})`
        );
        continue;
      }
      // Dihitung dari yang BENAR-BENAR tersimpan, bukan dari seluruh tarikan -
      // pegawai di luar kewenangan tidak ikut ditulis, jadi tidak boleh ikut
      // dilaporkan sebagai "sudah dikecualikan".
      kejadianDikecualikan += p.hasil.kejadianDikecualikanKendala;
      siapSimpan.push({
        pegawaiId: pegawai.id,
        nip: p.nip,
        hasil: p.hasil,
      });
    }

    const hasilSimpan = await simpanHasilPresensiMassal(
      prisma,
      siapSimpan,
      bulan,
      tahun,
      user.id,
      "e-Presensi (sinkronisasi)"
    );
    const tersimpan = hasilSimpan.tersimpan;
    // Satu baris log per KELOMPOK galat (bukan per pegawai) - ribuan pegawai
    // yang gagal karena sebab sama tidak boleh membanjiri log. Layar hanya
    // menerima sebab awam + kode rujukan, tidak pernah pesan mentah.
    const kelompokGagal = new Map<string, { galat: unknown; sumber: SumberGalat; jumlah: number }>();
    for (const galat of hasilSimpan.gagal) {
      const info = jenisGalat(galat);
      const kunci = `${info.sumber}|${info.jenis}|${info.kode ?? "-"}`;
      const ada = kelompokGagal.get(kunci);
      if (ada) ada.jumlah++;
      else kelompokGagal.set(kunci, { galat, sumber: info.sumber, jumlah: 1 });
    }
    for (const { galat, sumber, jumlah } of kelompokGagal.values()) {
      const { ref } = catatGalat("presensi-sync", galat, { jumlah });
      const alasan = `Gagal disimpan di ${namaSumber(sumber === "LAINNYA" ? "GAJIHUB_DB" : sumber)} (kode rujukan ${ref})`;
      alasanDilewati.set(alasan, (alasanDilewati.get(alasan) ?? 0) + jumlah);
    }

    try {
      revalidatePath("/tukin/presensi");
      revalidatePath("/tukin");
    } catch {
      // Revalidasi tidak boleh menggagalkan hasil aksi
    }

    return {
      ringkasan: {
        periodeBulan: bulan,
        periodeTahun: tahun,
        totalPegawaiSumber: tarikan.totalPegawaiSumber,
        tersimpan,
        dilewati: [...alasanDilewati]
          .map(([alasan, jumlah]) => ({ alasan, jumlah }))
          .sort((a, b) => b.jumlah - a.jumlah),
        tanggalKendala: [...new Set(kendala.penanda.map((k) => k.tanggalIso))].sort(),
        kejadianDikecualikan,
        koreksiJamDipakai: koreksi.jumlah,
      },
    };
  } catch (err) {
    // Pesan buatan aplikasi tampil apa adanya. Selebihnya (kegagalan koneksi ke
    // e-Presensi/SIAP/database Gajihub) hanya disebut sumber & sebab awamnya;
    // detail tersamar ada di log server dengan kode rujukan yang sama.
    if (err instanceof GalatPengguna) return { error: err.message };
    const { ref, info } = catatGalat("presensi-sync", err);
    return { error: pesanGalatAwam(info, ref, "Gagal menarik data presensi") };
  }
}
