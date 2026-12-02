import { NextRequest } from "next/server";
import { prisma } from "../../../../lib/prisma";
import { getSessionAccount } from "../../../../auth/getSessionAccount";
import { canGenerateAdk } from "../../../../auth/permissions";
import {
  KOLOM_ADK_TUKIN,
  susunBarisAdkTukin,
} from "../../../../business-logic/adk";
import { TUKIN_POKOK_PER_KELAS_JABATAN } from "../../../../business-logic/tarifTukinPokok";
import { kelasJabatanEfektif } from "../../../../business-logic/kelasJabatanEfektif";
import { skGradeBerlaku, type SkGradeRingkas } from "../../../../business-logic/skGrade";
import { responseAdk } from "../responseAdk";
import { satkerTerkirim, sempitkanKeSatker, whereIkutAdk } from "../satkerTerkirim";
import { bacaJenisPegawai, labelJenisPegawai } from "../jenisPegawaiAdk";
import { slugSatker } from "../slugSatker";

/**
 * Export ADK Tunjangan Kinerja - baris TukinCalculation yang SUDAH APPROVED
 * untuk periode tertentu, siap diunggah manual ke Web Gaji (belum ada API
 * resmi, lihat CLAUDE.md).
 *
 * DUA FORMAT lewat query `?format=`:
 *   - `xlsx` (default) - Excel sungguhan, sheet "daftar bayar" seperti file
 *     contoh. Dulu route ini mengeluarkan CSV, bukan Excel.
 *   - `txt` - teks tab-separated, sama seperti hasil "save as text" dari file
 *     contoh, lengkap dengan baris TOTAL di akhir.
 * Barisnya disusun SEKALI di src/business-logic/adk.ts, jadi kedua format
 * mustahil berbeda isi.
 *
 * PEMISAHAN PER BANK lewat query `?bank=<kode bank SPAN>`: SAKTI SPP hanya
 * bisa memproses SPP per bank, jadi satu file berisi campuran bank tidak
 * terpakai. Tanpa parameter `bank`, semua bank ikut dalam satu file (masih
 * berguna buat pengecekan/rekonsiliasi internal).
 *
 * Tetap Route Handler (bukan Server Action) supaya bisa jadi `<a href>` biasa
 * yang langsung mengunduh tanpa JavaScript.
 */
