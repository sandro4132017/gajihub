import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, ambilUserSesiMock, revalidatePathMock, flagLembur } = vi.hoisted(() => {
  const prismaMock: any = {
    pegawai: { count: vi.fn() },
    tukinCalculation: { count: vi.fn(), aggregate: vi.fn() },
    uangMakan: { aggregate: vi.fn(), findMany: vi.fn() },
    uangLembur: { aggregate: vi.fn() },
    pengirimanUnit: { findMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn() },
    verifikasiTabelUnit: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    auditTrail: { create: vi.fn() },
    dokumenTte: { findMany: vi.fn() },
    $transaction: vi.fn(),
  };
  return {
    prismaMock,
    ambilUserSesiMock: vi.fn(),
    revalidatePathMock: vi.fn(),
    flagLembur: { nilai: false },
  };
});

vi.mock("next/cache", () => ({ revalidatePath: revalidatePathMock }));
vi.mock("../../../../lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("../../../../auth/getSessionAccount", () => ({ ambilUserSesi: ambilUserSesiMock }));
// Getter, supaya test bisa menyalakan nominal lembur tanpa mengubah kode sumber.
vi.mock("../../../../lib/format/tampilUangLembur", () => ({
  get TAMPILKAN_NOMINAL_LEMBUR() {
    return flagLembur.nilai;
  },
}));

import {
  kembalikanRekapUnitAction,
  kirimRekapUnitAction,
  setVerifikasiTabelAction,
} from "../actions";
import { TABEL_WAJIB_DIVERIFIKASI } from "../../../../business-logic/pengirimanUnit";

// Semua data di bawah palsu.
const user = (o: Record<string, unknown> = {}) => ({
  id: "u1",
  nip: "000000000000000001", // sensitive-ok
  role: "KASUBAG_TU",
  satuanKerja: "Biro Contoh",
  aktif: true,
  ...o,
});

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.append(k, v);
  return f;
};

const PERIODE = { bulan: "9", tahun: "2026" };
const TUKIN = { ...PERIODE, komponen: "TUKIN" };
const UM = { ...PERIODE, komponen: "UANG_MAKAN" };

const T_TTE = new Date("2026-09-10T03:00:00Z");
const T_HITUNG = new Date("2026-09-09T03:00:00Z");
const T_REKAP = new Date("2026-09-08T03:00:00Z");

/** Baris DokumenTte palsu yang sudah ber-TTE. */
const dokSah = (jenisDokumen: string, o: Record<string, unknown> = {}) => ({
  jenisDokumen,
  status: "TERTANDATANGANI",
  signedAt: T_TTE,
  createdAt: T_TTE,
  ...o,
});

const TTE_WAJIB_SAH = () => [dokSah("SPTJM_TUKIN"), dokSah("SPTJM_UANG_MAKAN")];

/** Baris uang makan palsu; `rekap` = waktu rekap presensi diunggah. */
const barisUm = (rekap: Date = T_REKAP) => ({
  calculatedAt: T_HITUNG,
  pegawai: { rekapPresensi: [{ diunggahPada: rekap }] },
});

function siapKirimLengkap(dokumen: Record<string, unknown>[] = TTE_WAJIB_SAH()) {
  prismaMock.pegawai.count.mockResolvedValue(2);
  prismaMock.tukinCalculation.count.mockResolvedValueOnce(2).mockResolvedValueOnce(0);
  prismaMock.uangMakan.findMany.mockResolvedValue([barisUm(), barisUm()]);
  prismaMock.pengirimanUnit.findMany.mockResolvedValue([]);
  prismaMock.verifikasiTabelUnit.findMany.mockResolvedValue(
    TABEL_WAJIB_DIVERIFIKASI.map((jenisTabel) => ({ jenisTabel })),
  );
  prismaMock.dokumenTte.findMany.mockResolvedValue(dokumen);
}

beforeEach(() => {
  vi.resetAllMocks();
  flagLembur.nilai = false;
  ambilUserSesiMock.mockResolvedValue(user());
  prismaMock.pengirimanUnit.upsert.mockResolvedValue({});
  prismaMock.auditTrail.create.mockResolvedValue({});
  prismaMock.$transaction.mockResolvedValue([]);
});

