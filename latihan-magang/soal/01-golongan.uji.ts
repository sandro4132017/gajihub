import { describe, expect, it } from "vitest";
import { golonganRomawi } from "./01-golongan";

describe("Soal 1 - golonganRomawi", () => {
  it.each([
    ["III/d", "III"],
    ["IV/a", "IV"],
    ["II/b", "II"],
    ["I/e", "I"],
  ])("format baku %s -> %s", (masuk, hasil) => {
    expect(golonganRomawi(masuk)).toBe(hasil);
  });

  it("huruf kecil dan huruf besar sama saja", () => {
    expect(golonganRomawi("iv/a")).toBe("IV");
    expect(golonganRomawi("IV/A")).toBe("IV");
    expect(golonganRomawi("iii/C")).toBe("III");
  });

  it("spasi di awal, di akhir, dan di sekitar garis miring diabaikan", () => {
    expect(golonganRomawi(" II / b ")).toBe("II");
    expect(golonganRomawi("III /a")).toBe("III");
  });

  it("nilai kosong menghasilkan null", () => {
    expect(golonganRomawi(null)).toBeNull();
    expect(golonganRomawi(undefined)).toBeNull();
    expect(golonganRomawi("")).toBeNull();
    expect(golonganRomawi("   ")).toBeNull();
  });

  it("golongan PPPK (romawi tanpa huruf ruang) TIDAK ditebak", () => {
    expect(golonganRomawi("IX")).toBeNull();
    expect(golonganRomawi("III")).toBeNull();
  });

  it("format lain ditolak, bukan dipaksa", () => {
    expect(golonganRomawi("V/a")).toBeNull();
    expect(golonganRomawi("III/f")).toBeNull();
    expect(golonganRomawi("III-d")).toBeNull();
    expect(golonganRomawi("3/d")).toBeNull();
  });
});
