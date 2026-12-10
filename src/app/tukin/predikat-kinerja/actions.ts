"use server";

import { kunciSatkerPeriode, satkerPeriodeTerkunci } from "../../../lib/kunciKirimDb";
import { pesanGalatUntukLayar } from "@/lib/koneksi/galatSumber";
import { revalidatePath } from "next/cache";
import { read, utils } from "xlsx";
import { prisma } from "../../../lib/prisma";
import { getSessionAccount, ambilUserSesi } from "../../../auth/getSessionAccount";
import { canUploadRekapPredikatKinerja, type AuthUser } from "../../../auth/permissions";
import { ALASAN_NIP_KEMBAR_BEDA, parseRekapPredikatKinerja, type BarisRekapPredikat } from "../../../business-logic/rekapPredikatKinerja";
import { dikecualikanPotonganKehadiran } from "../../../business-logic/pejabatPimpinanTinggi";
import {
  deduplikasiAntarSheet,
  klasifikasiBaris,
  kunciNipPeriode,
  kunciPegawaiPeriode,
  perluDitulis,
  perluHitungUlangTukin,
  susunRingkasanSheet,
  susunUpsertPredikat,
  type DataLamaPredikat,
  type ItemRingkasan,
  type RingkasanSheet,
} from "../../../business-logic/selisihPredikatKinerja";

/**
 * Upload file "Rekap Penilaian" dari e-Kinerja BKN -> tabel PredikatKinerja
 * (bobot 70% Tukin). Sama seperti upload gaji induk: FILE-NYA TIDAK DISIMPAN,
 * cuma dibaca di memori - mekanisme storage & retensi dokumen masih
 * TODO(confirm) di CLAUDE.md.
 *
 * Ini BUKAN "edit predikat bebas": tidak ada form ketik-manual di sini,
 * satu-satunya sumber angka adalah file resmi dari portal BKN, dan tiap
 * penulisan dicatat di AuditTrail. Lihat canEditPresensiKinerjaLangsung di
 * permissions.ts yang tetap `false` buat semua role.
 *
 * ---------------------------------------------------------------------------
 * SEMUA SHEET DIBACA, bukan cuma yang pertama
 * ---------------------------------------------------------------------------
 * File asli dari Biro Keuangan ("Rekap Penilaian SKP ROKEU_MEI 2026.xlsx")
 * ternyata berisi 6 sheet: Januari, Februari, Maret, April, Mei, dan satu
 * "Sheet1" berisi rekap FINAL tahunan. Tiap sheet punya baris periodenya
 * sendiri.
 *
 * Dulu hanya `SheetNames[0]` yang dibaca, dan itu GAGAL DIAM-DIAM dengan cara
 * yang berbahaya: pengguna membuka file di Excel pada sheet "Mei", menekan
 * upload, lalu sistem menyimpan data JANUARI dengan label Januari. Tidak ada
 * error, tidak ada peringatan - empat bulan lainnya hilang begitu saja, dan
 * yang tersimpan bukan bulan yang dimaksud.
 *
 * Sekarang tiap sheet diproses sendiri dan dilaporkan per periode. Sheet yang
 * baris periodenya tidak terbaca (mis. rekap FINAL tahunan) dilewati dengan
 * alasan eksplisit, bukan membatalkan seluruh file.
 */

const MAKS_UKURAN_FILE = 8 * 1024 * 1024;
/** Di bawah serverActions.bodySizeLimit (10 MB) - lihat alasannya di action. */
const MAKS_TOTAL_UKURAN = 9 * 1024 * 1024;
const UKURAN_BATCH = 50;

/**
 * Satu entri per sheet - termasuk sheet yang SEMUA barisnya ditolak/terkunci
 * (jumlahTersimpan 0). `jumlahTersimpan` = baru + berubah = yang benar-benar
 * ditulis; baris yang sama dengan data tersimpan tidak ditulis ulang.
 */
export interface RingkasanPeriodePredikat extends RingkasanSheet {
  /** Nama file asalnya - penting sejak upload bisa beberapa file sekaligus. */
  namaFile: string;
  namaSheet: string;
  periodeBulan: number;
  periodeTahun: number;
  unitPenilaian: string | null;
}

