import { describe, it, expect, vi, beforeEach } from "vitest";

// Kalkulasi massal per komponen (keputusan user 2026-12-01): predikat kinerja
// hanya menahan Tukin. Uang makan & lembur dihitung tanpa menunggunya.
// Semua data di bawah palsu.

const m = vi.hoisted(() => ({
  getSessionAccount: vi.fn(),
  ambilUserSesi: vi.fn(),
  pengirimanFind: vi.fn(),
  pegawaiFindMany: vi.fn(),
  predikatFindMany: vi.fn(),
  predikatFindUnique: vi.fn(),
  skFindMany: vi.fn(),
  rekapFindUnique: vi.fn(),
  presensiFindMany: vi.fn(),
  tukinUpsert: vi.fn(),
  umUpsert: vi.fn(),
  lemburUpsert: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/auth/getSessionAccount", () => ({
  getSessionAccount: m.getSessionAccount,
  ambilUserSesi: m.ambilUserSesi,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    pengirimanUnit: { findMany: m.pengirimanFind },
    pegawai: { findMany: m.pegawaiFindMany },
    predikatKinerja: { findMany: m.predikatFindMany, findUnique: m.predikatFindUnique },
    skHukumanDisiplin: { findMany: m.skFindMany },
    // Rekap kini dimuat SEKALIGUS per unit (findMany); mock-nya meneruskan ke
    // rekapFindUnique per pegawai supaya tiap test tetap bisa mengatur isinya.
    rekapPresensiPeriode: {
      findUnique: m.rekapFindUnique,
      findMany: async ({ where }: { where: { pegawaiId: { in: string[] } } }) =>
        (
          await Promise.all(
            where.pegawaiId.in.map(async (pegawaiId) => {
              const r = await m.rekapFindUnique({ where: { pegawaiId_periodeBulan_periodeTahun: { pegawaiId } } });
              return r ? { ...r, pegawaiId } : null;
            })
          )
        ).filter(Boolean),
    },
    presensiHarian: { findMany: m.presensiFindMany },
    tukinCalculation: { upsert: m.tukinUpsert },
    uangMakan: { upsert: m.umUpsert },
    uangLembur: { upsert: m.lemburUpsert },
    auditTrail: { create: m.auditCreate },
    // Tulisan kalkulasi dijalankan dalam satu transaksi berisi upsert.
    $transaction: async (ops: unknown[]) => Promise.all(ops),
  },
}));

import { kalkulasiMassalTukinUangMakanAction } from "../actions";

const SATKER = "Biro Uji Coba";

function pegawai(id: string, o: Partial<{ kelasJabatan: number | null; golongan: string | null }> = {}) {
  return {
    id,
    nip: `19900101201501100${id.slice(-1)}`, // sensitive-ok
    nama: `Pegawai ${id}`,
    satuanKerja: SATKER,
    statusPegawai: "AKTIF",
    kelasJabatan: "kelasJabatan" in o ? o.kelasJabatan : 7,
    golongan: "golongan" in o ? o.golongan : "III/a",
  };
}

const REKAP = {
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
  jumlahHariKerja: 20,
  totalJamLembur: 0,
  totalJamLemburHariLibur: 0,
};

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
  m.getSessionAccount.mockResolvedValue({ nip: "x", role: "KASUBAG_TU", satuanKerja: SATKER });
  m.ambilUserSesi.mockResolvedValue({ id: "u", nip: "x", role: "KASUBAG_TU", satuanKerja: SATKER, aktif: true });
  m.pengirimanFind.mockResolvedValue([]);
  m.skFindMany.mockResolvedValue([]);
  m.rekapFindUnique.mockResolvedValue(REKAP);
  m.presensiFindMany.mockResolvedValue([]);
  // p1 punya predikat, p2 belum.
  m.pegawaiFindMany.mockResolvedValue([pegawai("p1"), pegawai("p2")]);
  m.predikatFindMany.mockResolvedValue([{ pegawaiId: "p1", nilaiAngka: 100 }]);
  m.predikatFindUnique.mockImplementation(async ({ where }: { where: { pegawaiId_periodeBulan_periodeTahun: { pegawaiId: string } } }) =>
    where.pegawaiId_periodeBulan_periodeTahun.pegawaiId === "p1" ? { nilaiAngka: 100 } : null
  );
});

