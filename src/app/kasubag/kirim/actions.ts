"use server";

// ============================================================================
// KIRIM REKAP UNIT KE PPABP - dan satu-satunya jalan membukanya lagi.
//
// MENGGANTIKAN approval berjenjang per kalkulasi (keputusan user 2026-09-02).
// Lihat src/business-logic/pengirimanUnit.ts untuk alasan lengkapnya.
//
// Dua aksi, dua role, dan sengaja TIDAK simetris:
//   - kirimRekapUnitAction       : Kasubag TU, unitnya sendiri.
//   - kembalikanRekapUnitAction  : PPABP, lintas unit, alasan WAJIB.
// ============================================================================

import { revalidatePath } from "next/cache";
import { prisma } from "../../../lib/prisma";
import { ambilUserSesi } from "../../../auth/getSessionAccount";
import { canKirimRekapUnit, canKembalikanRekapUnit } from "../../../auth/permissions";
import {
  cekBolehKirim,
  statusUnit,
  TABEL_KALKULASI,
  type JenisTabelKalkulasi,
  adalahKomponenKirim,
  barisKomponen,
  LABEL_KOMPONEN_KIRIM,
  TABEL_PER_KOMPONEN,
  KOMPONEN_TABEL,
} from "../../../business-logic/pengirimanUnit";
import { pilihDokumenTerbaru } from "../../../business-logic/sptjmUnit";
import { TAMPILKAN_NOMINAL_LEMBUR } from "../../../lib/format/tampilUangLembur";

export interface KirimFormState {
  error?: string;
  success?: string;
}

/** Panjang minimal alasan pengembalian - lihat catatan di aksi kembalikan. */
const MINIMAL_ALASAN = 10;

function bacaPeriode(formData: FormData): { bulan: number; tahun: number } | null {
  const bulan = Number(formData.get("bulan"));
  const tahun = Number(formData.get("tahun"));
  if (!Number.isInteger(bulan) || bulan < 1 || bulan > 12) return null;
  if (!Number.isInteger(tahun) || tahun < 2000 || tahun > 2100) return null;
  return { bulan, tahun };
}

