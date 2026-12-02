"use client";

import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import type { KalkulasiMassalFormState } from "./actions";

const INITIAL_STATE: KalkulasiMassalFormState = {};

type Komponen = "TUKIN" | "UANG_MAKAN";

export function KalkulasiMassalForm({
  satuanKerja,
  periodeBulan,
  periodeTahun,
  jumlahBelumPunyaPredikat,
  namaBulan,
  tanpaKartu = false,
  terkunciTukin = false,
  terkunciUangMakan = false,
}: {
  satuanKerja: string;
  periodeBulan: number;
  periodeTahun: number;
  jumlahBelumPunyaPredikat: number;
  namaBulan: string;
  /** Dipasang di dalam kartu Tahap 2 sebagai baris aksi: tanpa `card`. */
  tanpaKartu?: boolean;
  /** Komponen yang sudah terkirim tidak bisa dihitung ulang (server juga menolaknya). */
  terkunciTukin?: boolean;
  terkunciUangMakan?: boolean;
}) {
  const [state, setState] = useState<KalkulasiMassalFormState>(INITIAL_STATE);
  const [pending, setPending] = useState<Komponen | null>(null);
  const router = useRouter();
  const belumLengkap = jumlahBelumPunyaPredikat > 0;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    // Tombol yang ditekan menentukan komponennya (Tukin atau Uang Makan &
    // Lembur) - lihat kalkulasiMassalTukinUangMakanAction.
    const pengirim = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const komponen: Komponen = pengirim?.value === "TUKIN" ? "TUKIN" : "UANG_MAKAN";

    setPending(komponen);
    setState({});

    try {
      const formData = new FormData(event.currentTarget);
      formData.set("komponen", komponen);
      // Persetujuan "tanpa predikat lengkap" hanya berarti untuk Tukin.
      if (komponen !== "TUKIN") formData.delete("lanjutkanTanpaLengkap");
      const res = await fetch("/api/kasubag/kalkulasi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(formData.entries())),
      });

      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        setState({
          error:
            res.status === 502 || res.status === 504
              ? `Waktu tunggu server habis (HTTP ${res.status}). Kalkulasi mungkin masih berjalan; periksa hasil periode ini sebelum mencoba lagi.`
              : `Server tidak mengembalikan hasil kalkulasi (HTTP ${res.status}). Periksa hasil periode ini sebelum mencoba lagi.`,
        });
        return;
      }

      const hasil = (await res.json()) as KalkulasiMassalFormState;
      setState(hasil);
      if (hasil.ringkasan) router.refresh();
    } catch {
      setState({
        error:
          "Gagal menghubungi server saat menghitung. Periksa hasil periode ini sebelum mencoba lagi.",
      });
    } finally {
      setPending(null);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={tanpaKartu ? "mt-3 rounded-xl border border-line-2 bg-surface-2 p-3.5" : "card mt-4 p-4"}
    >
      <input type="hidden" name="satuanKerja" value={satuanKerja} />
      <input type="hidden" name="periodeBulan" value={periodeBulan} />
      <input type="hidden" name="periodeTahun" value={periodeTahun} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-ink">Ajukan kalkulasi Tukin, Uang Makan, dan Uang Lembur</p>
          <p className="text-xs text-muted">
            Periode {periodeBulan}/{periodeTahun}. Dihitung terpisah: Uang Makan &amp; Lembur tidak menunggu
            predikat kinerja.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="submit"
            name="komponen"
            value="UANG_MAKAN"
            disabled={pending !== null || terkunciUangMakan}
            title={terkunciUangMakan ? "Uang Makan & Lembur sudah dikirim dan terkunci" : undefined}
            className="btn btn-secondary"
          >
            {pending === "UANG_MAKAN" ? "Menghitung..." : terkunciUangMakan ? "Uang Makan & Lembur terkunci" : "Hitung Uang Makan & Lembur"}
          </button>
          <button
            type="submit"
            name="komponen"
            value="TUKIN"
            disabled={pending !== null || terkunciTukin}
            title={terkunciTukin ? "Tukin sudah dikirim dan terkunci" : undefined}
            className="btn btn-primary"
          >
            {pending === "TUKIN" ? "Menghitung..." : terkunciTukin ? "Tukin terkunci" : "Hitung Tukin"}
          </button>
        </div>
      </div>

      {belumLengkap && !terkunciTukin && (
        <label className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-gold-tint p-3 text-xs text-ink-2 dark:border-amber-800">
          <input type="checkbox" name="lanjutkanTanpaLengkap" value="1" className="mt-0.5 shrink-0" />
          <span>
            <strong>{jumlahBelumPunyaPredikat} pegawai belum punya predikat kinerja.</strong> Centang untuk tetap
            menghitung <strong>Tukin</strong> - Tukin mereka dilewati <em>sekali ini saja</em>, dan tetap
            terhitung sebagai anggota unit. Uang makan &amp; lembur mereka tetap dihitung tanpa centang ini.
            <span className="mt-1 block text-muted">
              Kalau orangnya memang sudah tidak seharusnya dihitung di unit ini, pakai{" "}
              <strong>Tinjau &amp; Kecualikan</strong> di Tahap 1 - itu berlaku untuk seluruh periode dan
              alasannya tercatat.
            </span>
          </span>
        </label>
      )}

      {state.success && <p className="mt-3 text-sm font-semibold text-green">{state.success}</p>}
      {state.peringatan && (
        <p className="mt-3 rounded-lg border border-amber-300 bg-gold-tint p-3 text-sm font-medium text-ink-2 dark:border-amber-800">
          {state.peringatan}
        </p>
      )}
      {state.error && <p className="mt-3 text-sm font-medium text-red">{state.error}</p>}
      {state.ringkasan && state.ringkasan.detailSebagian.length > 0 && (
        <div className="mt-3 rounded-lg bg-gold-tint p-3 text-xs text-ink-2">
          <p className="font-semibold">
            {state.ringkasan.detailSebagian.length} catatan pegawai yang terhitung sebagian atau dengan aturan khusus:
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {state.ringkasan.detailSebagian.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </div>
      )}

      {state.ringkasan && state.ringkasan.dilewatiPredikat > 0 && (
        <p className="mt-3 text-xs text-muted">
          Tukin {state.ringkasan.dilewatiPredikat} pegawai dilewati karena predikat kinerja belum ada.
        </p>
      )}
      {state.ringkasan && state.ringkasan.detailDilewati.length > 0 && (
        <div className="mt-3 rounded-lg border border-line-2 bg-surface-2 p-3 text-xs text-muted">
          <p className="font-semibold text-ink-2">
            {state.ringkasan.detailDilewati.length} pegawai dilewati (tidak ada yang tersimpan untuk komponen ini):
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {state.ringkasan.detailDilewati.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
