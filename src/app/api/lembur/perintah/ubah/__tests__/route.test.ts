import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// POST /api/lembur/perintah/ubah - ubah & batal perintah lembur sebelum 15.00
// WIB hari ini (keputusan user 2026-12-01). Semua data palsu.

const m = vi.hoisted(() => ({
  ambilUserSesi: vi.fn(),
  perintahFindFirst: vi.fn(),
  pegawaiFindUnique: vi.fn(),
  pegawaiFindMany: vi.fn(),
  anggotaFindMany: vi.fn(),
  kirimFindMany: vi.fn(),
  // tx
  txPerintahUpdateMany: vi.fn(),
  txAnggotaUpdateMany: vi.fn(),
  txAnggotaUpdate: vi.fn(),
  txAnggotaCreateMany: vi.fn(),
  txAuditCreate: vi.fn(),
}));

const sakelar = vi.hoisted(() => ({ aktif: false }));
vi.mock("@/lib/lembur/sakelarTteLembur", () => ({
  get TTE_LEMBUR_AKTIF() {
    return sakelar.aktif;
  },
}));
vi.mock("@/auth/getSessionAccount", () => ({ ambilUserSesi: m.ambilUserSesi }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    perintahLembur: { findFirst: m.perintahFindFirst },
    pegawai: { findUnique: m.pegawaiFindUnique, findMany: m.pegawaiFindMany },
    perintahLemburAnggota: { findMany: m.anggotaFindMany },
    pengirimanUnit: { findMany: async (a: unknown) => (await m.kirimFindMany(a)) ?? [] },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        perintahLembur: { updateMany: m.txPerintahUpdateMany },
        perintahLemburAnggota: {
          updateMany: m.txAnggotaUpdateMany,
          update: m.txAnggotaUpdate,
          createMany: m.txAnggotaCreateMany,
        },
        auditTrail: { create: m.txAuditCreate },
      }),
  },
}));

import { POST } from "../route";

const SATKER = "Biro Keuangan dan Barang Milik Negara";
const NIP_KEPALA = "199001010000000011"; // sensitive-ok
const TANGGAL = "2026-12-10";
const PUKUL_10_WIB = new Date("2026-12-10T03:00:00Z");
const LEWAT_15_WIB = new Date("2026-12-10T08:00:01Z");
const VERSI = new Date("2026-12-10T02:00:00Z");

const pegawai = (id: string, o: Record<string, unknown> = {}) => ({
  id,
  nip: `1990010100000000${id.slice(-2)}`, // sensitive-ok
  nama: `PEGAWAI ${id}`,
  jabatan: "Staf Uji",
  satuanKerja: SATKER,
  statusPegawai: "AKTIF",
  sourceSystem: "SIAP",
  ...o,
});

const PERINTAH = () => ({
  id: "pl-1",
  tanggal: new Date(`${TANGGAL}T00:00:00Z`),
  satuanKerja: SATKER,
  uraianTugas: "Menyusun laporan uji",
  updatedAt: VERSI,
  anggota: [
    { id: "a1", pegawaiId: "p-01", jamDiperintahkan: 2, terkirim: true },
    { id: "a2", pegawaiId: "p-02", jamDiperintahkan: 3, terkirim: true },
  ],
});

const panggil = (b: Record<string, unknown>) =>
  POST(
    new NextRequest("http://localhost/api/lembur/perintah/ubah", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ perintahId: "pl-1", versi: VERSI.toISOString(), ...b }),
    }),
  );

const ubah = (anggota: { pegawaiId: string; jam: number }[], o: Record<string, unknown> = {}) =>
  panggil({ action: "ubah", uraianTugas: "Menyusun laporan uji", anggota, ...o });

beforeEach(() => {
  vi.resetAllMocks();
  sakelar.aktif = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(PUKUL_10_WIB);
  m.ambilUserSesi.mockResolvedValue({ id: "u-kepala", nip: NIP_KEPALA, role: "KEPALA_TIM", satuanKerja: SATKER, aktif: true });
  m.perintahFindFirst.mockResolvedValue(PERINTAH());
  m.pegawaiFindUnique.mockResolvedValue({ id: "p-kepala", satuanKerja: SATKER });
  m.pegawaiFindMany.mockImplementation(async (a: { where: { id: { in: string[] } } }) =>
    a.where.id.in.map((id) => pegawai(id)),
  );
  m.anggotaFindMany.mockResolvedValue([]);
  m.kirimFindMany.mockResolvedValue([]);
  m.txPerintahUpdateMany.mockResolvedValue({ count: 1 });
  m.txAnggotaUpdateMany.mockResolvedValue({ count: 1 });
  m.txAnggotaUpdate.mockResolvedValue({});
  m.txAnggotaCreateMany.mockResolvedValue({ count: 1 });
  m.txAuditCreate.mockResolvedValue({});
});
afterEach(() => vi.useRealTimers());

