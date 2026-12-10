import { describe, expect, it } from "vitest";
import {
  deduplikasiAntarSheet,
  kunciNipPeriode,
  susunUpsertPredikat,
  klasifikasiBaris,
  perluCapSyncUlang,
  perluHitungUlangTukin,
  semuaBarisDitolak,
  susunRingkasanSheet,
  type BarisFilePredikat,
  type DataLamaPredikat,
} from "../selisihPredikatKinerja";

const baris: BarisFilePredikat = {
  predikat: "BAIK",
  nilaiAngka: 100,
  ratingHasilKinerja: "Sesuai Ekspektasi",
  ratingPerilakuKerja: "Sesuai Ekspektasi",
  unitPenilaian: "Subbagian Tata Usaha",
};
const lamaSama: DataLamaPredikat = {
  predikat: "BAIK",
  nilaiAngka: 100,
  hasilKerja: "Sesuai Ekspektasi",
  perilakuKerja: "Sesuai Ekspektasi",
  unitPenilaian: "Subbagian Tata Usaha",
  sourceSystem: "e-Kinerja BKN",
  inputMethod: "MANUAL_UPLOAD",
};

describe("klasifikasiBaris", () => {
  it("tanpa data lama = baru", () => {
    expect(klasifikasiBaris(baris, undefined)).toEqual({ jenis: "baru", menimpaManual: false });
  });
  it("identik = sama (tidak ditulis)", () => {
    expect(klasifikasiBaris(baris, lamaSama).jenis).toBe("sama");
  });
  it("predikat berbeda = berubahNilai", () => {
    expect(klasifikasiBaris(baris, { ...lamaSama, predikat: "KURANG", nilaiAngka: 60 }).jenis).toBe("berubahNilai");
  });
  it("nilaiAngka berbeda walau predikat sama = berubahNilai", () => {
    expect(klasifikasiBaris(baris, { ...lamaSama, nilaiAngka: 85 }).jenis).toBe("berubahNilai");
  });
  it("hanya rating / unit penilai / sumber berbeda = berubahKeterangan", () => {
    expect(klasifikasiBaris(baris, { ...lamaSama, hasilKerja: null }).jenis).toBe("berubahKeterangan");
    expect(klasifikasiBaris(baris, { ...lamaSama, perilakuKerja: "Diatas Ekspektasi" }).jenis).toBe("berubahKeterangan");
    expect(klasifikasiBaris(baris, { ...lamaSama, unitPenilaian: "Kepala Biro" }).jenis).toBe("berubahKeterangan");
    expect(klasifikasiBaris(baris, { ...lamaSama, sourceSystem: "Manual" }).jenis).toBe("berubahKeterangan");
  });
  it("null dan undefined dianggap sama untuk keterangan", () => {
    const tanpa = { ...baris, ratingHasilKinerja: null };
    expect(klasifikasiBaris(tanpa, { ...lamaSama, hasilKerja: null }).jenis).toBe("sama");
  });
  it("input manual dengan predikat BERBEDA = menimpaManual", () => {
    const r = klasifikasiBaris(baris, { ...lamaSama, predikat: "KURANG", nilaiAngka: 60, inputMethod: "MANUAL_EDIT", sourceSystem: "Manual" });
    expect(r).toEqual({ jenis: "berubahNilai", menimpaManual: true });
    expect(klasifikasiBaris(baris, { ...lamaSama, predikat: "KURANG", nilaiAngka: 60, inputMethod: "MANUAL_ENTRY" }).menimpaManual).toBe(true);
  });
  it("input manual dengan predikat SAMA naik jadi sumber BKN tanpa dihitung menimpa", () => {
    const r = klasifikasiBaris(baris, { ...lamaSama, inputMethod: "MANUAL_ENTRY", sourceSystem: "Manual", hasilKerja: null, perilakuKerja: null, unitPenilaian: null });
    expect(r).toEqual({ jenis: "berubahKeterangan", menimpaManual: false });
    expect(perluCapSyncUlang(r.jenis)).toBe(false);
  });
});

describe("aturan cap sinkron & hitung ulang", () => {
  it("hanya baru/berubahNilai yang mencap ulang dan membuat Tukin basi", () => {
    expect(perluCapSyncUlang("baru")).toBe(true);
    expect(perluCapSyncUlang("berubahNilai")).toBe(true);
    expect(perluCapSyncUlang("berubahKeterangan")).toBe(false);
    expect(perluCapSyncUlang("sama")).toBe(false);
    expect(perluHitungUlangTukin("berubahKeterangan")).toBe(false);
    expect(perluHitungUlangTukin("baru")).toBe(true);
  });
});

