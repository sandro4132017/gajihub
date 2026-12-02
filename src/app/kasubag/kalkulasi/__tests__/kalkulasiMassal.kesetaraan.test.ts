import { describe, it, expect, vi, beforeEach } from "vitest";

// KESETARAAN HASIL kalkulasi massal. Test ini merekam SELURUH isi yang
// disimpan (upsert Tukin, Uang Makan, Uang Lembur) dan ringkasan yang
// dikembalikan, untuk satu unit berisi pegawai dengan keadaan beragam.
// Snapshot-nya dibuat dengan versi lama (query per pegawai) dan menjadi
// patokan versi yang memuat data sekaligus: angka yang tersimpan TIDAK boleh
// bergeser satu rupiah pun karena optimasi.
//
// Mock-nya sengaja melayani DUA bentuk query (findUnique per pegawai dan
// findMany per unit) dari data yang sama. Semua data di bawah palsu.

const m = vi.hoisted(() => ({
  getSessionAccount: vi.fn(),
  ambilUserSesi: vi.fn(),
  tulis: [] as { tabel: string; arg: unknown }[],
  transaksi: vi.fn(),
}));

type Baris = Record<string, unknown> & { pegawaiId: string };

const data = vi.hoisted(() => ({
  pegawai: [] as Record<string, unknown>[],
  predikat: [] as Baris[],
  rekap: [] as Baris[],
  presensi: [] as Baris[],
  sk: [] as Baris[],
}));

type WhereUji = {
  pegawaiId?: string | { in: string[] };
  periodeBulan?: number;
  periodeTahun?: number;
  tanggal?: { gte: Date; lt: Date };
};

/** Saringan mock meniru `where` SUNGGUHAN (id, periode, rentang tanggal) - baris pengecoh di luar periode harus tersaring. */
function cocok(where: WhereUji, r: Baris) {
  const w = where.pegawaiId;
  if (w !== undefined && (typeof w === "string" ? w !== r.pegawaiId : !w.in.includes(r.pegawaiId))) return false;
  if (where.periodeBulan !== undefined && r.periodeBulan !== where.periodeBulan) return false;
  if (where.periodeTahun !== undefined && r.periodeTahun !== where.periodeTahun) return false;
  if (where.tanggal) {
    const t = (r.tanggal as Date).getTime();
    if (t < where.tanggal.gte.getTime() || t >= where.tanggal.lt.getTime()) return false;
  }
  return true;
}

/**
 * Upsert palsu yang MALAS seperti PrismaPromise: baru tercatat kalau
 * dijalankan lewat $transaction. Kalau kode lupa memanggil transaksi, tidak
 * ada yang tercatat - sama dengan Prisma sungguhan.
 */
function rekamTulis(tabel: string) {
  return vi.fn((arg: { where: unknown; create: Record<string, unknown>; update: Record<string, unknown> }) => ({
    jalankan: () => {
      // calculatedAt = jam saat ini; tidak ikut dibandingkan.
      const { calculatedAt: _abaikan, ...update } = arg.update;
      m.tulis.push({ tabel, arg: { where: arg.where, create: arg.create, update } });
    },
  }));
}

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/auth/getSessionAccount", () => ({
  getSessionAccount: m.getSessionAccount,
  ambilUserSesi: m.ambilUserSesi,
}));
vi.mock("@/lib/prisma", () => {
  const dariKunci = (tabel: Baris[]) =>
    vi.fn(async ({ where }: { where: Record<string, WhereUji> }) => {
      const k = Object.values(where)[0];
      return tabel.find((r) => cocok(k, r)) ?? null;
    });
  const dariDaftar = (tabel: Baris[]) =>
    vi.fn(async ({ where }: { where: WhereUji }) => tabel.filter((r) => cocok(where, r)));
  m.transaksi.mockImplementation(async (ops: { jalankan: () => void }[]) => ops.map((o) => o.jalankan()));
  const transaksi = m.transaksi;
  return {
    prisma: {
      pengirimanUnit: { findMany: vi.fn(async () => []) },
      pegawai: { findMany: vi.fn(async () => data.pegawai) },
      predikatKinerja: { findMany: dariDaftar(data.predikat), findUnique: dariKunci(data.predikat) },
      skHukumanDisiplin: { findMany: vi.fn(async () => data.sk) },
      rekapPresensiPeriode: { findMany: dariDaftar(data.rekap), findUnique: dariKunci(data.rekap) },
      presensiHarian: { findMany: dariDaftar(data.presensi) },
      tukinCalculation: { upsert: rekamTulis("tukin") },
      uangMakan: { upsert: rekamTulis("uangMakan") },
      uangLembur: { upsert: rekamTulis("uangLembur") },
      auditTrail: { create: vi.fn(async () => ({})) },
      $transaction: transaksi,
    },
  };
});