describe("kirimRekapUnitAction", () => {
  it("menolak tanpa sesi", async () => {
    ambilUserSesiMock.mockResolvedValue(null);
    const r = await kirimRekapUnitAction({}, form({ ...TUKIN, pernyataan: "ya" }));
    expect(r.error).toMatch(/sesi/i);
    expect(prismaMock.pengirimanUnit.upsert).not.toHaveBeenCalled();
  });

  it("menolak role yang bukan Kasubag TU", async () => {
    ambilUserSesiMock.mockResolvedValue(user({ role: "PPABP" }));
    const r = await kirimRekapUnitAction({}, form({ ...TUKIN, pernyataan: "ya" }));
    expect(r.error).toMatch(/tidak berwenang/i);
    expect(prismaMock.pengirimanUnit.upsert).not.toHaveBeenCalled();
  });

  it("menolak komponen kosong atau asing sebelum membaca database", async () => {
    for (const komponen of ["", "GAJI"]) {
      const r = await kirimRekapUnitAction({}, form({ ...PERIODE, komponen, pernyataan: "ya" }));
      expect(r.error).toMatch(/Komponen rekap tidak dikenali/);
    }
    expect(prismaMock.pegawai.count).not.toHaveBeenCalled();
  });

  it("menolak tanpa pernyataan=ya walau semua syarat data terpenuhi", async () => {
    siapKirimLengkap();
    const r = await kirimRekapUnitAction({}, form({ ...TUKIN }));
    expect(r.error).toMatch(/pernyataan/i);
    expect(prismaMock.pengirimanUnit.upsert).not.toHaveBeenCalled();
  });

  it("menolak kirim saat komponen itu sudah terkunci", async () => {
    siapKirimLengkap();
    prismaMock.pengirimanUnit.findMany.mockResolvedValue([{ komponen: "TUKIN", status: "TERKIRIM" }]);
    const r = await kirimRekapUnitAction({}, form({ ...TUKIN, pernyataan: "ya" }));
    expect(r.error).toMatch(/Rekap Tukin periode ini sudah dikirim/);
    expect(prismaMock.pengirimanUnit.upsert).not.toHaveBeenCalled();
  });

  it("Tukin yang terkirim TIDAK menahan kiriman Uang Makan & Lembur", async () => {
    siapKirimLengkap();
    prismaMock.pengirimanUnit.findMany.mockResolvedValue([{ komponen: "TUKIN", status: "TERKIRIM" }]);
    const r = await kirimRekapUnitAction({}, form({ ...UM, pernyataan: "ya" }));
    expect(r.success).toMatch(/Uang Makan & Lembur/);
  });

  it("mengirim bila semua syarat terpenuhi, satuan kerja dari sesi, kunci per komponen", async () => {
    siapKirimLengkap();
    const r = await kirimRekapUnitAction({}, form({ ...TUKIN, pernyataan: "ya", satuanKerja: "Biro Lain" }));
    expect(r.success).toBeTruthy();
    const arg = prismaMock.pengirimanUnit.upsert.mock.calls[0][0];
    expect(arg.create.satuanKerja).toBe("Biro Contoh");
    expect(arg.create.komponen).toBe("TUKIN");
    expect(arg.where).toEqual({
      kunciKomponen: { satuanKerja: "Biro Contoh", periodeBulan: 9, periodeTahun: 2026, komponen: "TUKIN" },
    });
    expect(prismaMock.auditTrail.create.mock.calls[0][0].data.dataSesudah.komponen).toBe("TUKIN");
  });
});

describe("kirimRekapUnitAction - Uang Makan tidak menunggu predikat", () => {
  it("Uang Makan terkirim walau ada Tukin tanpa predikat", async () => {
    siapKirimLengkap();
    prismaMock.tukinCalculation.count.mockReset();
    prismaMock.tukinCalculation.count.mockResolvedValueOnce(0).mockResolvedValueOnce(2);
    const r = await kirimRekapUnitAction({}, form({ ...UM, pernyataan: "ya" }));
    expect(r.success).toBeTruthy();
    expect(prismaMock.pengirimanUnit.upsert.mock.calls[0][0].create.jumlahKalkulasi).toBe(2);
  });

  it("Tukin tanpa predikat tetap ditahan (basi)", async () => {
    siapKirimLengkap();
    prismaMock.tukinCalculation.count.mockReset();
    prismaMock.tukinCalculation.count.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
    const r = await kirimRekapUnitAction({}, form({ ...TUKIN, pernyataan: "ya" }));
    expect(r.error).toMatch(/basi/);
  });

  it("Uang Makan kurang dari jumlah pegawai (mis. golongan tak dikenali) ditahan", async () => {
    siapKirimLengkap();
    prismaMock.uangMakan.findMany.mockResolvedValue([barisUm()]);
    const r = await kirimRekapUnitAction({}, form({ ...UM, pernyataan: "ya" }));
    expect(r.error).toMatch(/1 dari 2 pegawai belum punya hasil kalkulasi Uang Makan & Lembur/);
  });

  it("presensi diunggah ulang SESUDAH uang makan dihitung -> basi, ditahan", async () => {
    siapKirimLengkap();
    prismaMock.uangMakan.findMany.mockResolvedValue([barisUm(), barisUm(new Date("2026-09-09T05:00:00Z"))]);
    const r = await kirimRekapUnitAction({}, form({ ...UM, pernyataan: "ya" }));
    expect(r.error).toMatch(/1 pegawai angkanya sudah basi/);
    expect(prismaMock.pengirimanUnit.upsert).not.toHaveBeenCalled();
  });
});