export async function kirimRekapUnitAction(
  _prev: KirimFormState,
  formData: FormData
): Promise<KirimFormState> {
  const user = await ambilUserSesi();
  if (!user) return { error: "Sesi tidak ditemukan. Silakan login ulang." };

  const periode = bacaPeriode(formData);
  if (!periode) return { error: "Periode tidak sah." };

  // Satuan kerja diambil dari SESI, bukan dari form. Kalau dibaca dari
  // formData, siapa pun bisa mengirimkan rekap atas nama unit lain lewat
  // DevTools - dan kiriman itu langsung terkunci.
  const satuanKerja = user.satuanKerja;
  if (!satuanKerja) {
    return { error: "Akun ini tidak terikat ke satuan kerja mana pun, jadi tidak bisa mengirim rekap." };
  }
  if (!canKirimRekapUnit(user, satuanKerja)) {
    return { error: "Peran kamu tidak berwenang mengirim rekap unit." };
  }

  // KOMPONEN yang dikirim (keputusan user 2026-12-01): Tukin dan Uang Makan &
  // Lembur dikirim terpisah. Whitelist - nilai dari form tidak dipercaya.
  const komponen = String(formData.get("komponen") ?? "");
  if (!adalahKomponenKirim(komponen)) return { error: "Komponen rekap tidak dikenali." };
  const labelKomponen = LABEL_KOMPONEN_KIRIM[komponen];

  const kunciPeriode = {
    satuanKerja,
    periodeBulan: periode.bulan,
    periodeTahun: periode.tahun,
  };

  const periodeAktif = { periodeBulan: periode.bulan, periodeTahun: periode.tahun };

  // Pegawai yang dikecualikan periode ini dikeluarkan dari SEMUA hitungan di
  // bawah - pembagi, cacah kalkulasi, dan cacah yang basi. Kalau cuma
  // sebagiannya yang menghormati pengecualian, angkanya tidak akan pernah
  // bertemu dan tombol Kirim tertahan selamanya tanpa sebab yang terlihat.
  const pegawaiIkut = {
    satuanKerja,
    statusPegawai: "AKTIF",
    pengecualian: { none: periodeAktif },
  };
  const pegawaiUnit = { pegawai: pegawaiIkut };

  const [totalPegawai, jumlahTukin, jumlahTanpaPredikat, barisKirim, barisUangMakan] = await Promise.all([
    prisma.pegawai.count({ where: pegawaiIkut }),
    prisma.tukinCalculation.count({ where: { ...periodeAktif, ...pegawaiUnit } }),
    // Kalkulasi yang predikat kinerjanya sudah TIDAK ADA lagi.
    //
    // Dicek di server, bukan cuma mengandalkan hitungan di halaman: halaman
    // menghitungnya dari data yang sudah dimuat, dan antara halaman dirender
    // dan tombol ditekan, orang lain bisa menghapus predikat. Yang paling
    // sering: satu petugas menghapus entri manual sementara Kasubag TU sudah
    // membuka halamannya.
    prisma.tukinCalculation.count({
      where: {
        ...periodeAktif,
        ...pegawaiUnit,
        pegawai: {
          ...pegawaiIkut,
          predikatKinerja: { none: periodeAktif },
        },
      },
    }),
    prisma.pengirimanUnit.findMany({ where: kunciPeriode }),
    // Uang makan beserta waktu rekap presensinya - untuk cacah & deteksi
    // basi komponen UANG_MAKAN (lihat jumlahBasi di bawah).
    komponen === "UANG_MAKAN"
      ? prisma.uangMakan.findMany({
          where: { ...periodeAktif, ...pegawaiUnit },
          select: {
            calculatedAt: true,
            pegawai: {
              select: { rekapPresensi: { where: periodeAktif, select: { diunggahPada: true } } },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  const barisLama = barisKomponen(barisKirim, komponen);
  const status = statusUnit(barisLama);
  // Cacah & basi PER KOMPONEN. Tukin: basi = predikat kinerjanya hilang.
  // Uang Makan: basi = presensi ditarik/diunggah ulang SESUDAH dihitung -
  // dulu terlindung tidak langsung lewat Tukin (semua dihitung ulang
  // bersama), sekarang dikirim sendiri jadi perlu pengecekannya sendiri.
  const jumlahKalkulasi = komponen === "TUKIN" ? jumlahTukin : barisUangMakan.length;
  const jumlahBasi =
    komponen === "TUKIN"
      ? jumlahTanpaPredikat
      : barisUangMakan.filter((u) =>
          u.pegawai.rekapPresensi.some((rk) => rk.diunggahPada > u.calculatedAt)
        ).length;
  // Centang "sudah saya periksa" per TABEL, dibaca dari database - bukan dari
  // form. Yang dikirim browser bisa dikarang; yang menahan pengiriman harus
  // keadaan yang benar-benar tersimpan.
  const verifikasi = await prisma.verifikasiTabelUnit.findMany({
    where: kunciPeriode,
    select: { jenisTabel: true },
  });
  // TTE SPTJM juga dibaca dari database, bukan dari form. Sengaja TANPA
  // `.catch`: kalau pembacaannya gagal, kirim ikut gagal (gerbang tertutup) -
  // bukan dianggap "tidak ada dokumen" lalu lolos diam-diam.
  const dokumenTte = await prisma.dokumenTte.findMany({
    where: { ...kunciPeriode, jenisDokumen: { in: ["SPTJM_TUKIN", "SPTJM_UANG_MAKAN", "SPTJM_LEMBUR"] } },
    orderBy: { createdAt: "desc" },
    select: { jenisDokumen: true, status: true, signedAt: true, createdAt: true },
  });

  // Hitungan terakhir tiap komponen - SPTJM yang ditandatangani sebelum
  // hitung ulang sudah basi. Juga tanpa `.catch` (gagal baca = gagal kirim).
  const unitPeriode = { ...periodeAktif, pegawai: { satuanKerja } };
  const [maxTukin, maxMakan, maxLembur] = await Promise.all([
    prisma.tukinCalculation.aggregate({ where: unitPeriode, _max: { calculatedAt: true } }),
    prisma.uangMakan.aggregate({ where: unitPeriode, _max: { calculatedAt: true } }),
    prisma.uangLembur.aggregate({ where: unitPeriode, _max: { calculatedAt: true } }),
  ]);

  const cek = cekBolehKirim(
    {
      totalPegawai,
      jumlahKalkulasi,
      jumlahBasi,
      komponen,
      tabelDiverifikasi: verifikasi.map((v) => v.jenisTabel as JenisTabelKalkulasi),
      // Sumber yang SAMA dengan halaman Kalkulasi Unit (sptjmUnit.ts).
      // SPTJM Lembur hanya wajib bila nominal lembur sudah berlaku.
      sptjm: {
        dokumen: pilihDokumenTerbaru(dokumenTte),
        // Hanya SPTJM milik komponen ini yang ditagih, dan hanya pengembalian
        // komponen ini yang membuatnya basi.
        dikembalikanPada: barisLama?.dikembalikanPada ?? null,
        komponen,
        lemburWajib: TAMPILKAN_NOMINAL_LEMBUR,
        dihitungTerakhir: {
          SPTJM_TUKIN: maxTukin?._max?.calculatedAt ?? null,
          SPTJM_UANG_MAKAN: maxMakan?._max?.calculatedAt ?? null,
          SPTJM_LEMBUR: maxLembur?._max?.calculatedAt ?? null,
        },
      },
    },
    status
  );
  if (!cek.boleh) return { error: cek.alasan ?? "Belum bisa dikirim." };

  // PERNYATAAN "sudah saya periksa" DICEK DI SERVER JUGA.
  //
  // Tombol yang dinonaktifkan di browser bukan penjagaan - permintaan yang
  // sama bisa dikirim ulang dari DevTools atau dari tab yang sudah lama
  // terbuka. Yang membuat pernyataan ini berarti bukan kotak centangnya,
  // melainkan kenyataan bahwa tanpa itu server menolak - dan bahwa siapa yang
  // menyatakan ikut tercatat di AuditTrail di bawah.
  if (String(formData.get("pernyataan") ?? "") !== "ya") {
    return { error: `Centang dulu pernyataan bahwa rekap ${labelKomponen} unit ini sudah diperiksa.` };
  }

  const catatan = String(formData.get("catatan") ?? "").trim();

  // upsert, bukan create: unit yang kirimannya pernah DIKEMBALIKAN sudah
  // punya baris, dan kiriman ulangnya harus menempati baris yang sama -
  // @@unique([satuanKerja, periodeBulan, periodeTahun, komponen]) menjamin itu.
  await prisma.pengirimanUnit.upsert({
    where: { kunciKomponen: { ...kunciPeriode, komponen } },
    create: {
      ...kunciPeriode,
      komponen,
      status: "TERKIRIM",
      jumlahPegawai: totalPegawai,
      jumlahKalkulasi,
      catatanPengirim: catatan === "" ? null : catatan,
      dikirimOlehId: user.id,
    },
    update: {
      status: "TERKIRIM",
      jumlahPegawai: totalPegawai,
      jumlahKalkulasi,
      catatanPengirim: catatan === "" ? null : catatan,
      dikirimOlehId: user.id,
      dikirimPada: new Date(),
      // Jejak pengembalian sebelumnya dibersihkan supaya tampilan tidak
      // menunjukkan "dikembalikan karena X" pada kiriman yang sudah
      // memperbaiki X. Riwayatnya tetap ada di AuditTrail.
      alasanKembali: null,
      dikembalikanOlehId: null,
      dikembalikanPada: null,
    },
  });

  await prisma.auditTrail.create({
    data: {
      entitas: "PengirimanUnit",
      entitasId: `${satuanKerja}|${periode.bulan}|${periode.tahun}`,
      aksi: "KIRIM",
      aktor: user.nip,
      satuanKerja,
      dataSesudah: {
        komponen,
        status: "TERKIRIM",
        jumlahPegawai: totalPegawai,
        jumlahKalkulasi,
        catatanPengirim: catatan === "" ? null : catatan,
        // Bunyi pernyataan yang disetujui ikut disimpan, bukan cuma "true".
        // Kalau redaksinya berubah suatu saat, baris audit lama tetap
        // menunjukkan apa yang SEBENARNYA disetujui waktu itu.
        pernyataan: `Menyatakan data ${labelKomponen} ${jumlahKalkulasi} pegawai telah diperiksa dengan benar dan memahami bahwa periode yang dikirim akan terkunci otomatis serta hanya dapat dibuka kembali melalui pengembalian oleh PPABP.`,
      },
    },
  });

  revalidatePath("/kasubag");
  revalidatePath("/kasubag/kalkulasi");
  revalidatePath("/ppabp/adk");
  return {
    success: `Rekap ${labelKomponen} ${periode.bulan}/${periode.tahun} terkirim ke PPABP dan sekarang terkunci. Kalau ada yang perlu diperbaiki, minta PPABP mengembalikannya.`,
  };
}

export async function kembalikanRekapUnitAction(
  _prev: KirimFormState,
  formData: FormData
): Promise<KirimFormState> {
  const user = await ambilUserSesi();
  if (!user) return { error: "Sesi tidak ditemukan. Silakan login ulang." };

  const periode = bacaPeriode(formData);
  if (!periode) return { error: "Periode tidak sah." };

  const satuanKerja = String(formData.get("satuanKerja") ?? "").trim();
  if (satuanKerja === "") return { error: "Satuan kerja tidak disebut." };

  if (!canKembalikanRekapUnit(user, satuanKerja)) {
    return { error: "Hanya PPABP yang bisa mengembalikan rekap ke unit." };
  }

  const komponen = String(formData.get("komponen") ?? "");
  if (!adalahKomponenKirim(komponen)) return { error: "Komponen rekap tidak dikenali." };
  const labelKomponen = LABEL_KOMPONEN_KIRIM[komponen];

  // ALASAN WAJIB, DAN TIDAK BOLEH SEKADAR "salah".
  //
  // Unit tidak punya cara lain mengetahui apa yang harus diperbaiki: mereka
  // melihat kiriman yang tadinya terkunci tiba-tiba terbuka lagi. Alasan
  // kosong mengubah pengembalian jadi teka-teki, dan teka-teki itu dijawab
  // dengan menelepon PPABP - persis pekerjaan yang sistem ini seharusnya
  // hilangkan.
  const alasan = String(formData.get("alasan") ?? "").trim();
  if (alasan.length < MINIMAL_ALASAN) {
    return {
      error: `Sebutkan apa yang harus diperbaiki (minimal ${MINIMAL_ALASAN} karakter). Unit tidak bisa menebaknya sendiri.`,
    };
  }

  const kunciPeriode = {
    satuanKerja,
    periodeBulan: periode.bulan,
    periodeTahun: periode.tahun,
  };

  const baris = await prisma.pengirimanUnit.findUnique({
    where: { kunciKomponen: { ...kunciPeriode, komponen } },
  });
  if (!baris) return { error: `Unit ini belum mengirim rekap ${labelKomponen} untuk periode tersebut.` };
  if (baris.status !== "TERKIRIM") {
    return { error: `Rekap ${labelKomponen} ini sudah dalam keadaan dikembalikan.` };
  }

  // CENTANG VERIFIKASI TABEL IKUT DIHAPUS, dan ini bukan kerapian - ini inti
  // dari apa yang dinyatakan centang itu.
  //
  // Centangnya berarti "saya sudah memeriksa tabel ini dan angkanya benar".
  // Begitu PPABP menemukan anomali dan mengembalikannya, pernyataan itu
  // TERBANTAH - angkanya akan berubah, dan tabel yang sama harus diperiksa
  // ulang. Membiarkan centangnya menempel membuat unit mengirim ulang tanpa
  // seorang pun benar-benar melihat lagi, lalu menandatangani SPTJM di atas
  // pemeriksaan yang sebenarnya sudah basi.
  //
  // Satu transaksi dengan perubahan statusnya: kalau salah satu gagal,
  // jangan sampai rekapnya terbuka sementara centangnya tetap penuh.
  const dikembalikanPada = new Date();
  await prisma.$transaction([
    prisma.pengirimanUnit.update({
      where: { kunciKomponen: { ...kunciPeriode, komponen } },
      data: {
        status: "DIKEMBALIKAN",
        alasanKembali: alasan,
        dikembalikanOlehId: user.id,
        dikembalikanPada,
      },
    }),
    // Hanya centang tabel milik komponen yang dikembalikan.
    prisma.verifikasiTabelUnit.deleteMany({
      where: {
        satuanKerja,
        periodeBulan: periode.bulan,
        periodeTahun: periode.tahun,
        jenisTabel: { in: [...TABEL_PER_KOMPONEN[komponen]] },
      },
    }),
    prisma.auditTrail.create({
      data: {
        entitas: "PengirimanUnit",
        entitasId: `${satuanKerja}|${periode.bulan}|${periode.tahun}`,
        aksi: "KEMBALIKAN",
        aktor: user.nip,
        satuanKerja,
        dataSebelum: { komponen, status: "TERKIRIM" },
        dataSesudah: {
          komponen,
          status: "DIKEMBALIKAN",
          alasanKembali: alasan,
          verifikasiTabelDireset: true,
        },
      },
    }),
  ]);

  revalidatePath("/kasubag");
  revalidatePath("/kasubag/kalkulasi");
  revalidatePath("/ppabp/adk");
  return {
    success: `Rekap ${labelKomponen} ${satuanKerja} periode ${periode.bulan}/${periode.tahun} dikembalikan ke unit.`,
  };
}

// ---------------------------------------------------------------------------
// VERIFIKASI TABEL - "tabel ini sudah saya periksa".
//
// Dipisah dari kirimRekapUnitAction karena memang dua keputusan yang berbeda
// dan berjarak waktu: memeriksa tabel terjadi berkali-kali sambil bekerja,
// mengirim terjadi sekali di akhir. Menyatukannya jadi satu tombol
// mengembalikan keadaan yang mau dihindari - pernyataan sesaat yang tidak
// meninggalkan jejak siapa memeriksa apa.
// ---------------------------------------------------------------------------

export async function setVerifikasiTabelAction(
  _prev: KirimFormState,
  formData: FormData
): Promise<KirimFormState> {
  const user = await ambilUserSesi();
  if (!user) return { error: "Sesi tidak ditemukan. Silakan login ulang." };

  const periode = bacaPeriode(formData);
  if (!periode) return { error: "Periode tidak sah." };

  // Satuan kerja dari SESI, bukan form - alasan yang sama dengan
  // kirimRekapUnitAction di atas.
  const satuanKerja = user.satuanKerja;
  if (!satuanKerja) {
    return { error: "Akun ini tidak terikat ke satuan kerja mana pun." };
  }
  if (!canKirimRekapUnit(user, satuanKerja)) {
    return { error: "Peran kamu tidak berwenang memverifikasi tabel unit." };
  }

  const jenisTabel = String(formData.get("jenisTabel") ?? "") as JenisTabelKalkulasi;
  if (!TABEL_KALKULASI.includes(jenisTabel)) {
    return { error: "Jenis tabel tidak dikenali." };
  }
  const centang = String(formData.get("centang") ?? "") === "ya";

  const kunciPeriode = {
    satuanKerja,
    periodeBulan: periode.bulan,
    periodeTahun: periode.tahun,
  };

  // SUDAH TERKIRIM = TERKUNCI, verifikasinya ikut beku. Mencabut centang atas
  // periode yang sudah dikirim tidak menarik kembali kirimannya - yang terjadi
  // cuma catatan pemeriksaan jadi bertentangan dengan apa yang sudah disetor.
  const barisKirim = await prisma.pengirimanUnit.findMany({
    where: kunciPeriode,
    select: { komponen: true, status: true, dikirimPada: true, alasanKembali: true },
  });
  if (statusUnit(barisKomponen(barisKirim, KOMPONEN_TABEL[jenisTabel])).terkunci) {
    return { error: "Periode ini sudah dikirim dan terkunci - centang pemeriksaan tidak bisa diubah lagi." };
  }

  const sebelum = await prisma.verifikasiTabelUnit.findUnique({
    where: {
      satuanKerja_periodeBulan_periodeTahun_jenisTabel: { ...kunciPeriode, jenisTabel },
    },
    select: { diverifikasiPada: true },
  });

  await prisma.$transaction([
    centang
      ? prisma.verifikasiTabelUnit.upsert({
          where: {
            satuanKerja_periodeBulan_periodeTahun_jenisTabel: { ...kunciPeriode, jenisTabel },
          },
          create: { ...kunciPeriode, jenisTabel, diverifikasiOlehId: user.id },
          update: { diverifikasiOlehId: user.id, diverifikasiPada: new Date() },
        })
      : prisma.verifikasiTabelUnit.deleteMany({
          where: { ...kunciPeriode, jenisTabel },
        }),
    prisma.auditTrail.create({
      data: {
        entitas: "verifikasi_tabel_unit",
        entitasId: `${satuanKerja}-${periode.bulan}-${periode.tahun}-${jenisTabel}`,
        aksi: centang ? "CREATE" : "DELETE",
        aktor: user.nip,
        satuanKerja,
        dataSebelum: sebelum ? { diverifikasiPada: sebelum.diverifikasiPada.toISOString() } : undefined,
        dataSesudah: {
          jenisTabel,
          periode: `${periode.bulan}/${periode.tahun}`,
          // MENCABUT centang ikut dicatat, bukan cuma memasangnya. Kalau suatu
          // saat ditanya "kenapa periode ini sempat tertahan", jawabannya ada
          // di sini.
          tindakan: centang ? "dicentang sudah diperiksa" : "centang dicabut",
        },
      },
    }),
  ]);

  revalidatePath("/kasubag/kalkulasi");
  return { success: centang ? "Ditandai sudah diperiksa." : "Centang dicabut." };
}
