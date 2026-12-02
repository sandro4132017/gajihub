import { FiCheckCircle, FiExternalLink, FiFileText, FiInbox, FiXCircle } from "react-icons/fi";
import { prisma } from "../../lib/prisma";
import { getSessionAccount } from "../../auth/getSessionAccount";
import { canBukaHalamanPerintahLembur, type AuthUser } from "../../auth/permissions";
import { AksesDitolak } from "../../components/feedback/AksesDitolak";
import { HALAMAN } from "../../components/layout/layoutHalaman";
import { KartuKepalaLembur, RingkasanLembur } from "../../components/shared/SpklHarianUnit";
import { Paginasi, hitungPaginasi } from "../../components/tables/Paginasi";
import { bolehUbahPerintah, tanggalIsoWib } from "../../business-logic/perintahLembur";
import { kunciSatkerPeriode, satkerPeriodeTerkunci } from "../../lib/kunciKirimDb";
import { AksiRiwayatPerintah } from "./AksiRiwayatPerintah";
import { namaCetakPegawai } from "../../business-logic/namaPegawai";
import { NAMA_BULAN } from "../../lib/format/bulan";
import { anggotaTimUntuk } from "../../lib/lembur/anggotaTim";
import { buatPilihanAnggota } from "../../lib/lembur/pilihanForm";
import { berlakuMulaiSpkl } from "../../lib/lembur/gerbangSpkl";
import { TTE_LEMBUR_AKTIF } from "../../lib/lembur/sakelarTteLembur";
import { tanggalIsoTeks, waktuWibTeks } from "../../lib/lembur/waktuTampil";
import { FormPerintahLembur, type PeringatanPresensi } from "./FormPerintahLembur";

export const dynamic = "force-dynamic";