import { kalkulasiMassalTukinUangMakanAction } from "../actions";

const SATKER = "Biro Uji Kesetaraan";

function pegawai(id: string, o: Record<string, unknown> = {}) {
  return {
    id,
    nip: `1990010120150110${id.padStart(2, "0")}`, // sensitive-ok
    nama: `Pegawai ${id}`,
    satuanKerja: SATKER,
    statusPegawai: "AKTIF",
    kelasJabatan: 7,
    golongan: "III/a",
    ...o,
  };
}

const REKAP = {
  periodeBulan: 11,
  periodeTahun: 2026,
  jumlahHariAlpha: 0,
  jumlahTidakPresensi: 0,
  totalMenitTerlambat: 0,
  totalMenitPulangCepat: 0,
  totalMenitMeninggalkanKantor: 0,
  jumlahHariTugasBelajar: 0,
  jenisCutiAktif: null,
  bulanCutiKeberapa: null,
  jumlahHariCuti: 0,
  jumlahTidakIkutUpacara: 0,
  jumlahHariWfo: 20,
  jumlahHariWfhWfa: 0,
  jumlahHariHadir: 20,
  jumlahHariKerja: 21,
  totalJamLembur: 0,
  totalJamLemburHariLibur: 0,
  jumlahHariLemburHariKerja: 0,
  jumlahHariMakanLembur: 0,
  jumlahHariMakanLemburHariLibur: 0,
};

function harian(pegawaiId: string, hari: number, status: string, o: Record<string, unknown> = {}) {
  return {
    pegawaiId,
    tanggal: new Date(2026, 10, hari),
    statusKehadiran: status,
    menitTerlambat: 0,
    menitPulangCepat: 0,
    menitMeninggalkanKantor: 0,
    tidakIkutUpacara: false,
    ...o,
  };
}

function isiData() {
  data.pegawai.length = 0;
  data.predikat.length = 0;
  data.rekap.length = 0;
  data.presensi.length = 0;
  data.sk.length = 0;

  data.pegawai.push(
    pegawai("1"), // rekap normal, predikat baik
    pegawai("2", { kelasJabatan: 9, golongan: "IV/b" }), // terlambat + alpha
    pegawai("3"), // tanpa rekap: dari presensi harian
    pegawai("4"), // tanpa data presensi sama sekali
    pegawai("5", { kelasJabatan: null }), // kelas jabatan kosong
    pegawai("6", { golongan: "XYZ" }), // golongan tak dikenali
    pegawai("7"), // lembur
    pegawai("8"), // cuti + tugas belajar
    pegawai("9"), // tanpa predikat
    pegawai("10", { kelasJabatan: 17 }), // JPT, potongan kehadiran dikecualikan
    pegawai("11", { golongan: "IX" }), // PPPK
    pegawai("12", { kelasJabatan: 8 }) // hukuman disiplin turun kelas
  );

  for (const id of ["1", "2", "3", "4", "5", "6", "7", "8", "10", "11", "12"]) {
    data.predikat.push({ pegawaiId: id, periodeBulan: 11, periodeTahun: 2026, nilaiAngka: id === "2" ? 70 : 100, predikat: "BAIK" });
  }
  // PENGECOH periode lain - wajib tersaring oleh where kode yang diuji.
  data.predikat.push({ pegawaiId: "9", periodeBulan: 10, periodeTahun: 2026, nilaiAngka: 50, predikat: "CUKUP" });

  data.rekap.push(
    // PENGECOH: rekap bulan lain untuk pegawai 3 (yang bulan ini dari presensi harian).
    { pegawaiId: "3", ...REKAP, periodeBulan: 10, periodeTahun: 2026, jumlahHariAlpha: 9 },
    { pegawaiId: "1", ...REKAP },
    { pegawaiId: "2", ...REKAP, jumlahHariAlpha: 2, totalMenitTerlambat: 95, jumlahHariWfo: 17, jumlahHariHadir: 17 },
    { pegawaiId: "5", ...REKAP },
    { pegawaiId: "6", ...REKAP },
    {
      pegawaiId: "7",
      ...REKAP,
      totalJamLembur: 9,
      totalJamLemburHariLibur: 4,
      jumlahHariLemburHariKerja: 3,
      jumlahHariMakanLembur: 2,
      jumlahHariMakanLemburHariLibur: 1,
    },
    {
      pegawaiId: "8",
      ...REKAP,
      jenisCutiAktif: "CUTI_BESAR",
      bulanCutiKeberapa: 1,
      jumlahHariCuti: 10,
      jumlahHariTugasBelajar: 3,
      jumlahHariWfo: 8,
    },
    { pegawaiId: "9", ...REKAP },
    { pegawaiId: "10", ...REKAP, jumlahHariAlpha: 3, totalMenitTerlambat: 200 },
    { pegawaiId: "11", ...REKAP, jumlahHariWfhWfa: 4, jumlahHariWfo: 16 },
    { pegawaiId: "12", ...REKAP }
  );

  for (let h = 2; h <= 6; h++) data.presensi.push(harian("3", h, "HADIR"));
  data.presensi.push(
    // PENGECOH: presensi di luar November.
    { ...harian("3", 31, "ALPHA"), tanggal: new Date(2026, 9, 31) },
    { ...harian("3", 1, "ALPHA"), tanggal: new Date(2026, 11, 1) },
    harian("3", 9, "TERLAMBAT", { menitTerlambat: 40 }),
    harian("3", 10, "WFH"),
    harian("3", 11, "ALPHA"),
    harian("3", 12, "TIDAK_PRESENSI", { tidakIkutUpacara: true }),
    harian("3", 13, "DIKLAT")
  );

  data.sk.push({
    pegawaiId: "12",
    status: "DISETUJUI",
    nomorSk: "SK-UJI/2026",
    kelasJabatanSelamaHukuman: 6,
    periodeMulaiBulan: 1,
    periodeMulaiTahun: 2026,
    periodeSelesaiBulan: 12,
    periodeSelesaiTahun: 2027,
    skBelumTerbit: false,
  });
}

