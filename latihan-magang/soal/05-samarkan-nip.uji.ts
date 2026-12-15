import { describe, expect, it } from "vitest";
import { samarkanNip } from "./05-samarkan-nip";

// Semua NIP di berkas ini PALSU, dibuat untuk latihan.
const NIP_PALSU = "199001012015031001"; // sensitive-ok

describe("Soal 5 - samarkanNip", () => {
  it("menyisakan 4 digit terakhir", () => {
    expect(samarkanNip(NIP_PALSU)).toBe("**************1001");
  });

  it("panjang hasil tetap 18 karakter", () => {
    expect(samarkanNip(NIP_PALSU)).toHaveLength(18);
  });

  it("NIP berspasi diterima", () => {
    expect(samarkanNip("19900101 201503 1 001")).toBe("**************1001"); // sensitive-ok
  });

  it.each(["", "12345", "1990010120150310011", "19900101201503100A"])("format salah ditolak: %s", (salah) => {
    expect(() => samarkanNip(salah)).toThrow();
  });

  it("pesan galat tidak membocorkan nilai yang dimasukkan", () => {
    const salah = "19900101201503100"; // 17 digit, sensitive-ok
    try {
      samarkanNip(salah);
      expect.unreachable("seharusnya melempar Error");
    } catch (e) {
      expect(String((e as Error).message)).not.toContain(salah);
      expect(String((e as Error).message)).not.toContain("1990");
    }
  });
});
