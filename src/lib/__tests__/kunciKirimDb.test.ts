import { describe, expect, it, vi } from "vitest";
import {
  alasanPresensiTerkunci,
  komponenTerkirimPerSatker,
  kunciSatkerPeriode,
  satkerPeriodeTerkunci,
} from "../kunciKirimDb";

// Kunci kiriman untuk jalur tulis massal (keputusan user 2026-12-01). Data palsu.
const db = (baris: { satuanKerja: string; periodeBulan: number; periodeTahun: number }[]) => ({
  pengirimanUnit: { findMany: vi.fn().mockResolvedValue(baris) },
});

describe("satkerPeriodeTerkunci", () => {
  it("TUKIN hanya membaca kiriman Tukin; APA_PUN tanpa filter komponen", async () => {
    const d = db([{ satuanKerja: "Biro A", periodeBulan: 9, periodeTahun: 2026 }]);
    const hasil = await satkerPeriodeTerkunci(d as never, [{ bulan: 9, tahun: 2026 }], "TUKIN");
    expect(hasil.has(kunciSatkerPeriode("Biro A", 9, 2026))).toBe(true);
    expect(d.pengirimanUnit.findMany.mock.calls[0][0].where).toMatchObject({ status: "TERKIRIM", komponen: "TUKIN" });

    const d2 = db([]);
    await satkerPeriodeTerkunci(d2 as never, [{ bulan: 9, tahun: 2026 }], "APA_PUN");
    expect(d2.pengirimanUnit.findMany.mock.calls[0][0].where.komponen).toBeUndefined();
  });

  it("periode diunikkan; tanpa periode tidak menyentuh database", async () => {
    const d = db([]);
    await satkerPeriodeTerkunci(d as never, [{ bulan: 9, tahun: 2026 }, { bulan: 9, tahun: 2026 }], "TUKIN");
    expect(d.pengirimanUnit.findMany.mock.calls[0][0].where.OR).toHaveLength(1);
    const kosong = db([]);
    expect((await satkerPeriodeTerkunci(kosong as never, [], "TUKIN")).size).toBe(0);
    expect(kosong.pengirimanUnit.findMany).not.toHaveBeenCalled();
  });
});

describe("komponenTerkirimPerSatker + alasanPresensiTerkunci", () => {
  it("menyebut komponen yang masih terkirim, urutan tetap", async () => {
    const d = {
      pengirimanUnit: {
        findMany: vi.fn().mockResolvedValue([
          { satuanKerja: "Biro A", periodeBulan: 11, periodeTahun: 2026, komponen: "TUKIN" },
          { satuanKerja: "Biro A", periodeBulan: 11, periodeTahun: 2026, komponen: "UANG_MAKAN" },
          { satuanKerja: "Biro B", periodeBulan: 11, periodeTahun: 2026, komponen: "UANG_MAKAN" },
        ]),
      },
    };
    const peta = await komponenTerkirimPerSatker(d as never, [{ bulan: 11, tahun: 2026 }]);
    expect(peta.get(kunciSatkerPeriode("Biro A", 11, 2026))).toEqual(["UANG_MAKAN", "TUKIN"]);
    expect(peta.get(kunciSatkerPeriode("Biro B", 11, 2026))).toEqual(["UANG_MAKAN"]);
    expect(peta.has(kunciSatkerPeriode("Biro C", 11, 2026))).toBe(false);
    expect(d.pengirimanUnit.findMany.mock.calls[0][0].where).toMatchObject({ status: "TERKIRIM" });
  });

  it("alasan menyebut nama komponen", () => {
    expect(alasanPresensiTerkunci(["UANG_MAKAN"])).toContain("rekap Uang Makan & Lembur");
    expect(alasanPresensiTerkunci(["UANG_MAKAN", "TUKIN"])).toContain("keduanya");
  });
});