describe("kirimRekapUnitAction - gerbang TTE SPTJM per komponen", () => {
  const kirim = (komponen: Record<string, string>) =>
    kirimRekapUnitAction({}, form({ ...komponen, pernyataan: "ya" }));

  it("tanpa SPTJM: tiap komponen menagih SPTJM-nya sendiri", async () => {
    siapKirimLengkap([]);
    expect((await kirim(TUKIN)).error).toMatch(/SPTJM Tukin belum ditandatangani/);
    siapKirimLengkap([]);
    const um = await kirim(UM);
    expect(um.error).toMatch(/SPTJM Uang Makan belum ditandatangani/);
    expect(um.error).not.toMatch(/SPTJM Tukin/);
    expect(prismaMock.pengirimanUnit.upsert).not.toHaveBeenCalled();
    expect(prismaMock.auditTrail.create).not.toHaveBeenCalled();
  });

  it("hanya SPTJM Uang Makan: Uang Makan lolos, Tukin ditolak", async () => {
    siapKirimLengkap([dokSah("SPTJM_UANG_MAKAN")]);
    expect((await kirim(UM)).success).toBeTruthy();
    siapKirimLengkap([dokSah("SPTJM_UANG_MAKAN")]);
    expect((await kirim(TUKIN)).error).toMatch(/SPTJM Tukin belum ditandatangani/);
  });

  it("dokumen yang masih DRAFT tidak dihitung sebagai tanda tangan", async () => {
    siapKirimLengkap([dokSah("SPTJM_TUKIN"), dokSah("SPTJM_UANG_MAKAN", { status: "DRAFT", signedAt: null })]);
    const r = await kirim(UM);
    expect(r.error).toMatch(/SPTJM Uang Makan belum ditandatangani/);
    expect(prismaMock.pengirimanUnit.upsert).not.toHaveBeenCalled();
  });

  it("Tukin dihitung ulang SESUDAH SPTJM -> Tukin perlu TTE ulang, Uang Makan tetap lolos", async () => {
    const lewat = { _max: { calculatedAt: new Date(T_TTE.getTime() + 60_000) } };
    siapKirimLengkap();
    prismaMock.tukinCalculation.aggregate.mockResolvedValue(lewat);
    expect((await kirim(TUKIN)).error).toMatch(/SPTJM Tukin perlu ditandatangani ulang/);
    siapKirimLengkap();
    prismaMock.tukinCalculation.aggregate.mockResolvedValue(lewat);
    expect((await kirim(UM)).success).toBeTruthy();
  });

  it("dihitung SEBELUM ditandatangani -> tetap lolos", async () => {
    siapKirimLengkap();
    prismaMock.tukinCalculation.aggregate.mockResolvedValue({
      _max: { calculatedAt: new Date(T_TTE.getTime() - 60_000) },
    });
    expect((await kirim(TUKIN)).success).toBeTruthy();
  });

  it("SPTJM Lembur WAJIB untuk kiriman Uang Makan & Lembur begitu nominal lembur berlaku, tidak untuk Tukin", async () => {
    flagLembur.nilai = true;
    siapKirimLengkap();
    expect((await kirim(UM)).error).toMatch(/SPTJM Uang Lembur belum ditandatangani/);
    siapKirimLengkap();
    expect((await kirim(TUKIN)).success).toBeTruthy();
    siapKirimLengkap([...TTE_WAJIB_SAH(), dokSah("SPTJM_LEMBUR")]);
    expect((await kirim(UM)).success).toBeTruthy();
  });

  it("pengembalian Tukin membuat SPTJM Tukin basi, tapi tidak SPTJM Uang Makan", async () => {
    const kembaliTukin = [
      {
        komponen: "TUKIN",
        status: "DIKEMBALIKAN",
        alasanKembali: "Periksa ulang",
        dikirimPada: T_TTE,
        dikembalikanPada: new Date("2026-09-20T03:00:00Z"),
      },
    ];
    siapKirimLengkap();
    prismaMock.pengirimanUnit.findMany.mockResolvedValue(kembaliTukin);
    expect((await kirim(TUKIN)).error).toMatch(/perlu ditandatangani ulang/);
    siapKirimLengkap();
    prismaMock.pengirimanUnit.findMany.mockResolvedValue(kembaliTukin);
    expect((await kirim(UM)).success).toBeTruthy();
  });

  it("dokumen terbaru per jenis yang menentukan, bukan yang pernah ditandatangani", async () => {
    siapKirimLengkap([
      // draft baru dibuat SESUDAH tanda tangan lama -> yang terbaca draft
      dokSah("SPTJM_TUKIN", { status: "DRAFT", signedAt: null, createdAt: new Date("2026-09-12T00:00:00Z") }),
      dokSah("SPTJM_TUKIN"),
      dokSah("SPTJM_UANG_MAKAN"),
    ]);
    expect((await kirim(TUKIN)).error).toMatch(/SPTJM Tukin belum ditandatangani/);
  });

  it("gagal membaca dokumen TTE = kirim gagal, bukan lolos diam-diam", async () => {
    siapKirimLengkap();
    prismaMock.dokumenTte.findMany.mockRejectedValue(new Error("db mati"));
    await expect(kirim(TUKIN)).rejects.toThrow("db mati");
    expect(prismaMock.pengirimanUnit.upsert).not.toHaveBeenCalled();
  });
});