describe("POST /api/lembur/perintah/ubah - gerbang", () => {
  it("401 tanpa sesi; 400 aksi asing", async () => {
    m.ambilUserSesi.mockResolvedValue(null);
    expect((await panggil({ action: "batal", alasan: "x" })).status).toBe(401);
    expect((await panggil({ action: "hapus" })).status).toBe(400);
  });

  it("404 saat TTE lembur menyala", async () => {
    sakelar.aktif = true;
    expect((await panggil({ action: "batal", alasan: "rapat batal" })).status).toBe(404);
  });

  it("404 untuk perintah orang lain / sudah dibatalkan; query terikat pembuat & TERKIRIM", async () => {
    m.perintahFindFirst.mockResolvedValue(null);
    const r = await panggil({ action: "batal", alasan: "rapat batal" });
    expect(r.status).toBe(404);
    expect(m.perintahFindFirst.mock.calls[0][0].where).toEqual({ id: "pl-1", kepalaTimId: "u-kepala", status: "TERKIRIM" });
  });

  it("403 untuk role yang tidak boleh memberi perintah", async () => {
    m.ambilUserSesi.mockResolvedValue({ id: "u-kepala", nip: NIP_KEPALA, role: "PEGAWAI", satuanKerja: SATKER, aktif: true });
    expect((await panggil({ action: "batal", alasan: "rapat batal" })).status).toBe(403);
  });

  it("422 lewat 15.00 WIB dan untuk perintah tanggal lain (hanya hari ini)", async () => {
    vi.setSystemTime(LEWAT_15_WIB);
    expect((await panggil({ action: "batal", alasan: "rapat batal" })).status).toBe(422);
    vi.setSystemTime(new Date("2026-12-09T03:00:00Z"));
    const besok = await panggil({ action: "batal", alasan: "rapat batal" });
    expect(besok.status).toBe(422);
    expect((await besok.json()).error).toMatch(/hari ini/);
  });

  it("409 bila rekap unit periode itu sudah dikirim ke PPABP (komponen mana pun)", async () => {
    m.kirimFindMany.mockResolvedValue([{ satuanKerja: SATKER, periodeBulan: 12, periodeTahun: 2026 }]);
    const r = await panggil({ action: "batal", alasan: "rapat batal" });
    expect(r.status).toBe(409);
    expect(m.kirimFindMany.mock.calls[0][0].where.komponen).toBeUndefined();
    expect(m.txPerintahUpdateMany).not.toHaveBeenCalled();
  });

  it("409 bila versi basi (tab lain sudah mengubah)", async () => {
    const r = await panggil({ action: "batal", alasan: "rapat batal", versi: new Date(VERSI.getTime() - 1).toISOString() });
    expect(r.status).toBe(409);
  });
});

describe("batal", () => {
  it("400 tanpa alasan", async () => {
    expect((await panggil({ action: "batal", alasan: "  " })).status).toBe(400);
  });

  it("status DIBATALKAN, semua anggota terkirim=null, audit tanpa NIP", async () => {
    const r = await panggil({ action: "batal", alasan: "Rapat ditunda" });
    expect(r.status).toBe(200);
    const upd = m.txPerintahUpdateMany.mock.calls[0][0];
    expect(upd.where).toMatchObject({ id: "pl-1", kepalaTimId: "u-kepala", status: "TERKIRIM", updatedAt: VERSI });
    expect(upd.data).toMatchObject({ status: "DIBATALKAN", alasanBatal: "Rapat ditunda" });
    expect(m.txAnggotaUpdateMany.mock.calls[0][0]).toMatchObject({
      where: { perintahLemburId: "pl-1", terkirim: true },
      data: { terkirim: null, alasanBatal: "Rapat ditunda" },
    });
    const audit = m.txAuditCreate.mock.calls[0][0].data;
    expect(audit).toMatchObject({ entitas: "perintah_lembur", entitasId: "pl-1", aksi: "DELETE" });
    expect(audit.dataSesudah).toMatchObject({ jenis: "BATAL", tanggal: TANGGAL });
    expect(JSON.stringify(audit)).not.toContain(NIP_KEPALA.slice(0, 12) + "00000001");
    expect(JSON.stringify(audit.dataSebelum)).not.toMatch(/\d{18}/);
  });

  it("kalah balapan di dalam transaksi (count 0) -> 409", async () => {
    m.txPerintahUpdateMany.mockResolvedValue({ count: 0 });
    expect((await panggil({ action: "batal", alasan: "Rapat ditunda" })).status).toBe(409);
    expect(m.txAuditCreate).not.toHaveBeenCalled();
  });
});