function tanggalDb(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * Halaman Kepala Tim: membuat perintah lembur (SPKL) untuk anggota tim dan
 * melihat riwayatnya. Pembuatannya lewat POST /api/lembur/perintah (bukan
 * Server Action; lihat catatan di route itu).
 */
export default async function KepalaTimPage({
  searchParams,
}: {
  searchParams: Promise<{ hal?: string; per?: string }>;
}) {
  const { hal, per } = await searchParams;

  const akun = await getSessionAccount();
  const authUser: AuthUser | null =
    akun && { nip: akun.nip, role: akun.role, satuanKerja: akun.satuanKerja, aktif: true };
  if (!authUser || !canBukaHalamanPerintahLembur(authUser)) {
    return <AksesDitolak pesan="Halaman ini khusus Kepala Tim dan Pimpinan." />;
  }

  // Satker dari tabel Pegawai (bukan User.satuanKerja), sama dengan route kirim.
  const kepala = await prisma.pegawai.findUnique({
    where: { nip: authUser.nip },
    select: { id: true, nama: true, satuanKerja: true },
  });
  if (!kepala) {
    return <AksesDitolak pesan="Data pegawai untuk akun ini belum ada, jadi tim dan satuan kerjanya belum diketahui." />;
  }
  const berlakuMulai = berlakuMulaiSpkl(kepala.satuanKerja);
  if (!berlakuMulai) {
    return <AksesDitolak pesan={`SPKL belum diaktifkan untuk satker ${kepala.satuanKerja}.`} />;
  }

  const sekarang = new Date();
  const hariIni = tanggalIsoWib(sekarang);
  const [tahunIni, bulanIni] = hariIni.split("-").map(Number);
  const filterKepala = { kepalaTim: { nip: authUser.nip }, status: "TERKIRIM" as const };
  // Riwayat juga memuat perintah yang DIBATALKAN (keputusan user 2026-12-01),
  // supaya jejaknya terlihat; metrik "Perintah terkirim" tetap hanya TERKIRIM.
  const filterRiwayat = {
    kepalaTim: { nip: authUser.nip },
    status: { in: ["TERKIRIM" as const, "DIBATALKAN" as const] },
  };

  const [anggota, totalTerkirim, totalRiwayat, hariIniRows, rekapTerakhir, rekapTerkunci] = await Promise.all([
    anggotaTimUntuk(prisma, { nip: authUser.nip }),
    prisma.perintahLembur.count({ where: filterKepala }),
    prisma.perintahLembur.count({ where: filterRiwayat }),
    prisma.perintahLembur.findMany({
      where: { ...filterKepala, tanggal: tanggalDb(hariIni) },
      // Anggota yang dikeluarkan (terkirim null) tidak dihitung.
      select: { _count: { select: { anggota: { where: { terkirim: true } } } } },
    }),
    // Kapan presensi periode berjalan terakhir ditarik/diperbarui untuk satker ini.
    prisma.rekapPresensiPeriode.aggregate({
      where: {
        periodeBulan: bulanIni,
        periodeTahun: tahunIni,
        pegawai: { satuanKerja: kepala.satuanKerja },
      },
      _max: { updatedAt: true },
    }),
    // Rekap unit bulan ini sudah dikirim ke PPABP -> perintah terkunci.
    satkerPeriodeTerkunci(prisma, [{ bulan: bulanIni, tahun: tahunIni }], "APA_PUN"),
  ]);

  const paginasi = hitungPaginasi(totalRiwayat, hal, per);
  const riwayat = await prisma.perintahLembur.findMany({
    where: filterRiwayat,
    orderBy: [{ tanggal: "desc" }, { dikirimPada: "desc" }],
    skip: paginasi.mulai,
    take: paginasi.perHalaman,
    select: {
      id: true,
      tanggal: true,
      nomorSurat: true,
      dikirimPada: true,
      dokumenTteId: true,
      status: true,
      updatedAt: true,
      uraianTugas: true,
      alasanBatal: true,
      diubahPada: true,
      anggota: {
        where: { terkirim: true },
        select: { pegawaiId: true, jamDiperintahkan: true, pegawai: { select: { nama: true } } },
      },
    },
  });

  // Ubah/batal: hanya perintah HARI INI, sebelum 15.00 WIB, unit belum
  // mengirim rekap, dan TTE lembur mati (server memeriksa ulang semuanya).
  const unitTerkunci = rekapTerkunci.has(kunciSatkerPeriode(kepala.satuanKerja, bulanIni, tahunIni));
  const bolehUbahHariIni = !TTE_LEMBUR_AKTIF && !unitTerkunci && bolehUbahPerintah(hariIni, sekarang).boleh;
  const batasHariIniMs = new Date(`${hariIni}T15:00:00.000+07:00`).getTime();
  const pilihanTim = buatPilihanAnggota(anggota.map((a) => ({ id: a.id, nama: namaCetakPegawai(a) })));
  const paramPaginasi = new URLSearchParams();

  const ditarikPada = rekapTerakhir._max.updatedAt;
  const peringatanPresensi: PeringatanPresensi | null = ditarikPada
    ? {
        periode: `${tahunIni}-${String(bulanIni).padStart(2, "0")}`,
        labelPeriode: `${NAMA_BULAN[bulanIni - 1]} ${tahunIni}`,
        ditarikPada: waktuWibTeks(ditarikPada),
      }
    : null;

  const jumlahHariIni = hariIniRows.length;
  const anggotaHariIni = hariIniRows.reduce((s, r) => s + r._count.anggota, 0);
  const belumBerlaku = hariIni < berlakuMulai;

  const jamHalaman = riwayat.reduce((n, p) => n + p.anggota.reduce((s, a) => s + a.jamDiperintahkan, 0), 0);

  return (
    <main className={`${HALAMAN} space-y-4`}>
      <KartuKepalaLembur
        judul="Perintah Lembur"
        satuanKerja={kepala.satuanKerja}
        keterangan={
          <>
            Buat perintah lembur untuk anggota tim dan pantau riwayatnya.
            {!TTE_LEMBUR_AKTIF && (
              <>
                {" "}
                Kirim perintah tanpa tanda tangan elektronik. SPKL harian dibentuk otomatis pukul 15.00 WIB dan
                setelahnya tidak bisa diubah.
              </>
            )}
          </>
        }
      >
        <RingkasanLembur
          label="Ringkasan perintah lembur"
          metrik={[
            { judul: "Perintah terkirim", nilai: totalTerkirim, sub: "seluruh riwayat", nada: "biru" },
            { judul: "Perintah hari ini", nilai: jumlahHariIni, sub: tanggalIsoTeks(hariIni) },
            { judul: "Anggota hari ini", nilai: anggotaHariIni, sub: "orang diperintahkan" },
            { judul: "Total jam", nilai: jamHalaman, sub: "riwayat di halaman ini" },
          ]}
        />
        {/* Angka hari ini sudah ada di kartu metrik dan sisa waktu kirim ada di
            samping input tanggal - banner ringkasan dihapus supaya tidak dobel. */}
        {belumBerlaku && (
          <p className="mt-4 rounded-xl border border-line bg-surface-2/60 px-4 py-3 text-sm text-ink-2">
            SPKL di satuan kerja ini berlaku mulai {tanggalIsoTeks(berlakuMulai)}.
          </p>
        )}
      </KartuKepalaLembur>

      <FormPerintahLembur
        tteAktif={TTE_LEMBUR_AKTIF}
        anggota={buatPilihanAnggota(anggota.map((a) => ({ id: a.id, nama: namaCetakPegawai(a) })))}
        hariIni={hariIni}
        berlakuMulai={berlakuMulai}
        serverNowMs={sekarang.getTime()}
        peringatanPresensi={peringatanPresensi}
        namaPenandatangan={namaCetakPegawai(kepala)}
        satuanKerja={kepala.satuanKerja}
      />

      <section className="card overflow-hidden" aria-labelledby="riwayat-judul">
        <div className="px-5 pt-5 pb-4">
          <h2 id="riwayat-judul" className="text-base font-bold text-ink">
            Riwayat perintah ({totalRiwayat})
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {totalRiwayat} perintah atas nama Anda. Perintah hari ini bisa diubah atau dibatalkan sampai 15.00 WIB.
          </p>
        </div>

        {riwayat.length === 0 ? (
          <div className="border-t border-line-2 p-8 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-muted">
              <FiInbox className="size-6" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-sm font-bold text-ink">Belum ada perintah lembur terkirim</h3>
            <p className="mx-auto mt-1 max-w-sm text-xs text-muted">
              Belum ada perintah lembur terkirim atas nama Anda. Perintah baru muncul di sini setelah berhasil
              dikirim.
            </p>
          </div>
        ) : (
        <div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-line bg-surface-2 text-xs font-bold uppercase tracking-wide text-muted">
                  <th className="px-3 py-2.5">No.</th>
                  <th className="px-3 py-2.5">Tanggal lembur</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="col-nama px-3 py-2.5">Nomor surat</th>
                  <th className="px-3 py-2.5">Anggota</th>
                  <th className="px-3 py-2.5">Total jam</th>
                  <th className="px-3 py-2.5">Terkirim</th>
                  <th className="px-3 py-2.5">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {riwayat.map((p, i) => {
                  const tanggalIso = p.tanggal.toISOString().slice(0, 10);
                  const batal = p.status === "DIBATALKAN";
                  return (
                  <tr key={p.id} className={`border-b border-line-2 ${batal ? "text-muted" : ""}`}>
                    <td className="px-3 py-2.5 font-mono text-xs text-muted">{paginasi.mulai + i + 1}</td>
                    <td className="px-3 py-2.5 font-mono text-ink-2">
                      {tanggalIsoTeks(p.tanggal.toISOString().slice(0, 10))}
                    </td>
                    <td className="px-3 py-2.5">
                      {batal ? (
                        <span className="chip chip-draft" title={p.alasanBatal ?? undefined}>
                          <FiXCircle className="size-3.5" aria-hidden="true" />
                          Dibatalkan
                        </span>
                      ) : (
                        <span className="chip chip-ok">
                          <FiCheckCircle className="size-3.5" aria-hidden="true" />
                          Terkirim
                        </span>
                      )}
                      {!batal && p.diubahPada && (
                        <span className="mt-0.5 block text-[11px] text-muted">diubah {waktuWibTeks(p.diubahPada)}</span>
                      )}
                    </td>
                    <td className="col-nama px-3 py-2.5 font-mono text-xs text-ink-2">{p.nomorSurat ?? "-"}</td>
                    {/* Perintah batal: anggotanya sudah dikeluarkan semua, jadi
                        angka 0 menyesatkan - tampil "-". */}
                    <td className="px-3 py-2.5 font-mono text-ink-2">{batal ? "-" : p.anggota.length}</td>
                    <td className="px-3 py-2.5 font-mono font-semibold text-ink">
                      {batal ? "-" : p.anggota.reduce((s, a) => s + a.jamDiperintahkan, 0)}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs text-ink-2">
                      {p.dikirimPada ? waktuWibTeks(p.dikirimPada) : "-"}
                    </td>
                    <td className="px-3 py-2.5">
                      {batal ? (
                        <span className="text-xs text-muted">{p.alasanBatal ? `Alasan: ${p.alasanBatal}` : "-"}</span>
                      ) : (
                      <div className="flex items-center justify-center gap-2">
                        <a
                          href={`/berkas/spkl-harian?${new URLSearchParams({
                            tanggal: p.tanggal.toISOString().slice(0, 10),
                            satker: kepala.satuanKerja,
                          }).toString()}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Buka SPKL"
                          data-tip="Buka SPKL"
                          className="tip inline-grid size-9 place-items-center rounded-xl border border-line bg-surface text-ink-2 transition active:scale-95 motion-reduce:active:scale-100 hover:border-biru/50 hover:text-biru focus-visible:outline-2 focus-visible:outline-biru"
                        >
                          <FiFileText className="size-4" aria-hidden="true" />
                        </a>
                        {TTE_LEMBUR_AKTIF && p.dokumenTteId && (
                          <a
                            href={`/berkas/tte/${p.dokumenTteId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Buka surat tugas"
                            data-tip="Buka surat tugas"
                            className="tip inline-grid size-9 place-items-center rounded-xl border border-line bg-surface text-ink-2 transition active:scale-95 motion-reduce:active:scale-100 hover:border-biru/50 hover:text-biru focus-visible:outline-2 focus-visible:outline-biru"
                          >
                            <FiExternalLink className="size-4" aria-hidden="true" />
                          </a>
                        )}
                        {bolehUbahHariIni && tanggalIso === hariIni && (
                          <AksiRiwayatPerintah
                            perintahId={p.id}
                            versi={p.updatedAt.toISOString()}
                            tanggalTeks={tanggalIsoTeks(tanggalIso)}
                            uraianTugas={p.uraianTugas}
                            anggotaAwal={p.anggota.map((a) => ({
                              pegawaiId: a.pegawaiId,
                              nama: namaCetakPegawai(a.pegawai),
                              jam: a.jamDiperintahkan,
                            }))}
                            pilihan={pilihanTim}
                            batasMs={batasHariIniMs}
                            serverNowMs={sekarang.getTime()}
                          />
                        )}
                      </div>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="border-t border-line-2 px-4 py-3 sm:px-6">
            <Paginasi
              basePath="/kepala-tim"
              params={paramPaginasi}
              info={paginasi}
              totalBaris={totalRiwayat}
              labelBaris="perintah"
            />
          </div>
        </div>
        )}
      </section>
    </main>
  );
}