describe("kembalikanRekapUnitAction", () => {
  const ppabp = () => ambilUserSesiMock.mockResolvedValue(user({ role: "PPABP" }));

  it("menolak role Kasubag TU", async () => {
    const r = await kembalikanRekapUnitAction(
      {},
      form({ ...TUKIN, satuanKerja: "Biro Contoh", alasan: "Angka lembur keliru semua" }),
    );
    expect(r.error).toMatch(/PPABP/);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("menolak komponen asing", async () => {
    ppabp();
    const r = await kembalikanRekapUnitAction(
      {},
      form({ ...PERIODE, komponen: "X", satuanKerja: "Biro Contoh", alasan: "Angka lembur keliru semua" }),
    );
    expect(r.error).toMatch(/Komponen rekap tidak dikenali/);
    expect(prismaMock.pengirimanUnit.findUnique).not.toHaveBeenCalled();
  });

  it("menolak alasan kurang dari 10 karakter", async () => {
    ppabp();
    const r = await kembalikanRekapUnitAction({}, form({ ...TUKIN, satuanKerja: "Biro Contoh", alasan: "salah" }));
    expect(r.error).toMatch(/minimal 10/i);
    expect(prismaMock.pengirimanUnit.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("mengembalikan HANYA komponen itu, dan hanya mereset centang tabel milik komponen itu", async () => {
    ppabp();
    prismaMock.pengirimanUnit.findUnique.mockResolvedValue({ komponen: "UANG_MAKAN", status: "TERKIRIM" });
    const r = await kembalikanRekapUnitAction(
      {},
      form({ ...UM, satuanKerja: "Biro Contoh", alasan: "Jumlah hari WFO keliru" }),
    );
    expect(r.success).toMatch(/Uang Makan & Lembur/);
    expect(prismaMock.pengirimanUnit.findUnique.mock.calls[0][0].where).toEqual({
      kunciKomponen: { satuanKerja: "Biro Contoh", periodeBulan: 9, periodeTahun: 2026, komponen: "UANG_MAKAN" },
    });
    expect(prismaMock.verifikasiTabelUnit.deleteMany.mock.calls[0][0].where.jenisTabel).toEqual({
      in: ["UANG_MAKAN", "UANG_LEMBUR"],
    });
  });
});

describe("setVerifikasiTabelAction", () => {
  it("menolak mengubah centang tabel yang komponennya sudah terkunci", async () => {
    prismaMock.pengirimanUnit.findMany.mockResolvedValue([{ komponen: "TUKIN", status: "TERKIRIM" }]);
    const r = await setVerifikasiTabelAction({}, form({ ...PERIODE, jenisTabel: "TUKIN", centang: "ya" }));
    expect(r.error).toMatch(/terkunci/i);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("centang tabel Uang Makan tetap boleh walau Tukin sudah terkunci", async () => {
    prismaMock.pengirimanUnit.findMany.mockResolvedValue([{ komponen: "TUKIN", status: "TERKIRIM" }]);
    prismaMock.verifikasiTabelUnit.findUnique.mockResolvedValue(null);
    const r = await setVerifikasiTabelAction({}, form({ ...PERIODE, jenisTabel: "UANG_MAKAN", centang: "ya" }));
    expect(r.error).toBeUndefined();
    expect(prismaMock.$transaction).toHaveBeenCalled();
  });

  it("menolak jenis tabel yang tidak dikenal", async () => {
    const r = await setVerifikasiTabelAction({}, form({ ...PERIODE, jenisTabel: "ASING", centang: "ya" }));
    expect(r.error).toMatch(/tidak dikenali/i);
  });
});