function form(o: Record<string, string> = {}) {
  const fd = new FormData();
  fd.set("satuanKerja", SATKER);
  fd.set("periodeBulan", "11");
  fd.set("periodeTahun", "2026");
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  m.tulis.length = 0;
  isiData();
  m.getSessionAccount.mockResolvedValue({ nip: "x", role: "KASUBAG_TU", satuanKerja: SATKER });
  m.ambilUserSesi.mockResolvedValue({ id: "u", nip: "x", role: "KASUBAG_TU", satuanKerja: SATKER, aktif: true });
});

/** Urutan tulis diabaikan (versi baru boleh menulis per batch); isinya tidak. */
function tulisanTerurut() {
  return [...m.tulis]
    .map((t) => JSON.stringify(t))
    .sort();
}

describe("kesetaraan hasil kalkulasi massal", () => {
  it("semua komponen, lanjut tanpa predikat lengkap", async () => {
    const res = await kalkulasiMassalTukinUangMakanAction({}, form({ lanjutkanTanpaLengkap: "1" }));
    expect({ res, tulis: tulisanTerurut() }).toMatchSnapshot();
    // Seluruh tulisan lewat SATU transaksi.
    expect(m.transaksi).toHaveBeenCalledTimes(1);
    expect((m.transaksi.mock.calls[0][0] as unknown[]).length).toBe(m.tulis.length);
  });

  it("transaksi gagal: tidak ada yang tersimpan, tidak ada ringkasan/sukses, tidak diaudit", async () => {
    m.transaksi.mockRejectedValueOnce(new Error("koneksi putus"));
    const res = await kalkulasiMassalTukinUangMakanAction({}, form({ lanjutkanTanpaLengkap: "1" }));
    expect(res.error).toBeDefined();
    expect(res.ringkasan).toBeUndefined();
    expect(res.success).toBeUndefined();
    expect(m.tulis).toHaveLength(0);
    const { prisma } = await import("@/lib/prisma");
    expect(prisma.auditTrail.create).not.toHaveBeenCalled();
  });

  it("hanya Uang Makan & Lembur", async () => {
    const res = await kalkulasiMassalTukinUangMakanAction({}, form({ komponen: "UANG_MAKAN" }));
    expect({ res, tulis: tulisanTerurut() }).toMatchSnapshot();
  });

  it("hanya Tukin, lanjut tanpa predikat lengkap", async () => {
    const res = await kalkulasiMassalTukinUangMakanAction(
      {},
      form({ komponen: "TUKIN", lanjutkanTanpaLengkap: "1" })
    );
    expect({ res, tulis: tulisanTerurut() }).toMatchSnapshot();
  });

  it("semua komponen TANPA persetujuan: Tukin ditahan, uang makan jalan", async () => {
    const res = await kalkulasiMassalTukinUangMakanAction({}, form());
    expect({ res, tulis: tulisanTerurut() }).toMatchSnapshot();
  });
});
