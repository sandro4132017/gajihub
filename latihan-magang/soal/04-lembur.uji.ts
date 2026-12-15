import { describe, expect, it } from "vitest";
import { jamLemburDibayar, rekapLembur, type HariLembur } from "./04-lembur";

const dasar: HariLembur = {
  tanggal: "2026-12-01",
  hariLibur: false,
  statusKehadiran: "WFO",
  jamPerintah: 3,
  jamNyata: 3,
  laporan: "DISETUJUI",
};
const hari = (ubah: Partial<HariLembur>): HariLembur => ({ ...dasar, ...ubah });

describe("Soal 4a - jamLemburDibayar", () => {
  it("perintah, WFO, dan laporan disetujui: dibayar penuh", () => {
    expect(jamLemburDibayar(dasar)).toEqual({ jam: 3, alasan: null });
  });

  it("jam nyata melebihi perintah: dibayar sebatas perintah", () => {
    expect(jamLemburDibayar(hari({ jamPerintah: 2, jamNyata: 5 })).jam).toBe(2);
  });

  it("jam nyata kurang dari perintah: dibayar jam nyata, dibulatkan ke bawah", () => {
    expect(jamLemburDibayar(hari({ jamPerintah: 4, jamNyata: 2.9 })).jam).toBe(2);
    expect(jamLemburDibayar(hari({ jamPerintah: 4, jamNyata: 0.5 })).jam).toBe(0);
  });

  it("pulang malam tanpa perintah bukan lembur", () => {
    expect(jamLemburDibayar(hari({ jamPerintah: null, jamNyata: 4 }))).toEqual({
      jam: 0,
      alasan: "Tanpa perintah lembur",
    });
    expect(jamLemburDibayar(hari({ jamPerintah: 0 })).alasan).toBe("Tanpa perintah lembur");
  });

  it("hari kerja bukan WFO tidak dibayar", () => {
    expect(jamLemburDibayar(hari({ statusKehadiran: "WFH" }))).toEqual({
      jam: 0,
      alasan: "Hari kerja bukan WFO",
    });
  });

  it("di hari libur, status kehadiran tidak diperiksa", () => {
    expect(jamLemburDibayar(hari({ hariLibur: true, statusKehadiran: "WFH" })).jam).toBe(3);
  });

  it.each([null, "MENUNGGU", "DITOLAK"] as const)("laporan %s: tidak dibayar", (laporan) => {
    expect(jamLemburDibayar(hari({ laporan }))).toEqual({
      jam: 0,
      alasan: "Laporan lembur belum disetujui",
    });
  });

  it("urutan pemeriksaan: tanpa perintah didahulukan dari laporan", () => {
    expect(jamLemburDibayar(hari({ jamPerintah: null, laporan: null })).alasan).toBe("Tanpa perintah lembur");
  });
});

describe("Soal 4b - rekapLembur", () => {
  it("memisahkan hari kerja dan hari libur, lalu menghitung hari makan lembur", () => {
    const rekap = rekapLembur([
      hari({ tanggal: "2026-12-01", jamPerintah: 3, jamNyata: 3 }), // 3 jam, makan
      hari({ tanggal: "2026-12-02", jamPerintah: 1, jamNyata: 2 }), // 1 jam
      hari({ tanggal: "2026-12-03", jamPerintah: 2, jamNyata: 4, laporan: "MENUNGGU" }), // 0
      hari({ tanggal: "2026-12-05", hariLibur: true, jamPerintah: 5, jamNyata: 4.5 }), // 4 jam libur, makan
    ]);
    expect(rekap).toEqual({ jamHariKerja: 4, jamHariLibur: 4, hariMakanLembur: 2 });
  });

  it("bulan tanpa lembur", () => {
    expect(rekapLembur([])).toEqual({ jamHariKerja: 0, jamHariLibur: 0, hariMakanLembur: 0 });
  });
});
