import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { AksiRiwayatPerintah } from "../AksiRiwayatPerintah";

// Tombol ubah/batal perintah lembur (keputusan user 2026-12-01). Data palsu.
const BATAS = new Date("2026-12-10T08:00:00.000Z").getTime(); // 15.00 WIB

const render = (serverNowMs: number) =>
  renderToStaticMarkup(
    <AksiRiwayatPerintah
      perintahId="pl-1"
      versi="2026-12-10T02:00:00.000Z"
      tanggalTeks="10 Desember 2026"
      uraianTugas="Menyusun laporan"
      anggotaAwal={[{ pegawaiId: "p-01", nama: "Pegawai Satu", jam: 2 }]}
      pilihan={[{ id: "p-01", nama: "Pegawai Satu", penanda: "" }]}
      batasMs={BATAS}
      serverNowMs={serverNowMs}
    />,
  );

describe("AksiRiwayatPerintah", () => {
  it("sebelum 15.00: tombol Ubah dan Batalkan tampil, dialog tertutup", () => {
    const html = render(BATAS - 60_000);
    expect(html).toContain('aria-label="Ubah perintah"');
    expect(html).toContain('aria-label="Batalkan perintah"');
    expect(html).not.toContain("Ya, batalkan perintah");
  });

  it("sesudah 15.00 (jam server): tidak merender apa pun", () => {
    expect(render(BATAS + 1)).toBe("");
  });
});
