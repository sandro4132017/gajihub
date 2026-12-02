import { describe, expect, it } from "vitest";
import {
  adalahKomponenKirim,
  barisKomponen,
  barisWakil,
  cekBolehKirim,
  KOMPONEN_TABEL,
  statusPerKomponen,
  statusUnit,
  TABEL_PER_KOMPONEN,
  terkunciApaPun,
} from "../pengirimanUnit";
import { ringkasSyaratTte, sptjmWajib } from "../sptjmUnit";
import { rekapMenungguProses } from "../../lib/kabar/gabungAktivitas";

// Kiriman per komponen (keputusan user 2026-12-01). Data palsu.

const T1 = new Date("2026-09-10T03:00:00Z");
const T2 = new Date("2026-09-12T03:00:00Z");
const baris = (komponen: string, status: string, dikirimPada = T1) => ({
  komponen,
  status,
  dikirimPada,
  alasanKembali: status === "DIKEMBALIKAN" ? "periksa" : null,
});

describe("helper kiriman per komponen", () => {
  it("whitelist komponen", () => {
    expect(adalahKomponenKirim("TUKIN")).toBe(true);
    expect(adalahKomponenKirim("UANG_MAKAN")).toBe(true);
    expect(adalahKomponenKirim("UANG_LEMBUR")).toBe(false);
    expect(adalahKomponenKirim(undefined)).toBe(false);
  });

  it("status per komponen saling lepas", () => {
    const st = statusPerKomponen([baris("UANG_MAKAN", "TERKIRIM")]);
    expect(st.UANG_MAKAN.terkunci).toBe(true);
    expect(st.TUKIN.keadaan).toBe("BELUM_KIRIM");
    expect(barisKomponen([baris("UANG_MAKAN", "TERKIRIM")], "TUKIN")).toBeNull();
  });

  it("terkunciApaPun: satu komponen terkirim sudah mengunci presensi", () => {
    expect(terkunciApaPun([])).toBe(false);
    expect(terkunciApaPun([baris("UANG_MAKAN", "TERKIRIM")])).toBe(true);
    expect(terkunciApaPun([baris("TUKIN", "DIKEMBALIKAN")])).toBe(false);
  });

  it("barisWakil: dikembalikan didahulukan, belum lengkap = belum kirim, lengkap = kiriman terakhir", () => {
    expect(barisWakil([baris("TUKIN", "TERKIRIM"), baris("UANG_MAKAN", "DIKEMBALIKAN")])?.status).toBe("DIKEMBALIKAN");
    expect(barisWakil([baris("UANG_MAKAN", "TERKIRIM")])).toBeNull();
    expect(statusUnit(barisWakil([baris("UANG_MAKAN", "TERKIRIM")])).keadaan).toBe("BELUM_KIRIM");
    const akhir = barisWakil([baris("TUKIN", "TERKIRIM", T1), baris("UANG_MAKAN", "TERKIRIM", T2)]);
    expect(akhir?.komponen).toBe("UANG_MAKAN");
  });

  it("tabel periksa terbagi habis ke dua komponen", () => {
    expect(KOMPONEN_TABEL.UANG_LEMBUR).toBe("UANG_MAKAN");
    expect(KOMPONEN_TABEL.PERUBAHAN_PEGAWAI).toBe("TUKIN");
    expect([...TABEL_PER_KOMPONEN.TUKIN, ...TABEL_PER_KOMPONEN.UANG_MAKAN].sort()).toEqual(
      Object.keys(KOMPONEN_TABEL).sort(),
    );
  });

  it("pesan cekBolehKirim menyebut komponennya", () => {
    const kunci = cekBolehKirim(
      { totalPegawai: 2, jumlahKalkulasi: 2, komponen: "UANG_MAKAN" },
      statusUnit(baris("UANG_MAKAN", "TERKIRIM")),
    );
    expect(kunci.alasan).toMatch(/Rekap Uang Makan & Lembur periode ini sudah dikirim/);
  });
});

describe("SPTJM per komponen", () => {
  it("SPTJM wajib per komponen; Lembur ikut Uang Makan", () => {
    expect(sptjmWajib(false, "TUKIN")).toEqual(["SPTJM_TUKIN"]);
    expect(sptjmWajib(false, "UANG_MAKAN")).toEqual(["SPTJM_UANG_MAKAN"]);
    expect(sptjmWajib(true, "UANG_MAKAN")).toEqual(["SPTJM_UANG_MAKAN", "SPTJM_LEMBUR"]);
    expect(sptjmWajib(true)).toEqual(["SPTJM_TUKIN", "SPTJM_UANG_MAKAN", "SPTJM_LEMBUR"]);
  });

  it("pengembalian Tukin tidak membuat SPTJM Uang Makan basi", () => {
    const sah = { status: "TERTANDATANGANI", signedAt: T1 };
    const r = ringkasSyaratTte({
      dokumen: { SPTJM_TUKIN: sah, SPTJM_UANG_MAKAN: sah },
      dikembalikanPada: T2,
      dikembalikanPadaPerKomponen: { TUKIN: T2, UANG_MAKAN: null },
      lemburWajib: false,
    });
    expect(r.statusPerJenis.SPTJM_TUKIN).toBe("PERLU_TTE_ULANG");
    expect(r.statusPerJenis.SPTJM_UANG_MAKAN).toBe("SAH");
  });
});

describe("rekap menunggu diproses PPABP per komponen", () => {
  const kirim = (komponen: string, satuanKerja = "Biro A") => ({
    satuanKerja,
    komponen,
    bulan: 9,
    tahun: 2026,
    dikirimPada: T1,
  });
  const ekspor = (entitasId: string) => ({ entitasId, satuanKerja: "semua unit terkirim", timestamp: T2 });

  it("unduhan ADK Uang Makan memproses kiriman Uang Makan, bukan kiriman Tukin", () => {
    const r = rekapMenungguProses([kirim("TUKIN"), kirim("UANG_MAKAN")], [ekspor("uang-makan-9-2026")]);
    expect(r).toEqual([{ bulan: 9, tahun: 2026, jumlahUnit: 1 }]);
    expect(rekapMenungguProses([kirim("UANG_MAKAN")], [ekspor("tukin-9-2026")])).toHaveLength(1);
    expect(rekapMenungguProses([kirim("UANG_MAKAN")], [ekspor("uang-lembur-9-2026")])).toHaveLength(0);
  });

  it("satu unit dengan dua komponen menunggu tetap dihitung SEKALI", () => {
    expect(rekapMenungguProses([kirim("TUKIN"), kirim("UANG_MAKAN")], [])).toEqual([
      { bulan: 9, tahun: 2026, jumlahUnit: 1 },
    ]);
  });
});