describe("deduplikasiAntarSheet", () => {
  const it1 = (pegawaiId: string, predikat: string, sheet: string, bulan = 6) => ({ pegawaiId, nip: `N-${pegawaiId}`, periodeBulan: bulan, periodeTahun: 2026, predikat, sheet });
  it("predikat sama antar sheet: pertama dipakai, sisanya digabung", () => {
    const r = deduplikasiAntarSheet([it1("p1", "BAIK", "A"), it1("p1", "BAIK", "B"), it1("p2", "BAIK", "B")]);
    expect(r.dipakai.map((x) => x.sheet)).toEqual(["A", "B"]);
    expect(r.digabung).toHaveLength(1);
    expect(r.ditolak).toEqual([]);
  });
  it("predikat berbeda: SEMUA barisnya ditolak", () => {
    const r = deduplikasiAntarSheet([it1("p1", "BAIK", "A"), it1("p1", "KURANG", "B"), it1("p2", "BAIK", "A")]);
    expect(r.ditolak.map((x) => x.sheet)).toEqual(["A", "B"]);
    expect(r.dipakai.map((x) => x.pegawaiId)).toEqual(["p2"]);
  });
  it("NIP yang sudah ditolak parser di sheet lain (periode sama) ikut ditolak", () => {
    const tolakParser = new Set([kunciNipPeriode("N-p1", 6, 2026)]);
    const r = deduplikasiAntarSheet([it1("p1", "BAIK", "B"), it1("p2", "BAIK", "B"), it1("p1", "BAIK", "C", 7)], tolakParser);
    expect(r.ditolak.map((x) => x.sheet)).toEqual(["B"]);
    expect(r.dipakai.map((x) => `${x.pegawaiId}${x.periodeBulan}`)).toEqual(["p2" + 6, "p1" + 7]);
  });
  it("periode berbeda bukan kembar", () => {
    const r = deduplikasiAntarSheet([it1("p1", "BAIK", "A", 6), it1("p1", "KURANG", "B", 7)]);
    expect(r.dipakai).toHaveLength(2);
  });
});

describe("susunRingkasanSheet", () => {
  const item = (jenis: "baru" | "berubahNilai" | "berubahKeterangan" | "sama", terkunci = false, menimpaManual = false) => ({
    satuanKerja: "Unit Palsu",
    predikatLabel: "Baik",
    jenis,
    menimpaManual,
    terkunci,
  });
  it("menghitung baru, berubah, sama, tersimpan, menimpa manual", () => {
    const r = susunRingkasanSheet([item("baru"), item("berubahNilai", false, true), item("berubahKeterangan"), item("sama")], ["alasan X"], 3);
    expect(r).toMatchObject({ jumlahBaru: 1, jumlahBerubah: 2, jumlahSama: 1, jumlahTersimpan: 3, jumlahMenimpaManual: 1, jumlahKembarDigabung: 3 });
    expect(r.ditolak).toEqual([{ alasan: "alasan X", jumlah: 1 }]);
    expect(r.perSatuanKerja).toEqual([{ satuanKerja: "Unit Palsu", jumlah: 3 }]);
    expect(semuaBarisDitolak(r)).toBe(false);
  });
  it("sheet yang semuanya terkunci tetap dilaporkan: 0 tersimpan, sama vs berbeda", () => {
    const r = susunRingkasanSheet([item("sama", true), item("sama", true), item("berubahNilai", true), item("baru", true)], [], 0);
    expect(r).toMatchObject({ jumlahTersimpan: 0, terkunci: 4, terkunciSama: 2, terkunciBerbeda: 2 });
    expect(semuaBarisDitolak(r)).toBe(true);
  });
  it("sheet yang semuanya ditolak (tanpa item) = semuaBarisDitolak", () => {
    const r = susunRingkasanSheet([], ["a", "a", "b"], 0);
    expect(r.ditolak).toEqual([{ alasan: "a", jumlah: 2 }, { alasan: "b", jumlah: 1 }]);
    expect(semuaBarisDitolak(r)).toBe(true);
  });
  it("sheet yang seluruhnya 'sama' bukan semuaBarisDitolak", () => {
    expect(semuaBarisDitolak(susunRingkasanSheet([item("sama")], [], 0))).toBe(false);
  });
});

describe("susunUpsertPredikat", () => {
  const sekarang = new Date("2026-12-07T00:00:00Z");
  const dasar = { ...baris, pegawaiId: "p1", periodeBulan: 9, periodeTahun: 2026 };

  it("baris sama tidak menghasilkan operasi", () => {
    expect(susunUpsertPredikat({ ...dasar, jenis: "sama" }, sekarang)).toBeNull();
  });
  it("create SELALU memuat sourceSyncedAt", () => {
    for (const jenis of ["baru", "berubahNilai", "berubahKeterangan"] as const) {
      expect(susunUpsertPredikat({ ...dasar, jenis }, sekarang)?.create.sourceSyncedAt).toBe(sekarang);
    }
  });
  it("update memuat sourceSyncedAt HANYA untuk berubahNilai", () => {
    expect(susunUpsertPredikat({ ...dasar, jenis: "berubahNilai" }, sekarang)?.update).toHaveProperty("sourceSyncedAt", sekarang);
    expect(susunUpsertPredikat({ ...dasar, jenis: "berubahKeterangan" }, sekarang)?.update).not.toHaveProperty("sourceSyncedAt");
    // "baru" yang keburu dibuat proses lain: nilainya tidak diketahui -> tetap dicap.
    expect(susunUpsertPredikat({ ...dasar, jenis: "baru" }, sekarang)?.update).toHaveProperty("sourceSyncedAt", sekarang);
  });
  it("where memakai kunci pegawai+periode dan data memakai nilai ternormalisasi", () => {
    const u = susunUpsertPredikat({ ...dasar, jenis: "berubahKeterangan" }, sekarang)!;
    expect(u.where.pegawaiId_periodeBulan_periodeTahun).toEqual({ pegawaiId: "p1", periodeBulan: 9, periodeTahun: 2026 });
    expect(u.update).toMatchObject({ predikat: "BAIK", nilaiAngka: 100, sourceSystem: "e-Kinerja BKN", inputMethod: "MANUAL_UPLOAD" });
  });
});