export async function GET(req: NextRequest) {
  const akun = await getSessionAccount();
  if (!akun) return new Response("Belum login.", { status: 401 });
  const authUser = { nip: akun.nip, role: akun.role, satuanKerja: akun.satuanKerja, aktif: true };
  if (!canGenerateAdk(authUser)) return new Response("Tidak berwenang.", { status: 403 });

  const bulan = Number(req.nextUrl.searchParams.get("bulan"));
  const tahun = Number(req.nextUrl.searchParams.get("tahun"));
  if (!bulan || !tahun) return new Response("Parameter bulan dan tahun wajib diisi.", { status: 400 });

  // Yang menentukan isi berkas sekarang adalah PENGIRIMAN UNIT, bukan kolom
  // `status` tiap baris - approval berjenjang sudah dihapus. Lihat
  // src/app/ppabp/adk/satkerTerkirim.ts.
  //
  // Daftar kosong (belum ada unit yang mengirim) menghasilkan `{ in: [] }`,
  // yang di Prisma memang berarti nol baris. Jangan "menyederhanakannya"
  // dengan melepas filter saat daftarnya kosong - itu justru mengirim SEMUA
  // orang, termasuk yang unitnya belum memeriksa apa pun.
  // Penyaringan PNS/P3K. Diterapkan DI QUERY, bukan setelah barisnya
  // tersusun: yang tidak ikut tidak boleh sempat masuk ke penyusun baris,
  // karena baris TOTAL di kaki berkas dihitung dari apa yang ada di sana.
  const jenisPegawai = bacaJenisPegawai(req.nextUrl.searchParams.get("jenis"));
  const satkerBoleh = await satkerTerkirim(prisma, bulan, tahun, "TUKIN");
  // Penyempitan ke satu unit. Nilai yang tidak cocok jatuh kembali ke seluruh
  // unit terkirim, BUKAN ke berkas kosong - lihat sempitkanKeSatker().
  const { dipakai: satkerDipakai, terpilih: satkerTerpilih } = sempitkanKeSatker(
    satkerBoleh,
    req.nextUrl.searchParams.get("satker")
  );
  const rows = await prisma.tukinCalculation.findMany({
    where: whereIkutAdk(bulan, tahun, satkerDipakai, jenisPegawai),
    include: { pegawai: true },
    orderBy: { pegawai: { nama: "asc" } },
  });

  // Kode satker resmi diambil dari gaji induk periode yang sama - itu
  // satu-satunya sumbernya di sistem ini (hasil upload ADK gaji GPP, lihat
  // GajiInduk.kodeSatker). Kalau periode itu belum diupload, kolomnya
  // dikosongkan, TIDAK ditebak.
  const gajiInduk = await prisma.gajiInduk.findMany({
    where: { periodeBulan: bulan, periodeTahun: tahun, pegawaiId: { in: rows.map((r) => r.pegawaiId) } },
    select: { pegawaiId: true, kodeSatker: true },
  });
  const petaKodeSatker = new Map(gajiInduk.map((g) => [g.pegawaiId, g.kodeSatker]));

  // --- Nama & kode satker versi WEB GAJI KEMENKEU ---
  // Nama di berkas pembayaran HARUS pakai penulisan yang dikenali Web Gaji,
  // bukan `Pegawai.nama` yang merupakan cermin SIAP - terukur berbeda pada
  // 77% pegawai, umumnya karena gelar. Lihat model IdentitasWebGaji.
  //
  // Pegawai yang belum tercakup berkas Web Gaji JATUH KE nama SIAP: berkas
  // pembayaran tidak boleh punya baris tanpa nama, dan mengosongkannya bukan
  // pilihan yang lebih aman. Jumlahnya ditampilkan di /ppabp/adk dan
  // /ppabp/basis-data-gaji supaya bisa diperiksa sebelum berkas dikirim.
  const identitas = await prisma.identitasWebGaji.findMany({
    where: { pegawaiId: { in: rows.map((r) => r.pegawaiId) } },
    select: { pegawaiId: true, nama: true, kodeSatker: true },
  });
  const petaIdentitas = new Map(identitas.map((i) => [i.pegawaiId, i]));

  // Rekening penerima TUKIN - jenis "TUKIN", BUKAN dari gaji induk. Tukin &
  // gaji memakai bank berbeda dan tidak ada satupun rekening yang sama.
  const rekening = await prisma.rekeningPegawai.findMany({
    where: { jenisPembayaran: "TUKIN", pegawaiId: { in: rows.map((r) => r.pegawaiId) } },
  });
  const petaRekening = new Map(rekening.map((r) => [r.pegawaiId, r]));

  // Kelas jabatan EFEKTIF - pegawai yang sedang menjalani penurunan jabatan
  // (PP 94/2021) dibayar dengan tarif kelas yang turun, dan Nilai Bruto di
  // file ADK harus memakai tarif yang sama dengan yang dipakai menghitung.
  // Kalau di sini tetap kelas SIAP, brutonya lebih besar dari yang seharusnya
  // dan potongannya jadi kelihatan menggelembung.
  const skHukdis = await prisma.skHukumanDisiplin.findMany({
    where: {
      pegawaiId: { in: rows.map((r) => r.pegawaiId) },
      status: "DISETUJUI",
      kelasJabatanSelamaHukuman: { not: null },
    },
  });
  const skPerPegawai = new Map<string, typeof skHukdis>();
  for (const sk of skHukdis) skPerPegawai.set(sk.pegawaiId, [...(skPerPegawai.get(sk.pegawaiId) ?? []), sk]);

  // --- SK GRADING: isi kolom "Nomor SK" ---
  //
  // Yang diminta Rokeu di kolom itu adalah nomor SK GRADING - SK yang
  // menetapkan kelas jabatan (keterangan user 2026-09-14). Nomornya tidak ada
  // di SIAP sama sekali (lihat kepala src/business-logic/skGrade.ts), jadi
  // dicatat petugas dan disimpan bertanggal di tabel SkGrade.
  //
  // SELURUH riwayat ditarik, bukan yang terbaru saja: yang dipakai adalah SK
  // yang berlaku PADA PERIODE YANG DIEKSPOR. Berkas Januari yang dikerjakan
  // Agustus wajib memuat SK era Januari, dan menyaring "terbaru" di sini akan
  // membuang persis SK yang dibutuhkan.
  const skGrade = await prisma.skGrade.findMany({
    where: { pegawaiId: { in: rows.map((r) => r.pegawaiId) } },
    select: { pegawaiId: true, nomorSk: true, tanggalSk: true, tmtBerlaku: true, kelasJabatan: true },
  });
  const gradePerPegawai = new Map<string, SkGradeRingkas[]>();
  for (const g of skGrade) gradePerPegawai.set(g.pegawaiId, [...(gradePerPegawai.get(g.pegawaiId) ?? []), g]);

  // SAKTI SPP memproses per bank, jadi file bisa dipisah lewat ?bank=<kode>.
  // Tanpa parameter itu, semua bank ikut dalam satu file.
  const bankDiminta = req.nextUrl.searchParams.get("bank");
  const rowsTerpakai = bankDiminta
    ? rows.filter((r) => petaRekening.get(r.pegawaiId)?.kodeBankSpan === bankDiminta)
    : rows;

  const baris = susunBarisAdkTukin(
    rowsTerpakai.map((r) => {
      const rek = petaRekening.get(r.pegawaiId);
      const efektif = kelasJabatanEfektif(
        r.pegawai.kelasJabatan,
        skPerPegawai.get(r.pegawaiId) ?? [],
        bulan,
        tahun
      );
      return {
        nip: r.pegawai.nip,
        // CADANGANNYA DIKAPITALKAN supaya isi berkas pembayaran TIDAK
        // berubah sedikit pun oleh perapian nama di sisi tampilan.
        // `Pegawai.nama` kini disimpan ber-Title Case (lihat
        // sinkronPegawaiSiap.ts); sebelum itu ia kapital semua, dan itulah
        // yang sudah pernah dikirim ke Web Gaji. Nama di berkas pembayaran
        // bukan tempat merapikan tampilan.
        nama: petaIdentitas.get(r.pegawaiId)?.nama ?? r.pegawai.nama.toUpperCase(),
        kelasJabatan: efektif.kelas,
        // Tarif PENUH kelas jabatannya, bukan `tukinPokok` yang tersimpan -
        // kolom itu sudah nilai SETELAH potongan. Lihat nilaiUangAdkTukin().
        tarifPenuhKelasJabatan:
          efektif.kelas === null ? null : (TUKIN_POKOK_PER_KELAS_JABATAN[efektif.kelas] ?? null),
        tukinBersih: r.tukinBersih,
        // Gaji induk periode ini didahulukan (paling dekat ke pembayaran yang
        // sedang diproses); kalau periodenya belum diunggah, dipakai kode
        // satker dari basis data gaji yang tidak terikat periode.
        kodeSatker: petaKodeSatker.get(r.pegawaiId) ?? petaIdentitas.get(r.pegawaiId)?.kodeSatker ?? null,
        kodeBankSpan: rek?.kodeBankSpan ?? null,
        namaBank: rek?.namaBank ?? null,
        nomorRekening: rek?.nomorRekening ?? null,
        namaRekening: rek?.namaRekening ?? null,
        // Diisi petugas lewat halaman Data Pegawai. Kosong tetap dikirim
        // kosong - TIDAK ditebak dari nomor SK pegawai lain yang mirip.
        // SK grading periode ini kalau ada; kalau belum dicatat, jatuh ke
        // kolom manual lama di Data Pegawai supaya berkas yang selama ini
        // terisi tidak mendadak kosong. Yang belum punya keduanya tetap
        // dikosongkan - TIDAK diambilkan dari SK pegawai lain yang mirip.
        nomorSk:
          skGradeBerlaku(gradePerPegawai.get(r.pegawaiId) ?? [], bulan, tahun)?.nomorSk ?? r.pegawai.nomorSk,
      };
    }),
    bulan,
    tahun,
    // Kolom "Bulan"/"Tahun" berkas ADK = KAPAN berkas ini dikerjakan. Jamnya
    // diambil di sini, bukan di dalam engine - `susunBarisAdkTukin` pure.
    new Date()
  );

  // Berkas ADK adalah PERINTAH BAYAR yang keluar dari sistem ini menuju Web
  // Gaji/SAKTI. Sampai sebelum ini pengunduhannya TIDAK tercatat sama sekali -
  // jadi pertanyaan "siapa yang menarik berkas pembayaran periode ini, kapan"
  // tidak punya jawaban. Dicatat SETELAH otorisasi lolos & sebelum berkasnya
  // dikirim.
  //
  // satuanKerja NULL: berkas ini memuat SEMUA unit yang barisnya sudah
  // disetujui, jadi memang bukan aktivitas satu unit.
  await prisma.auditTrail.create({
    data: {
      entitas: "export_adk",
      entitasId: `tukin-${bulan}-${tahun}`,
      aksi: "EXPORT",
      aktor: akun.nip,
      satuanKerja: null,
      dataSesudah: {
        jenis: "Tukin",
        periode: `${bulan}/${tahun}`,
        format: req.nextUrl.searchParams.get("format") ?? "xlsx",
        // Penyaringnya ikut tercatat. Tanpa ini, dua unduhan periode yang sama
        // dengan isi berbeda tidak bisa dibedakan lagi di audit trail - dan
        // pertanyaan "berkas mana yang dikirim ke Web Gaji" jadi tidak punya
        // jawaban.
        jenisPegawai: labelJenisPegawai(jenisPegawai),
        satuanKerja: satkerTerpilih || "semua unit terkirim",
        bank: bankDiminta ?? "semua bank",
        jumlahBaris: baris.length,
      },
    },
  });

  return responseAdk({
    format: req.nextUrl.searchParams.get("format"),
    header: KOLOM_ADK_TUKIN,
    baris,
    namaSheet: "daftar bayar",
    // Nama berkas menyebutkan penyaringnya. Operator sering mengunduh
    // beberapa potongan periode yang sama berturut-turut; tanpa pembeda di
    // namanya, yang tertinggal di folder Downloads adalah lima berkas
    // bernama sama dengan angka (1), (2), (3) di belakangnya.
    namaFile: `adk-tukin-${String(bulan).padStart(2, "0")}-${tahun}${slugSatker(satkerTerpilih)}${
      jenisPegawai ? `-${jenisPegawai.toLowerCase()}` : ""
    }${bankDiminta ? `-bank-${bankDiminta}` : ""}`,
  });
}
