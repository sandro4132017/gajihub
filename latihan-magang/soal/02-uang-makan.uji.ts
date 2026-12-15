import { describe, expect, it } from "vitest";
import { hitungUangMakan, type HariPresensi } from "./02-uang-makan";

const h = (tanggal: string, status: HariPresensi["status"], hariLibur = false): HariPresensi => ({
  tanggal,
  status,
  hariLibur,
});

describe("Soal 2 - hitungUangMakan", () => {
  it("WFO, WFH, dan WFA di hari kerja dibayar", () => {
    const hasil = hitungUangMakan(
      [h("2026-12-01", "WFO"), h("2026-12-02", "WFH"), h("2026-12-03", "WFA")],
      "III",
    );
    expect(hasil.hariDibayar).toBe(3);
    expect(hasil.total).toBe(3 * 37_000);
    expect(hasil.catatan).toEqual([]);
  });

  it("dinas luar, cuti, sakit, dan tanpa keterangan tidak dibayar", () => {
    const hasil = hitungUangMakan(
      [
        h("2026-12-01", "DINAS_LUAR"),
        h("2026-12-02", "CUTI"),
        h("2026-12-03", "SAKIT"),
        h("2026-12-04", "TANPA_KETERANGAN"),
        h("2026-12-07", "WFO"),
      ],
      "IV",
    );
    expect(hasil.hariDibayar).toBe(1);
    expect(hasil.total).toBe(41_000);
  });

  it("WFO di hari libur tidak dibayar uang makan", () => {
    const hasil = hitungUangMakan([h("2026-12-05", "WFO", true), h("2026-12-07", "WFO")], "II");
    expect(hasil.hariDibayar).toBe(1);
    expect(hasil.total).toBe(35_000);
  });

  it("golongan I dan II memakai tarif yang sama", () => {
    const hari = [h("2026-12-01", "WFO"), h("2026-12-02", "WFO")];
    expect(hitungUangMakan(hari, "I").total).toBe(70_000);
    expect(hitungUangMakan(hari, "II").total).toBe(70_000);
  });

  it("tanggal ganda dihitung sekali dan dicatat", () => {
    const hasil = hitungUangMakan(
      [h("2026-12-03", "WFO"), h("2026-12-03", "WFO"), h("2026-12-04", "WFO")],
      "III",
    );
    expect(hasil.hariDibayar).toBe(2);
    expect(hasil.total).toBe(74_000);
    expect(hasil.catatan.join(" ")).toContain("2026-12-03");
  });

  it("tanggal ganda memakai baris PERTAMA", () => {
    const hasil = hitungUangMakan([h("2026-12-03", "CUTI"), h("2026-12-03", "WFO")], "III");
    expect(hasil.hariDibayar).toBe(0);
    expect(hasil.total).toBe(0);
  });

  it("golongan tidak dikenali: total 0 dan diberi catatan, bukan ditebak", () => {
    const hasil = hitungUangMakan([h("2026-12-01", "WFO"), h("2026-12-02", "WFO")], null);
    expect(hasil.hariDibayar).toBe(2);
    expect(hasil.total).toBe(0);
    expect(hasil.catatan.join(" ").toLowerCase()).toContain("golongan");
  });

  it("bulan tanpa data menghasilkan nol", () => {
    expect(hitungUangMakan([], "III")).toEqual({ hariDibayar: 0, total: 0, catatan: [] });
  });
});
