import { describe, expect, it, vi } from "vitest";
import { kunciSatkerPeriode, satkerPeriodeTerkunci } from "../kunciKirimDb";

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
