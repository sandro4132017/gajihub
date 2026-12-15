import { describe, expect, it } from "vitest";
import { hitungKomponenKehadiran, hitungTukin, type RekapKehadiran } from "./03-tukin";

const BERSIH: RekapKehadiran = {
  hariTanpaKeterangan: 0,
  kejadianTidakPresensi: 0,
  menitTerlambat: 0,
  menitPulangCepat: 0,
};

describe("Soal 3a - hitungKomponenKehadiran", () => {
  it("tanpa pelanggaran: komponen kehadiran = 30% Tukin pokok", () => {
    const k = hitungKomponenKehadiran(5_000_000, BERSIH);
    expect(k.bobotKehadiran).toBeCloseTo(1_500_000);
    expect(k.potonganPersen).toBeCloseTo(0);
    expect(k.potonganRupiah).toBeCloseTo(0);
    expect(k.komponenKehadiran).toBeCloseTo(1_500_000);
  });

  it("menjumlahkan semua jenis potongan Pasal 13", () => {
    // 1 hari x 3% + 2 kejadian x 1% + (30 + 15) menit x 0,01% = 5,45%
    const k = hitungKomponenKehadiran(5_000_000, {
      hariTanpaKeterangan: 1,
      kejadianTidakPresensi: 2,
      menitTerlambat: 30,
      menitPulangCepat: 15,
    });
    expect(k.potonganPersen).toBeCloseTo(5.45);
    expect(k.potonganRupiah).toBeCloseTo(81_750);
    expect(k.komponenKehadiran).toBeCloseTo(1_418_250);
  });

  it("lupa presensi dihitung per KEJADIAN, bukan per hari", () => {
    const k = hitungKomponenKehadiran(1_000_000, { ...BERSIH, kejadianTidakPresensi: 4 });
    expect(k.potonganPersen).toBeCloseTo(4);
    expect(k.potonganRupiah).toBeCloseTo(12_000);
  });

  it("potongan lebih dari 100% membuat komponen kehadiran 0, tidak negatif", () => {
    const k = hitungKomponenKehadiran(5_000_000, { ...BERSIH, hariTanpaKeterangan: 40 });
    expect(k.potonganPersen).toBeCloseTo(120);
    expect(k.potonganRupiah).toBeCloseTo(1_800_000);
    expect(k.komponenKehadiran).toBe(0);
  });

  it("angka negatif ditolak", () => {
    expect(() => hitungKomponenKehadiran(-1, BERSIH)).toThrow();
    expect(() => hitungKomponenKehadiran(5_000_000, { ...BERSIH, menitTerlambat: -5 })).toThrow();
  });
});

describe("Soal 3b - hitungTukin", () => {
  it("predikat BAIK dengan potongan kehadiran", () => {
    const total = hitungTukin(
      5_000_000,
      { hariTanpaKeterangan: 1, kejadianTidakPresensi: 2, menitTerlambat: 30, menitPulangCepat: 15 },
      "BAIK",
    );
    // 1.418.250 (kehadiran) + 3.500.000 (kinerja 100%)
    expect(total).toBeCloseTo(4_918_250);
  });

  it("predikat PERLU_PERBAIKAN memotong komponen kinerja jadi 85%", () => {
    // 1.500.000 + 3.500.000 x 85%
    expect(hitungTukin(5_000_000, BERSIH, "PERLU_PERBAIKAN")).toBeCloseTo(4_475_000);
  });

  it("SANGAT_BAIK dan BAIK sama-sama 100%", () => {
    expect(hitungTukin(4_000_000, BERSIH, "SANGAT_BAIK")).toBeCloseTo(4_000_000);
    expect(hitungTukin(4_000_000, BERSIH, "BAIK")).toBeCloseTo(4_000_000);
  });

  it("KURANG dan SANGAT_KURANG sama-sama 60%", () => {
    // 1.200.000 + 2.800.000 x 60%
    expect(hitungTukin(4_000_000, BERSIH, "KURANG")).toBeCloseTo(2_880_000);
    expect(hitungTukin(4_000_000, BERSIH, "SANGAT_KURANG")).toBeCloseTo(2_880_000);
  });
});
