"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FiEdit2, FiPlus, FiTrash2, FiX } from "react-icons/fi";
import { Modal } from "../../components/feedback/Modal";
import type { AnggotaPilihan } from "../../lib/lembur/pilihanForm";

export interface AnggotaAktif {
  pegawaiId: string;
  nama: string;
  jam: number;
}

/**
 * Tombol Ubah & Batalkan pada satu baris riwayat perintah lembur (keputusan
 * user 2026-12-01). Hanya dirender halaman untuk perintah HARI INI milik
 * pembuatnya yang belum lewat 15.00 WIB dan unitnya belum mengirim rekap -
 * server (/api/lembur/perintah/ubah) tetap memeriksa ulang semuanya.
 *
 * Begitu jam (server) melewati batas, tombolnya hilang sendiri tanpa muat
 * ulang. JSON POST, lalu router.refresh().
 */
export function AksiRiwayatPerintah({
  perintahId,
  versi,
  tanggalTeks,
  uraianTugas,
  anggotaAwal,
  pilihan,
  batasMs,
  serverNowMs,
}: {
  perintahId: string;
  /** updatedAt perintah (ISO) - kunci optimistis. */
  versi: string;
  tanggalTeks: string;
  uraianTugas: string;
  anggotaAwal: readonly AnggotaAktif[];
  /** Seluruh anggota tim yang boleh diberi perintah. */
  pilihan: readonly AnggotaPilihan[];
  /** 15:00:00.000 WIB hari ini, epoch ms. */
  batasMs: number;
  serverNowMs: number;
}) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const selisih = useRef(serverNowMs - Date.now());
  const [lewat, setLewat] = useState(serverNowMs > batasMs);
  useEffect(() => {
    if (lewat) return;
    const t = setInterval(() => {
      if (Date.now() + selisih.current > batasMs) setLewat(true);
    }, 15_000);
    return () => clearInterval(t);
  }, [batasMs, lewat]);

  const [dialog, setDialog] = useState<"ubah" | "batal" | null>(null);
  const [pending, setPending] = useState(false);
  const [galat, setGalat] = useState<string | null>(null);

  // --- isian dialog ubah ---
  const [baris, setBaris] = useState<AnggotaAktif[]>([...anggotaAwal]);
  const [uraian, setUraian] = useState(uraianTugas);
  const [alasan, setAlasan] = useState("");
  const [tambahId, setTambahId] = useState("");

  const bukaUbah = () => {
    setBaris([...anggotaAwal]);
    setUraian(uraianTugas);
    setAlasan("");
    setTambahId("");
    setGalat(null);
    setDialog("ubah");
  };
  const bukaBatal = () => {
    setAlasan("");
    setGalat(null);
    setDialog("batal");
  };
  const tutup = pending ? null : () => setDialog(null);

  const sisaPilihan = useMemo(
    () => pilihan.filter((p) => !baris.some((b) => b.pegawaiId === p.id)),
    [pilihan, baris]
  );

  const ringkasan = useMemo(() => {
    const awal = new Map(anggotaAwal.map((a) => [a.pegawaiId, a.jam]));
    const kini = new Set(baris.map((b) => b.pegawaiId));
    const tambah = baris.filter((b) => !awal.has(b.pegawaiId)).length;
    const keluar = anggotaAwal.filter((a) => !kini.has(a.pegawaiId)).length;
    const jam = baris.filter((b) => awal.has(b.pegawaiId) && awal.get(b.pegawaiId) !== b.jam).length;
    return { tambah, keluar, jam, uraian: uraian.trim() !== uraianTugas.trim() };
  }, [anggotaAwal, baris, uraian, uraianTugas]);
  const adaPerubahan = ringkasan.tambah + ringkasan.keluar + ringkasan.jam > 0 || ringkasan.uraian;

  async function kirim(body: Record<string, unknown>) {
    setPending(true);
    setGalat(null);
    try {
      const res = await fetch("/api/lembur/perintah/ubah", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ perintahId, versi, ...body }),
      });
      const jenis = res.headers.get("content-type") ?? "";
      const json = jenis.includes("application/json") ? ((await res.json()) as { error?: string }) : null;
      if (!res.ok) {
        setGalat(json?.error ?? `Permintaan gagal (HTTP ${res.status}). Muat ulang halaman lalu periksa riwayatnya.`);
        return;
      }
      setDialog(null);
      startRefresh(() => router.refresh());
    } catch {
      setGalat("Gagal menghubungi server. Muat ulang halaman lalu periksa riwayatnya sebelum mencoba lagi.");
    } finally {
      setPending(false);
    }
  }

  if (lewat) return null;
  const sibuk = pending || isRefreshing;

  return (
    <>
      {/* Ikon saja (permintaan user 2026-12-01) - nama tombol lewat aria-label
          & title, supaya tetap terbaca pembaca layar dan saat disorot. */}
      <button
        type="button"
        onClick={bukaUbah}
        disabled={sibuk}
        aria-label="Ubah perintah"
        data-tip="Ubah perintah"
        className="tip inline-grid size-9 place-items-center rounded-xl border border-line bg-surface text-ink-2 transition active:scale-95 motion-reduce:active:scale-100 hover:border-biru/50 hover:text-biru focus-visible:outline-2 focus-visible:outline-biru disabled:opacity-50"
      >
        <FiEdit2 className="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={bukaBatal}
        disabled={sibuk}
        aria-label="Batalkan perintah"
        data-tip="Batalkan perintah"
        className="tip inline-grid size-9 place-items-center rounded-xl border border-line bg-surface text-ink-2 transition active:scale-95 motion-reduce:active:scale-100 hover:border-red/50 hover:text-red focus-visible:outline-2 focus-visible:outline-biru disabled:opacity-50"
      >
        <FiTrash2 className="size-4" aria-hidden="true" />
      </button>

      {/* ---------------- UBAH ---------------- */}
      <Modal
        terbuka={dialog === "ubah"}
        judul={`Ubah perintah lembur · ${tanggalTeks}`}
        subjudul="Bisa diubah sampai pukul 15.00 WIB hari ini."
        onTutup={tutup}
        aksi={
          <>
            <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => setDialog(null)}>
              Batal
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={pending || !adaPerubahan || baris.length === 0}
              onClick={() =>
                kirim({
                  action: "ubah",
                  uraianTugas: uraian,
                  anggota: baris.map((b) => ({ pegawaiId: b.pegawaiId, jam: b.jam })),
                  alasan,
                })
              }
            >
              {pending ? "Menyimpan..." : "Simpan perubahan"}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-left">
          <div>
            <label htmlFor={`uraian-${perintahId}`} className="field-label">
              Uraian tugas
            </label>
            <textarea
              id={`uraian-${perintahId}`}
              value={uraian}
              onChange={(e) => setUraian(e.target.value)}
              rows={2}
              maxLength={1000}
              className="field-input mt-1 w-full"
            />
          </div>

          <div>
            <p className="field-label">Anggota &amp; jam lembur</p>
            <ul className="mt-1 divide-y divide-line-2 rounded-lg border border-line">
              {baris.map((b, i) => (
                <li key={b.pegawaiId} className="flex items-center gap-2 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{b.nama}</span>
                  <label className="sr-only" htmlFor={`jam-${perintahId}-${b.pegawaiId}`}>
                    Jam lembur {b.nama}
                  </label>
                  <input
                    id={`jam-${perintahId}-${b.pegawaiId}`}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={24}
                    step={1}
                    value={Number.isFinite(b.jam) ? b.jam : ""}
                    onChange={(e) => {
                      const jam = e.target.value === "" ? NaN : Number(e.target.value);
                      setBaris((lama) => lama.map((x, j) => (j === i ? { ...x, jam } : x)));
                    }}
                    className="field-input w-16 text-center font-mono"
                  />
                  <span className="text-xs text-muted">jam</span>
                  {baris.length > 1 ? (
                    <button
                      type="button"
                      aria-label={`Keluarkan ${b.nama}`}
                      onClick={() => setBaris((lama) => lama.filter((_, j) => j !== i))}
                      className="btn btn-ghost btn-sm text-red"
                    >
                      <FiX className="size-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <span className="w-8" aria-hidden="true" />
                  )}
                </li>
              ))}
            </ul>
            {baris.length === 1 && (
              <p className="mt-1 text-xs text-muted">
                Tinggal satu anggota. Untuk menghapus semuanya, pakai <strong>Batalkan</strong>.
              </p>
            )}
          </div>

          {sisaPilihan.length > 0 && (
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <label htmlFor={`tambah-${perintahId}`} className="field-label">
                  Tambah anggota
                </label>
                <select
                  id={`tambah-${perintahId}`}
                  value={tambahId}
                  onChange={(e) => setTambahId(e.target.value)}
                  className="field-input mt-1 w-full"
                >
                  <option value="">Pilih anggota tim</option>
                  {sisaPilihan.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nama} {p.penanda}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={!tambahId}
                onClick={() => {
                  const p = pilihan.find((x) => x.id === tambahId);
                  if (!p) return;
                  setBaris((lama) => [...lama, { pegawaiId: p.id, nama: p.nama, jam: 1 }]);
                  setTambahId("");
                }}
                className="btn btn-secondary btn-sm"
              >
                <FiPlus className="size-3.5" aria-hidden="true" />
                Tambah
              </button>
            </div>
          )}

          <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-ink-2" aria-live="polite">
            Perubahan: <span className="font-mono">+{ringkasan.tambah}</span> anggota,{" "}
            <span className="font-mono">{ringkasan.keluar}</span> dikeluarkan, jam berubah{" "}
            <span className="font-mono">{ringkasan.jam}</span>
            {ringkasan.uraian ? ", uraian berubah" : ""}.
          </p>

          <div>
            <label htmlFor={`alasan-ubah-${perintahId}`} className="field-label">
              Alasan <span className="font-normal text-muted">(opsional)</span>
            </label>
            <input
              id={`alasan-ubah-${perintahId}`}
              value={alasan}
              onChange={(e) => setAlasan(e.target.value)}
              maxLength={500}
              className="field-input mt-1 w-full"
            />
          </div>
          <p className="text-xs text-muted">
            Kalau presensi hari ini sudah ditarik, jam lembur yang dibayar baru mengikuti perubahan ini setelah presensi
            ditarik ulang.
          </p>
          {galat && (
            <p role="alert" className="border-l-4 border-l-red bg-red-tint px-3 py-2 text-xs font-medium text-red">
              {galat}
            </p>
          )}
        </div>
      </Modal>

      {/* ---------------- BATAL ---------------- */}
      <Modal
        terbuka={dialog === "batal"}
        nada="bahaya"
        judul="Batalkan perintah lembur?"
        subjudul={tanggalTeks}
        onTutup={tutup}
        aksi={
          <>
            <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => setDialog(null)}>
              Kembali
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={pending || alasan.trim().length === 0}
              onClick={() => kirim({ action: "batal", alasan })}
            >
              {pending ? "Membatalkan..." : "Ya, batalkan perintah"}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-left">
          <p>
            <strong className="font-mono">{anggotaAwal.length}</strong> anggota tidak lagi diperintahkan lembur pada{" "}
            {tanggalTeks}, dan jam lembur mereka tidak dibayar. Jejak perintahnya tetap tercatat.
          </p>
          <p className="text-xs text-muted">
            Kalau presensi hari ini sudah ditarik, pembatalan baru berpengaruh ke jam lembur yang dibayar setelah
            presensi ditarik ulang.
          </p>
          <div>
            <label htmlFor={`alasan-batal-${perintahId}`} className="field-label">
              Alasan pembatalan <span className="text-red">*</span>
            </label>
            <textarea
              id={`alasan-batal-${perintahId}`}
              value={alasan}
              onChange={(e) => setAlasan(e.target.value)}
              rows={2}
              maxLength={500}
              required
              className="field-input mt-1 w-full"
            />
          </div>
          {galat && (
            <p role="alert" className="border-l-4 border-l-red bg-red-tint px-3 py-2 text-xs font-medium text-red">
              {galat}
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}