describe("kalkulasi massal per komponen", () => {
  it("UANG_MAKAN: dihitung untuk semua pegawai walau predikat belum lengkap, Tukin tidak disentuh", async () => {
    const res = await kalkulasiMassalTukinUangMakanAction({}, form({ komponen: "UANG_MAKAN" }));
    expect(res.error).toBeUndefined();
    expect(m.umUpsert).toHaveBeenCalledTimes(2);
    expect(m.tukinUpsert).not.toHaveBeenCalled();
    expect(m.predikatFindUnique).not.toHaveBeenCalled();
    expect(res.ringkasan?.dihitungUangMakan).toBe(2);
    expect(res.ringkasan?.dihitungTukin).toBe(0);
  });

  it("TUKIN tanpa centang: ditolak karena predikat belum lengkap, uang makan tidak disentuh", async () => {
    const res = await kalkulasiMassalTukinUangMakanAction({}, form({ komponen: "TUKIN" }));
    expect(res.error).toMatch(/belum punya predikat/);
    expect(m.tukinUpsert).not.toHaveBeenCalled();
    expect(m.umUpsert).not.toHaveBeenCalled();
  });

  it("TUKIN dengan centang: hanya yang punya predikat, uang makan tidak disentuh, keputusan diaudit", async () => {
    const res = await kalkulasiMassalTukinUangMakanAction({}, form({ komponen: "TUKIN", lanjutkanTanpaLengkap: "1" }));
    expect(res.error).toBeUndefined();
    expect(m.tukinUpsert).toHaveBeenCalledTimes(1);
    expect(m.umUpsert).not.toHaveBeenCalled();
    expect(res.ringkasan?.dilewatiPredikat).toBe(1);
    expect(m.auditCreate).toHaveBeenCalledTimes(1);
  });

  it("kosong (keduanya) tanpa centang: uang makan jalan, Tukin tidak dihitung sama sekali + peringatan", async () => {
    const res = await kalkulasiMassalTukinUangMakanAction({}, form());
    expect(m.umUpsert).toHaveBeenCalledTimes(2);
    expect(m.tukinUpsert).not.toHaveBeenCalled();
    expect(res.peringatan).toMatch(/Tukin BELUM dihitung/);
    expect(m.auditCreate).not.toHaveBeenCalled();
  });

  it("kelas jabatan kosong: hanya Tukin yang dilewati, uang makan tetap dihitung", async () => {
    m.pegawaiFindMany.mockResolvedValue([pegawai("p1", { kelasJabatan: null })]);
    m.predikatFindMany.mockResolvedValue([{ pegawaiId: "p1", nilaiAngka: 100 }]);
    const res = await kalkulasiMassalTukinUangMakanAction({}, form());
    expect(m.tukinUpsert).not.toHaveBeenCalled();
    expect(m.umUpsert).toHaveBeenCalledTimes(1);
    expect(res.ringkasan?.detailSebagian.join(" ")).toMatch(/kelas jabatan tidak diketahui/);
  });

  it("golongan tak dikenali: uang makan dilewati dan dilaporkan, bukan hilang diam-diam", async () => {
    m.pegawaiFindMany.mockResolvedValue([pegawai("p1", { golongan: "ZZ" })]);
    const res = await kalkulasiMassalTukinUangMakanAction({}, form({ komponen: "UANG_MAKAN" }));
    expect(m.umUpsert).not.toHaveBeenCalled();
    expect(res.ringkasan?.detailDilewati.join(" ")).toMatch(/golongan "ZZ" tidak dikenali/);
    expect(res.peringatan).toBeDefined();
  });

  it("uang lembur ikut komponen UANG_MAKAN bila rekap memuat jam lembur", async () => {
    m.pegawaiFindMany.mockResolvedValue([pegawai("p1")]);
    m.rekapFindUnique.mockResolvedValue({ ...REKAP, totalJamLembur: 3, jumlahHariLemburHariKerja: 1, jumlahHariMakanLembur: 1 });
    const res = await kalkulasiMassalTukinUangMakanAction({}, form({ komponen: "UANG_MAKAN" }));
    expect(m.lemburUpsert).toHaveBeenCalledTimes(1);
    expect(res.ringkasan?.dihitungLembur).toBe(1);
    const tukinSaja = await kalkulasiMassalTukinUangMakanAction({}, form({ komponen: "TUKIN" }));
    expect(tukinSaja.ringkasan?.dihitungLembur).toBe(0);
    expect(m.lemburUpsert).toHaveBeenCalledTimes(1);
  });

  it("komponen asing ditolak", async () => {
    const res = await kalkulasiMassalTukinUangMakanAction({}, form({ komponen: "GAJI" }));
    expect(res.error).toMatch(/tidak dikenali/);
    expect(m.pegawaiFindMany).not.toHaveBeenCalled();
  });
});