/**
 * Kelengkapan predikat SETELAH upload, per satuan kerja + periode yang
 * tersentuh. Inilah verifikasi yang sebenarnya dibutuhkan: satu satuan kerja
 * bisa dinilai beberapa penilai dengan file terpisah, jadi setelah mengupload
 * satu file orang perlu tahu apakah masih ada yang kurang.
 *
 * SENGAJA bukan "sudah N file atau belum" - jumlah penilai beda-beda per unit
 * dan tidak dipunyai sistem, sementara "siapa yang belum punya predikat" bisa
 * dijawab langsung dan tetap benar berapa pun jumlah filenya.
 */
export interface KelengkapanPredikat {
  periode: string;
  satuanKerja: string;
  /** Pembagi: pegawai aktif yang MEMANG ikut dihitung periode ini. */
  totalAktif: number;
  sudahPunya: number;
  belumPunya: number;
  /**
   * Yang belum punya predikat - nama, dan apakah dia pejabat pimpinan tinggi.
   *
   * Penandanya ikut karena tindak lanjutnya berbeda: predikat staf ditagih ke
   * penilai di unit ini, predikat pejabat pimpinan tinggi ke penilai di
   * atasnya. Tanpa tanda itu orang menagih berkas ke pihak yang memang tidak
   * pernah memegangnya.
   */
  contohBelum: { nama: string; pejabatPimpinanTinggi: boolean }[];
  /** Berapa pegawai yang dikecualikan dari periode ini - keluar dari pembagi. */
  jumlahDikecualikan: number;
  sumberPenilaian: string[];
  /** Rekap Tukin unit ini untuk periode itu sudah terkirim ke PPABP - predikat tidak bisa diubah. */
  terkunci: boolean;
}

export interface UploadRekapPredikatFormState {
  error?: string;
  success?: string;
  /** Satu entri per sheet yang berhasil diproses. */
  ringkasanPerPeriode?: RingkasanPeriodePredikat[];
  /** Sheet yang tidak bisa diproses sama sekali beserta alasannya. */
  sheetDilewati?: { namaSheet: string; alasan: string }[];
  /** Kelengkapan per satuan kerja + periode yang tersentuh upload ini. */
  kelengkapan?: KelengkapanPredikat[];
  /** Baris yang dilewati, digabung dari seluruh sheet. */
  dilewati?: { alasan: string; jumlah: number; contohNip: string[] }[];
  /**
   * Pegawai yang predikatnya baru masuk TAPI kalkulasi Tukin periode itu
   * sudah terlanjur dibuat - nilainya jadi basi sampai dihitung ulang.
   */
  perluHitungUlang?: { periode: string; satuanKerja: string; jumlah: number }[];
}

function kelompokkanAlasan(items: { nip: string | null; alasan: string }[]) {
  const urutan: string[] = [];
  const peta = new Map<string, string[]>();
  for (const item of items) {
    if (!peta.has(item.alasan)) {
      peta.set(item.alasan, []);
      urutan.push(item.alasan);
    }
    if (item.nip) peta.get(item.alasan)!.push(item.nip);
  }
  return urutan.map((alasan) => ({
    alasan,
    jumlah: items.filter((i) => i.alasan === alasan).length,
    contohNip: peta.get(alasan)!.slice(0, 3),
  }));
}

type BarisSiapSimpan = BarisRekapPredikat & {
  pegawaiId: string;
  satuanKerja: string;
  periodeBulan: number;
  periodeTahun: number;
  namaFile: string;
  namaSheet: string;
  /** Urutan file dalam upload ini. */
  indeksFile: number;
  /** Unit penilai dari kepala file, bukan dari baris pegawainya. */
  unitPenilaian: string | null;
  /** Rekap Tukin unitnya sudah terkirim ke PPABP: dibandingkan tapi tidak ditulis. */
  terkunci: boolean;
};

/** Indeks file ikut di kunci supaya dua file bernama sama tidak bertabrakan. */
function kunciSheet(indeksFile: number, namaFile: string, namaSheet: string): string {
  return `${indeksFile}\u0000${namaFile}\u0000${namaSheet}`;
}

