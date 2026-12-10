import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HasilUploadPredikat } from "../HasilUploadPredikat";
import type { RingkasanPeriodePredikat } from "../actions";

const dasar: RingkasanPeriodePredikat = {
  namaFile: "rekap-palsu.xlsx",
  namaSheet: "Nov",
  periodeBulan: 11,
  periodeTahun: 2026,
  unitPenilaian: null,
  jumlahBaru: 0,
  jumlahBerubah: 0,
  jumlahSama: 0,
  jumlahMenimpaManual: 0,
  jumlahTersimpan: 0,
  ditolak: [],
  terkunci: 0,
  terkunciSama: 0,
  terkunciBerbeda: 0,
  jumlahKembarDigabung: 0,
  perSatuanKerja: [],
  perPredikat: [],
};

describe("HasilUploadPredikat", () => {
  it("periode yang semua barisnya terkunci tampil sebagai strip peringatan", () => {
    const html = renderToStaticMarkup(
      <HasilUploadPredikat
        state={{
          success: "x",
          ringkasanPerPeriode: [{ ...dasar, terkunci: 5, terkunciSama: 3, terkunciBerbeda: 2 }],
        }}
      />
    );
    expect(html).toContain("border-l-gold");
    expect(html).toContain("November 2026");
    expect(html).toContain("0</span> tersimpan");
    expect(html).toContain("terkunci");
    expect(html).toContain("minta PPABP mengembalikannya dulu");
    expect(html).toContain("sama dengan yang tersimpan");
    expect(html).toContain("berbeda");
  });

  it("periode normal menampilkan baru/berubah dan sama (tidak ditulis ulang)", () => {
    const html = renderToStaticMarkup(
      <HasilUploadPredikat
        state={{
          ringkasanPerPeriode: [
            {
              ...dasar,
              namaSheet: "Sep",
              periodeBulan: 9,
              jumlahBaru: 2,
              jumlahBerubah: 1,
              jumlahTersimpan: 3,
              jumlahSama: 20,
              perSatuanKerja: [{ satuanKerja: "Unit Palsu", jumlah: 3 }],
              perPredikat: [{ predikat: "Baik", jumlah: 3 }],
            },
          ],
        }}
      />
    );
    expect(html).toContain("baru/berubah");
    expect(html).toContain("sama (tidak ditulis ulang)");
    expect(html).toContain("September 2026");
    expect(html).not.toContain("border-l-gold");
  });

  it("nama pejabat pimpinan tinggi dan chip dipisah spasi nyata", () => {
    const html = renderToStaticMarkup(
      <HasilUploadPredikat
        state={{
          kelengkapan: [
            {
              periode: "9/2026",
              satuanKerja: "Unit Palsu",
              totalAktif: 3,
              sudahPunya: 2,
              belumPunya: 1,
              contohBelum: [{ nama: "Nama Palsu", pejabatPimpinanTinggi: true }],
              jumlahDikecualikan: 0,
              sumberPenilaian: [],
              terkunci: false,
            },
          ],
        }}
      />
    );
    expect(html).toMatch(/Nama Palsu <span[^>]*>pejabat pimpinan tinggi<\/span>/);
  });

  it("kelengkapan periode terkunci cukup satu baris tanpa daftar nama", () => {
    const html = renderToStaticMarkup(
      <HasilUploadPredikat
        state={{
          kelengkapan: [
            {
              periode: "11/2026",
              satuanKerja: "Unit Palsu",
              totalAktif: 3,
              sudahPunya: 1,
              belumPunya: 2,
              contohBelum: [{ nama: "Nama Palsu", pejabatPimpinanTinggi: false }],
              jumlahDikecualikan: 0,
              sumberPenilaian: [],
              terkunci: true,
            },
          ],
        }}
      />
    );
    expect(html).toContain("terkunci");
    expect(html).not.toContain("Nama Palsu");
  });
});
