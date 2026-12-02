import { describe, expect, it } from "vitest";
import { bolehUbahPerintah, rencanaUbahAnggota, validasiAlasan } from "../perintahLembur";

// Ubah & batal perintah lembur (keputusan user 2026-12-01). Data palsu.

// 2026-12-01 pukul 10.00 WIB = 03.00 UTC.
const PUKUL_10 = new Date("2026-12-01T03:00:00.000Z");
const TEPAT_15 = new Date("2026-12-01T08:00:00.000Z");
const LEWAT_15 = new Date("2026-12-01T08:00:00.001Z");

describe("bolehUbahPerintah", () => {
  it("hanya perintah HARI INI, sampai 15:00:00.000 WIB inklusif", () => {
    expect(bolehUbahPerintah("2026-12-01", PUKUL_10).boleh).toBe(true);
    expect(bolehUbahPerintah("2026-12-01", TEPAT_15).boleh).toBe(true);
    expect(bolehUbahPerintah("2026-12-01", LEWAT_15).alasan).toMatch(/sampai pukul 15.00 WIB/);
  });

  it("perintah tanggal lain (besok atau kemarin) tidak bisa diubah", () => {
    expect(bolehUbahPerintah("2026-12-02", PUKUL_10).alasan).toMatch(/Hanya perintah lembur hari ini/);
    expect(bolehUbahPerintah("2026-11-30", PUKUL_10).boleh).toBe(false);
  });
});

describe("validasiAlasan", () => {
  it("wajib untuk batal, opsional untuk ubah; spasi saja = kosong; batas panjang", () => {
    expect(validasiAlasan("", true)).toMatch(/wajib/);
    expect(validasiAlasan("   ", true)).toMatch(/wajib/);
    expect(validasiAlasan("", false)).toBeNull();
    expect(validasiAlasan("Rapat dibatalkan", true)).toBeNull();
    expect(validasiAlasan("x".repeat(501), false)).toMatch(/maksimal 500/);
  });
});

describe("rencanaUbahAnggota", () => {
  const lama = [
    { id: "b1", pegawaiId: "p1", jam: 2, aktif: true },
    { id: "b2", pegawaiId: "p2", jam: 3, aktif: true },
    { id: "b3", pegawaiId: "p3", jam: 1, aktif: false }, // pernah dikeluarkan
  ];

  it("keluarkan, tambah baru, aktifkan ulang, ganti jam", () => {
    const r = rencanaUbahAnggota(lama, [
      { pegawaiId: "p2", jam: 4 },
      { pegawaiId: "p3", jam: 2 },
      { pegawaiId: "p4", jam: 1 },
    ]);
    expect(r.nonaktifkan).toEqual(["b1"]);
    expect(r.ubahJam).toEqual([{ id: "b2", jam: 4 }]);
    expect(r.aktifkanUlang).toEqual([{ id: "b3", pegawaiId: "p3", jam: 2 }]);
    expect(r.buatBaru).toEqual([{ pegawaiId: "p4", jam: 1 }]);
    expect([...r.pegawaiMasuk].sort()).toEqual(["p3", "p4"]);
    expect(r.adaPerubahan).toBe(true);
  });

  it("tanpa perubahan dan urutan tidak berpengaruh", () => {
    const r = rencanaUbahAnggota(lama, [
      { pegawaiId: "p2", jam: 3 },
      { pegawaiId: "p1", jam: 2 },
    ]);
    expect(r.adaPerubahan).toBe(false);
    expect(r.pegawaiMasuk).toEqual([]);
  });
});