export async function uploadRekapPredikatAction(
  _state: UploadRekapPredikatFormState,
  formData: FormData
): Promise<UploadRekapPredikatFormState> {
  try {
    const akun = await getSessionAccount();
    if (!akun) return { error: "Sesi login sudah habis - silakan login ulang." };

    const user = await ambilUserSesi();
    if (!user) return { error: "Akun tidak terdaftar sebagai User." };
    const authUser: AuthUser = { nip: user.nip, role: user.role, satuanKerja: user.satuanKerja, aktif: user.aktif };

    // TIDAK ADA pernyataan periode/unit/penilai dari form. Ketiganya
    // diturunkan dari isi file: periode dari baris kepala tiap sheet, satuan
    // kerja dari lookup NIP ke tabel Pegawai, penilai dari baris kedua kepala
    // file. Kewenangan tetap dijaga PER BARIS di bawah - itu yang menahan file
    // unit lain, bukan dropdown di depan.

    // Beberapa file sekaligus - satu satuan kerja bisa dinilai lebih dari satu
    // penilai (mis. Subbagian Tata Usaha dan Biro), masing-masing mengekspor
    // filenya sendiri berisi orang yang BERBEDA. Sebelumnya cuma satu file per
    // upload, jadi orang harus mengupload dua kali dan tidak ada yang
    // memberi tahu kalau file kedua terlupa.
    const semuaFile = formData.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
    if (semuaFile.length === 0) {
      return { error: "Pilih file Rekap Penilaian (.xlsx/.xls) dulu - boleh lebih dari satu sekaligus." };
    }
    const terlaluBesar = semuaFile.find((f) => f.size > MAKS_UKURAN_FILE);
    if (terlaluBesar) {
      return {
        error: `File "${terlaluBesar.name}" berukuran ${(terlaluBesar.size / 1024 / 1024).toFixed(1)} MB, melebihi batas 8 MB per file.`,
      };
    }
    // Batas TOTAL, bukan cuma per file. Server Action Next dibatasi 10 MB
    // (serverActions.bodySizeLimit di next.config.mjs) untuk SELURUH request,
    // jadi beberapa file yang masing-masing lolos batas 8 MB tetap bisa
    // menembusnya bersama-sama - dan kalau itu terjadi, request-nya ditolak
    // framework sebelum sempat masuk sini, dengan error yang tidak menjelaskan
    // apa pun. Ambangnya ditaruh di bawah batas framework supaya pesan yang
    // muncul adalah yang ini.
    const totalUkuran = semuaFile.reduce((a, f) => a + f.size, 0);
    if (totalUkuran > MAKS_TOTAL_UKURAN) {
      return {
        error:
          `Total ${semuaFile.length} file berukuran ${(totalUkuran / 1024 / 1024).toFixed(1)} MB, melebihi batas 9 MB sekali upload.` +
          " Upload sebagian dulu, sisanya menyusul - hasilnya sama saja karena tiap file diproses sendiri-sendiri.",
      };
    }

    // --- Baca tiap file, lalu tiap sheet di dalamnya ---
    // (I/O di sini, pemetaannya tetap di business-logic)
    const sheetDilewati: { namaSheet: string; alasan: string }[] = [];
    const hasilPerSheet: {
      indeksFile: number;
      namaFile: string;
      namaSheet: string;
      hasil: ReturnType<typeof parseRekapPredikatKinerja>;
    }[] = [];

    for (const [indeksFile, file] of semuaFile.entries()) {
      // Label sheet diberi nama file di depannya supaya laporan hasilnya tidak
      // ambigu waktu dua file sama-sama punya sheet bernama "Sheet1".
      const label = (namaSheet: string) => (semuaFile.length > 1 ? `${file.name} / ${namaSheet}` : namaSheet);

      let workbook: ReturnType<typeof read>;
      try {
        workbook = read(Buffer.from(await file.arrayBuffer()), { type: "buffer" });
      } catch {
        sheetDilewati.push({
          namaSheet: file.name,
          alasan: "tidak bisa dibaca sebagai Excel - pastikan formatnya .xlsx/.xls hasil export e-Kinerja",
        });
        continue;
      }
      if (workbook.SheetNames.length === 0) {
        sheetDilewati.push({ namaSheet: file.name, alasan: "file tidak punya sheet yang bisa dibaca" });
        continue;
      }

      for (const namaSheet of workbook.SheetNames) {
        const sheet = workbook.Sheets[namaSheet];
        if (!sheet) {
          sheetDilewati.push({ namaSheet: label(namaSheet), alasan: "sheet kosong" });
          continue;
        }
        const matriks = utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: null });
        const hasil = parseRekapPredikatKinerja(matriks);
        if (hasil.error) {
          sheetDilewati.push({ namaSheet: label(namaSheet), alasan: hasil.error });
          continue;
        }
        // Sheet tanpa baris diterima tapi ADA baris ditolak (mis. semua NIP kembar
        // beda predikat) tetap dilaporkan sebagai periode "0 tersimpan" beserta
        // alasan sebenarnya; yang benar-benar kosong baru dilewati generik.
        if (hasil.baris.length === 0 && hasil.dilewati.length === 0) {
          sheetDilewati.push({ namaSheet: label(namaSheet), alasan: "tidak ada baris predikat yang bisa diproses" });
          continue;
        }
        hasilPerSheet.push({ indeksFile, namaFile: file.name, namaSheet: label(namaSheet), hasil });
      }
    }

    if (hasilPerSheet.length === 0) {
      return {
        error:
          semuaFile.length > 1
            ? "Tidak ada sheet yang bisa diproses dari file-file itu."
            : "Tidak ada sheet yang bisa diproses dari file ini.",
        sheetDilewati: sheetDilewati.length > 0 ? sheetDilewati : undefined,
      };
    }

    // --- Cocokkan NIP ke data Pegawai (sumber satuan kerja yang sah) ---
    // Satu query untuk SEMUA sheet sekaligus, bukan per sheet.
    const nipUnik = [...new Set(hasilPerSheet.flatMap((s) => s.hasil.baris.map((b) => b.nip)))];
    const pegawaiList = await prisma.pegawai.findMany({
      where: { nip: { in: nipUnik } },
      select: { id: true, nip: true, satuanKerja: true },
    });
    const petaPegawai = new Map(pegawaiList.map((p) => [p.nip, p]));

    // `dilewati` = daftar global baris ditolak (TANPA yang terkunci - itu
    // dilaporkan per periode, bukan diulang di sini). `alasanPerSheet` = alasan
    // penolakan per sheet, termasuk yang terkunci tidak.
    const dilewati: { nip: string | null; alasan: string }[] = [];
    const alasanPerSheet = new Map<string, string[]>();
    const kembarPerSheet = new Map<string, number>();
    const kandidat: BarisSiapSimpan[] = [];
    // Unit yang rekap TUKIN-nya sudah dikirim ke PPABP tidak boleh berubah
    // predikatnya (keputusan user 2026-12-01).
    const tukinTerkunci = await satkerPeriodeTerkunci(
      prisma,
      hasilPerSheet.map(({ hasil }) => ({ bulan: hasil.periodeBulan, tahun: hasil.periodeTahun })),
      "TUKIN"
    );

    for (const { indeksFile, namaFile, namaSheet, hasil } of hasilPerSheet) {
      const ks = kunciSheet(indeksFile, namaFile, namaSheet);
      const alasanSheet: string[] = [];
      alasanPerSheet.set(ks, alasanSheet);
      kembarPerSheet.set(ks, hasil.jumlahKembarDigabung ?? 0);
      const tolak = (nip: string | null, alasan: string) => {
        dilewati.push({ nip, alasan });
        alasanSheet.push(alasan);
      };

      for (const d of hasil.dilewati) tolak(d.nip, d.alasan);

      for (const baris of hasil.baris) {
        const pegawai = petaPegawai.get(baris.nip);
        if (!pegawai) {
          tolak(baris.nip, "NIP tidak ditemukan di data Pegawai Gajihub");
          continue;
        }
        // Otorisasi dicek PER BARIS terhadap satuan kerja PEGAWAI-nya, bukan
        // sekali per file dan bukan dari nama unit di kepala file - supaya
        // Kasubag TU tidak bisa menulis predikat pegawai unit lain hanya
        // karena namanya ikut ada di file yang dia upload.
        if (!canUploadRekapPredikatKinerja(authUser, pegawai.satuanKerja)) {
          tolak(baris.nip, `di luar kewenangan kamu (pegawai ${pegawai.satuanKerja})`);
          continue;
        }
        // Baris di periode terkunci TETAP diteruskan (dibandingkan dengan data
        // tersimpan supaya laporannya bisa bilang "sama" atau "berbeda"),
        // tapi tidak akan ditulis.
        kandidat.push({
          ...baris,
          pegawaiId: pegawai.id,
          satuanKerja: pegawai.satuanKerja,
          periodeBulan: hasil.periodeBulan,
          periodeTahun: hasil.periodeTahun,
          indeksFile,
          namaFile,
          namaSheet,
          // Unit penilai dibaca dari baris kedua kepala file - satu file = satu
          // penilai. Bukan satuan kerja pegawainya (itu dari lookup NIP), dan
          // bukan isian user.
          unitPenilaian: hasil.unitPenilaian,
          terkunci: tukinTerkunci.has(kunciSatkerPeriode(pegawai.satuanKerja, hasil.periodeBulan, hasil.periodeTahun)),
        });
      }
    }

    // NIP kembar antar sheet/file untuk periode yang sama: predikat berbeda ->
    // semuanya ditolak; sama -> digabung.
    // NIP yang sudah ditolak parser (kembar beda predikat) di satu sheet ikut
    // menolak NIP yang sama di sheet/file lain untuk periode yang sama.
    const nipDitolakParser = new Set<string>();
    for (const { hasil } of hasilPerSheet) {
      for (const d of hasil.dilewati) {
        if (d.nip && d.alasan === ALASAN_NIP_KEMBAR_BEDA) {
          nipDitolakParser.add(kunciNipPeriode(d.nip, hasil.periodeBulan, hasil.periodeTahun));
        }
      }
    }
    const dedup = deduplikasiAntarSheet(kandidat, nipDitolakParser);
    for (const d of dedup.ditolak) {
      dilewati.push({ nip: d.nip, alasan: dedup.alasanDitolak });
      alasanPerSheet.get(kunciSheet(d.indeksFile, d.namaFile, d.namaSheet))?.push(dedup.alasanDitolak);
    }
    for (const d of dedup.digabung) {
      const ks = kunciSheet(d.indeksFile, d.namaFile, d.namaSheet);
      kembarPerSheet.set(ks, (kembarPerSheet.get(ks) ?? 0) + 1);
    }

    // Data lama: SATU query, hanya untuk baris yang lolos kewenangan.
    const periodeUnik = [
      ...new Map(
        dedup.dipakai.map((b) => [`${b.periodeBulan}|${b.periodeTahun}`, { bulan: b.periodeBulan, tahun: b.periodeTahun }])
      ).values(),
    ];
    const petaLama = new Map<string, DataLamaPredikat>();
    if (dedup.dipakai.length > 0) {
      const lamaList = await prisma.predikatKinerja.findMany({
        where: {
          pegawaiId: { in: dedup.dipakai.map((b) => b.pegawaiId) },
          OR: periodeUnik.map((p) => ({ periodeBulan: p.bulan, periodeTahun: p.tahun })),
        },
        select: {
          pegawaiId: true,
          periodeBulan: true,
          periodeTahun: true,
          predikat: true,
          nilaiAngka: true,
          hasilKerja: true,
          perilakuKerja: true,
          unitPenilaian: true,
          sourceSystem: true,
          inputMethod: true,
        },
      });
      for (const l of lamaList) petaLama.set(kunciPegawaiPeriode(l.pegawaiId, l.periodeBulan, l.periodeTahun), l);
    }

    const items = dedup.dipakai.map((b) => ({
      ...b,
      ...klasifikasiBaris(b, petaLama.get(kunciPegawaiPeriode(b.pegawaiId, b.periodeBulan, b.periodeTahun))),
    }));
    // Yang ditulis: baru / berubah, di periode yang tidak terkunci.
    const tulis = items.filter((i) => !i.terkunci && perluDitulis(i.jenis));

    // --- Simpan (upsert, batch) - HANYA yang baru atau berubah ---
    // Aturan sourceSyncedAt (cap ulang hanya untuk nilai berubah) ada di
    // susunUpsertPredikat, supaya bisa diuji tanpa database.
    const sekarang = new Date();
    const operasi = tulis.flatMap((b) => {
      const u = susunUpsertPredikat(b, sekarang);
      return u ? [prisma.predikatKinerja.upsert(u)] : [];
    });
    for (let i = 0; i < operasi.length; i += UKURAN_BATCH) {
      await prisma.$transaction(operasi.slice(i, i + UKURAN_BATCH));
    }

    // --- Ringkasan per sheet (termasuk yang semua barisnya ditolak) ---
    const ringkasanPerPeriode: RingkasanPeriodePredikat[] = hasilPerSheet.map(({ indeksFile, namaFile, namaSheet, hasil }) => {
      const ks = kunciSheet(indeksFile, namaFile, namaSheet);
      const itemSheet: ItemRingkasan[] = items.filter((i) => kunciSheet(i.indeksFile, i.namaFile, i.namaSheet) === ks);
      return {
        namaFile,
        namaSheet,
        periodeBulan: hasil.periodeBulan,
        periodeTahun: hasil.periodeTahun,
        unitPenilaian: hasil.unitPenilaian,
        ...susunRingkasanSheet(itemSheet, alasanPerSheet.get(ks) ?? [], kembarPerSheet.get(ks) ?? 0),
      };
    });

    // --- Kalkulasi Tukin yang jadi basi ---
    // Kalkulasi TIDAK dihitung ulang otomatis: recalculation mereset siklus
    // approval (lihat catatan kalkulasi massal di CLAUDE.md), jadi
    // keputusannya diserahkan ke user. Hanya baris baru/berubah NILAI yang
    // membuat kalkulasi basi; satu query untuk semua periode.
    const perluHitungUlang: { periode: string; satuanKerja: string; jumlah: number }[] = [];
    const calonBasi = tulis.filter((i) => perluHitungUlangTukin(i.jenis));
    if (calonBasi.length > 0) {
      const petaSatker = new Map(
        calonBasi.map((b) => [kunciPegawaiPeriode(b.pegawaiId, b.periodeBulan, b.periodeTahun), b.satuanKerja])
      );
      const periodeBasi = [
        ...new Map(calonBasi.map((b) => [`${b.periodeBulan}|${b.periodeTahun}`, { bulan: b.periodeBulan, tahun: b.periodeTahun }])).values(),
      ];
      const terdampak = await prisma.tukinCalculation.findMany({
        where: {
          pegawaiId: { in: calonBasi.map((b) => b.pegawaiId) },
          OR: periodeBasi.map((p) => ({ periodeBulan: p.bulan, periodeTahun: p.tahun })),
        },
        select: { pegawaiId: true, periodeBulan: true, periodeTahun: true },
      });
      const hitungan = new Map<string, { periode: string; satuanKerja: string; jumlah: number }>();
      for (const t of terdampak) {
        const satker = petaSatker.get(kunciPegawaiPeriode(t.pegawaiId, t.periodeBulan, t.periodeTahun));
        if (!satker) continue;
        const periode = `${t.periodeBulan}/${t.periodeTahun}`;
        const k = `${periode}|${satker}`;
        const ada = hitungan.get(k);
        if (ada) ada.jumlah += 1;
        else hitungan.set(k, { periode, satuanKerja: satker, jumlah: 1 });
      }
      perluHitungUlang.push(...hitungan.values());
    }

    // SATU baris audit PER satuan kerja per sheet yang datanya DITULIS - bukan
    // satu baris per berkas. Satu berkas rekap bisa memuat pegawai lintas unit,
    // dan panel Notifikasi & Aktivitas men-scope per unit. Satker tanpa
    // perubahan tidak diaudit: tidak ada yang berubah. Kunci `jumlahBarisTersimpan`
    // = yang ditulis; `menimpaInputManual` tidak masuk daftar putih panel Kabar
    // (sengaja) - itu catatan untuk penelusuran audit.
    const dataAudit: {
      entitas: string;
      entitasId: string;
      aksi: string;
      aktor: string;
      satuanKerja: string;
      dataSesudah: Record<string, string | number | null>;
    }[] = [];
    for (const { indeksFile, namaFile, namaSheet, hasil } of hasilPerSheet) {
      const ks = kunciSheet(indeksFile, namaFile, namaSheet);
      const perSatker = new Map<string, { ditulis: number; menimpaManual: number }>();
      for (const b of tulis) {
        if (kunciSheet(b.indeksFile, b.namaFile, b.namaSheet) !== ks) continue;
        const cur = perSatker.get(b.satuanKerja) ?? { ditulis: 0, menimpaManual: 0 };
        cur.ditulis += 1;
        if (b.menimpaManual) cur.menimpaManual += 1;
        perSatker.set(b.satuanKerja, cur);
      }
      for (const [satuanKerja, c] of perSatker) {
        dataAudit.push({
          entitas: "predikat_kinerja",
          entitasId: `${hasil.periodeBulan}/${hasil.periodeTahun}`,
          aksi: "CREATE",
          aktor: user.nip,
          satuanKerja,
          dataSesudah: {
            namaFile,
            namaSheet,
            periode: `${hasil.periodeBulan}/${hasil.periodeTahun}`,
            unitPenilaian: hasil.unitPenilaian,
            jumlahBarisTersimpan: c.ditulis,
            menimpaInputManual: c.menimpaManual,
            sumber: "e-Kinerja BKN (upload manual)",
          },
        });
      }
    }
    if (dataAudit.length > 0) await prisma.auditTrail.createMany({ data: dataAudit });

    // --- VERIFIKASI KELENGKAPAN ---
    // Ditampilkan langsung di halaman upload, bukan cuma di halaman kalkulasi:
    // begitu satu file masuk, orang perlu tahu saat itu juga apakah file dari
    // penilai lain masih kurang. Dicek per satuan kerja + periode yang benar-
    // benar tersentuh upload ini, bukan seluruh kementerian.
    const kombinasi = new Map<string, { satuanKerja: string; periodeBulan: number; periodeTahun: number }>();
    // Dari baris yang lolos kewenangan, termasuk yang "sama" dan yang terkunci.
    for (const b of items) {
      kombinasi.set(`${b.satuanKerja}|${b.periodeBulan}|${b.periodeTahun}`, {
        satuanKerja: b.satuanKerja,
        periodeBulan: b.periodeBulan,
        periodeTahun: b.periodeTahun,
      });
    }

    const kelengkapan: KelengkapanPredikat[] = [];
    for (const { satuanKerja, periodeBulan, periodeTahun } of kombinasi.values()) {
      // Hanya pegawai AKTIF - pensiunan tidak akan pernah punya predikat baru,
      // dan memasukkannya membuat kelengkapan mustahil tercapai.
      const semuaAktif = await prisma.pegawai.findMany({
        where: { satuanKerja, statusPegawai: "AKTIF" },
        select: { id: true, nama: true, kelasJabatan: true },
        orderBy: { nama: "asc" },
      });

      // PEMBAGINYA HARUS SAMA dengan halaman Kalkulasi: pegawai yang sudah
      // dikecualikan dari periode ini tidak ikut dihitung, jadi tidak boleh
      // ikut jadi penyebut di sini. Kalau berbeda, layar ini bilang "44 dari
      // 48" sementara halaman Kalkulasi bilang "44 dari 47" untuk unit dan
      // periode yang sama - dan yang membacanya tidak punya cara tahu mana
      // yang benar.
      const dikecualikan = await prisma.pengecualianPegawai.findMany({
        where: { periodeBulan, periodeTahun, pegawaiId: { in: semuaAktif.map((p) => p.id) } },
        select: { pegawaiId: true },
      });
      const setDikecualikan = new Set(dikecualikan.map((d) => d.pegawaiId));
      const aktif = semuaAktif.filter((p) => !setDikecualikan.has(p.id));

      const punya = await prisma.predikatKinerja.findMany({
        where: { pegawaiId: { in: aktif.map((p) => p.id) }, periodeBulan, periodeTahun },
        select: { pegawaiId: true, unitPenilaian: true },
      });
      const setPunya = new Set(punya.map((k) => k.pegawaiId));
      const belum = aktif.filter((p) => !setPunya.has(p.id));

      kelengkapan.push({
        periode: `${periodeBulan}/${periodeTahun}`,
        satuanKerja,
        totalAktif: aktif.length,
        sudahPunya: aktif.length - belum.length,
        belumPunya: belum.length,
        // Pejabat pimpinan tinggi didahulukan di daftar: merekalah yang paling
        // sering tertinggal, dan berkasnya datang dari pihak yang berbeda.
        contohBelum: belum
          .map((p) => ({ nama: p.nama, pejabatPimpinanTinggi: dikecualikanPotonganKehadiran(p.kelasJabatan) }))
          .sort((a, b) => Number(b.pejabatPimpinanTinggi) - Number(a.pejabatPimpinanTinggi))
          .slice(0, 10),
        jumlahDikecualikan: setDikecualikan.size,
        sumberPenilaian: [...new Set(punya.map((k) => k.unitPenilaian ?? "(sumber tidak tercatat)"))].sort(),
        terkunci: tukinTerkunci.has(kunciSatkerPeriode(satuanKerja, periodeBulan, periodeTahun)),
      });
    }

    if (tulis.length > 0) {
      revalidatePath("/tukin/predikat-kinerja");
      revalidatePath("/kasubag/kalkulasi");
    }

    const jumlahBaru = ringkasanPerPeriode.reduce((a, r) => a + r.jumlahBaru, 0);
    const jumlahBerubah = ringkasanPerPeriode.reduce((a, r) => a + r.jumlahBerubah, 0);
    const jumlahSama = ringkasanPerPeriode.reduce((a, r) => a + r.jumlahSama, 0);
    const jumlahMenimpaManual = ringkasanPerPeriode.reduce((a, r) => a + r.jumlahMenimpaManual, 0);
    const jumlahTerkunci = ringkasanPerPeriode.reduce((a, r) => a + r.terkunci, 0);
    const jumlahDitolak = dilewati.length + jumlahTerkunci;
    const jumlahPeriode = ringkasanPerPeriode.length;
    const labelSumber = semuaFile.length > 1 ? `${semuaFile.length} file` : `"${semuaFile[0].name}"`;
    const sisaDitolak = jumlahDitolak > 0 ? `, ${jumlahDitolak} ditolak` : "";
    const sisaManual = jumlahMenimpaManual > 0 ? ` ${jumlahMenimpaManual} input manual ditimpa file BKN.` : "";

    const umum = {
      ringkasanPerPeriode,
      kelengkapan: kelengkapan.length > 0 ? kelengkapan : undefined,
      sheetDilewati: sheetDilewati.length > 0 ? sheetDilewati : undefined,
      dilewati: dilewati.length > 0 ? kelompokkanAlasan(dilewati) : undefined,
      perluHitungUlang: perluHitungUlang.length > 0 ? perluHitungUlang : undefined,
    };

    // Tidak ada satu baris pun yang diterima (semua ditolak / terkunci).
    if (jumlahBaru + jumlahBerubah + jumlahSama === 0) {
      return {
        error: "Tidak ada baris yang bisa disimpan - semua ditolak atau terkunci, lihat alasannya di bawah.",
        ...umum,
      };
    }
    // Semua baris sama dengan yang tersimpan: bukan kesalahan.
    if (jumlahBaru + jumlahBerubah === 0) {
      return {
        success: `Tidak ada perubahan - ${jumlahSama} baris sama dengan yang tersimpan${sisaDitolak} dari ${labelSumber}.`,
        ...umum,
      };
    }
    return {
      success:
        `${jumlahBaru} baru, ${jumlahBerubah} berubah, ${jumlahSama} sama (tidak ditulis ulang)${sisaDitolak} dari ${labelSumber}` +
        (jumlahPeriode > 1 ? ` - ${jumlahPeriode} periode/sheet sekaligus.` : ".") +
        sisaManual,
      ...umum,
    };
  } catch (err) {
    return { error: pesanGalatUntukLayar("tukin.predikat-kinerja.actions#1", err, "Terjadi kesalahan") };
  }
}
