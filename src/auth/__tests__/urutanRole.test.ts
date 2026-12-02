import { describe, expect, it } from "vitest";
import { URUTAN_ROLE, urutkanRole } from "../roleAktif";

describe("urutkanRole - menu Ganti peran", () => {
  it("mengikuti alur kerja: Pegawai, Kepala Tim, Kasubag TU, OSDMA, PPABP, Pimpinan, Admin", () => {
    expect(
      urutkanRole(["ADMIN", "PEGAWAI", "KASUBAG_TU", "OSDMA", "PPABP", "PIMPINAN", "KEPALA_TIM"])
    ).toEqual(["PEGAWAI", "KEPALA_TIM", "KASUBAG_TU", "OSDMA", "PPABP", "PIMPINAN", "ADMIN"]);
  });

  it("tidak mengubah array asal dan mencakup semua role", () => {
    const asal = ["PPABP", "PEGAWAI"] as const;
    const salinan = [...asal];
    expect(urutkanRole(salinan)).toEqual(["PEGAWAI", "PPABP"]);
    expect(salinan).toEqual(["PPABP", "PEGAWAI"]);
    expect(URUTAN_ROLE).toHaveLength(7);
  });
});