describe("ubah", () => {
  it("0 anggota ditolak (arahkan ke Batalkan); tidak ada perubahan ditolak", async () => {
    expect((await ubah([])).status).toBe(400);
    const sama = await ubah([
      { pegawaiId: "p-01", jam: 2 },
      { pegawaiId: "p-02", jam: 3 },
    ]);
    expect(sama.status).toBe(400);
    expect((await sama.json()).error).toMatch(/Tidak ada yang diubah/);
  });

  it("keluarkan p-02, tambah p-03, ganti jam p-01: urutan keluarkan dulu, audit sebelum/sesudah", async () => {
    const r = await ubah([
      { pegawaiId: "p-01", jam: 4 },
      { pegawaiId: "p-03", jam: 1 },
    ]);
    expect(r.status).toBe(200);
    expect(m.txAnggotaUpdateMany.mock.calls[0][0]).toMatchObject({
      where: { id: { in: ["a2"] } },
      data: { terkirim: null },
    });
    expect(m.txAnggotaCreateMany.mock.calls[0][0].data).toEqual([
      expect.objectContaining({ perintahLemburId: "pl-1", pegawaiId: "p-03", jamDiperintahkan: 1, terkirim: true }),
    ]);
    expect(m.txAnggotaUpdate).toHaveBeenCalledWith({ where: { id: "a1" }, data: { jamDiperintahkan: 4 } });
    const audit = m.txAuditCreate.mock.calls[0][0].data;
    expect(audit.aksi).toBe("UPDATE");
    expect(audit.dataSesudah.jenis).toBe("UBAH");
    expect(audit.dataSebelum.anggota).toEqual([
      { pegawaiId: "p-01", jam: 2 },
      { pegawaiId: "p-02", jam: 3 },
    ]);
  });

  it("anggota baru yang sudah punya perintah lain hari ini -> 409, tanpa menulis", async () => {
    m.anggotaFindMany.mockResolvedValue([{ pegawaiId: "p-03" }]);
    const r = await ubah([
      { pegawaiId: "p-01", jam: 2 },
      { pegawaiId: "p-03", jam: 1 },
    ]);
    expect(r.status).toBe(409);
    expect(m.anggotaFindMany.mock.calls[0][0].where.perintahLemburId).toEqual({ not: "pl-1" });
    expect(m.txPerintahUpdateMany).not.toHaveBeenCalled();
  });

  it("anggota satker lain / nonaktif / diri sendiri -> 403", async () => {
    m.pegawaiFindMany.mockImplementation(async (a: { where: { id: { in: string[] } } }) =>
      a.where.id.in.map((id) => pegawai(id, id === "p-03" ? { statusPegawai: "PENSIUN" } : {})),
    );
    expect(
      (
        await ubah([
          { pegawaiId: "p-01", jam: 2 },
          { pegawaiId: "p-03", jam: 1 },
        ])
      ).status,
    ).toBe(403);
    expect((await ubah([{ pegawaiId: "p-kepala", jam: 1 }])).status).toBe(403);
  });

  it("P2002 di transaksi (kalah balapan unique) -> 409", async () => {
    m.txAnggotaCreateMany.mockRejectedValue(Object.assign(new Error("unique"), { code: "P2002" }));
    const r = await ubah([
      { pegawaiId: "p-01", jam: 2 },
      { pegawaiId: "p-03", jam: 1 },
    ]);
    expect(r.status).toBe(409);
  });
});
