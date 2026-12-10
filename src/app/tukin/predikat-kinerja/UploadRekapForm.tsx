"use client";

import { useActionState, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { uploadRekapPredikatAction, type UploadRekapPredikatFormState } from "./actions";
import { semuaBarisDitolak } from "../../../business-logic/selisihPredikatKinerja";
import { HasilUploadPredikat } from "./HasilUploadPredikat";

const INITIAL_STATE: UploadRekapPredikatFormState = {};

/**
 * Form ini SENGAJA tidak meminta pernyataan periode/unit/penilai sebelum
 * upload. Semuanya diturunkan dari isi file - periode dari baris kepala tiap
 * sheet, unit dari lookup NIP ke tabel Pegawai, penilai dari baris kedua
 * kepala file. Kewenangan tetap dicek PER BARIS di action terhadap satuan
 * kerja pegawainya, jadi file unit lain tetap tidak bisa ditulis walaupun
 * tidak ada dropdown yang menghadangnya di depan.
 */
export function UploadRekapForm() {
  const [state, formAction, pending] = useActionState(uploadRekapPredikatAction, INITIAL_STATE);

  // ==========================================================================
  // FILTER HALAMAN IKUT PINDAH KE PERIODE YANG BARU DIUPLOAD.
  //
  // Masalah yang sama dengan sinkronisasi presensi: upload Juli sementara
  // halaman menampilkan Agustus membuat tabel di bawah tetap kosong, dan yang
  // membacanya menyimpulkan uploadnya gagal.
  //
  // SYARATNYA: hasil uploadnya HANYA SATU periode. Satu file e-Kinerja bisa
  // memuat beberapa sheet dengan periode berbeda-beda; kalau begitu, tidak ada
  // satu periode pun yang layak dipilihkan, dan memindahkan filter ke salah
  // satunya justru menyembunyikan yang lain.
  // ==========================================================================
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const sudahPindah = useRef<string | null>(null);

  const ringkasanPerPeriode = state.ringkasanPerPeriode;
  useEffect(() => {
    if (!ringkasanPerPeriode || ringkasanPerPeriode.length === 0) return;
    // Periode yang SEMUA barisnya ditolak tidak dihitung: tidak ada datanya
    // di tabel, jadi memindahkan filter ke sana cuma menampilkan tabel kosong.
    const periodeUnik = [
      ...new Set(
        ringkasanPerPeriode
          .filter((r) => !semuaBarisDitolak(r))
          .map((r) => `${r.periodeBulan}-${r.periodeTahun}`)
      ),
    ];
    if (periodeUnik.length !== 1) return;

    const kunci = periodeUnik[0];
    if (sudahPindah.current === kunci) return;
    sudahPindah.current = kunci;

    const [bulan, tahun] = kunci.split("-");
    if (searchParams.get("bulan") === bulan && searchParams.get("tahun") === tahun) return;

    const params = new URLSearchParams(searchParams.toString());
    params.set("bulan", bulan);
    params.set("tahun", tahun);
    params.delete("hal");
    router.replace(`${pathname}?${params.toString()}`);
  }, [ringkasanPerPeriode, pathname, router, searchParams]);

  return (
    <div className="card mt-4 p-4">
      <h2 className="text-base font-bold text-navy">Upload Rekap Penilaian e-Kinerja BKN</h2>
      {/* SATU BARIS. Kalimat lamanya mengulang judul di atasnya ("file Rekap
          Penilaian e-Kinerja BKN ... predikat kinerja pegawai") lalu memakai
          dua baris untuk satu keterangan yang benar-benar baru: periodenya
          tidak perlu dipilih. Itu saja yang disisakan. */}
      <p className="mt-0.5 text-sm text-muted">
        Unggah file rekap. Periode dan unit penilai dibaca otomatis dari file.
      </p>

      <form action={formAction} className="mt-3">
        {/* SATU BARIS - dan ini bukan sekadar menyetel `flex`, karena
            baris ini SUDAH flex sejak awal dan tombolnya tetap turun ke
            bawah. Sebabnya `.field-input` membawa `w-full`: kotak berkasnya
            memakan seluruh lebar, jadi tombolnya tidak punya ruang tersisa
            dan dibungkus ke baris berikutnya. `mt-0 w-auto min-w-0 flex-1`
            yang mencabutnya - `w-auto` melepas lebar penuhnya, `flex-1`
            memberinya sisa ruang, `min-w-0` mengizinkannya menyusut di layar
            sempit (kotak flex menolak mengecil di bawah lebar isinya kalau
            tidak disuruh). */}
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="file"
            name="file"
            multiple
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            required
            className="field-input mt-0 w-auto min-w-0 flex-1 py-1.5 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-surface-2 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-ink-2"
          />
          <button type="submit" disabled={pending} className="btn btn-primary shrink-0">
            {pending ? "Memproses..." : "Upload dan Proses"}
          </button>
        </div>
      </form>

      {/*
        Keterangan rinci DILIPAT, bukan dihapus. Isinya menjelaskan perilaku
        yang tidak bisa ditebak dari tampilan (beberapa sheet bulan diproses
        sekaligus, beberapa penilai per unit, file tidak disimpan, predikat
        asing dilewati) - kalau hilang, orang menebaknya sendiri.

        DIPANGKAS 2026-09-10: dua kalimat dicabut karena mengulang yang sudah
        ada di layar, dan unit penilai tidak lagi ditampilkan di mana pun
        (permintaan user).

        2026-09-14: kalimat "upload ulang akan memperbarui..." IKUT MASUK KE
        SINI, tidak dihapus. Ia satu-satunya yang menjawab "kalau saya unggah
        lagi, yang lama hilang tidak?" - pertanyaan yang jawabannya salah
        tebak berarti orang menghapus dulu tanpa perlu. Yang berubah cuma
        tempatnya: di balik lipatan, bukan memakan baris tetap di kartu yang
        justru ingin dibuat pendek.

        Pakai <details> bawaan HTML supaya tetap jalan tanpa JavaScript.
      */}
      <details className="group mt-1.5">
        <summary className="cursor-pointer list-none text-xs font-semibold text-teal-deep underline underline-offset-2">
          Selengkapnya soal cara upload ini bekerja
        </summary>
        <div className="mt-2 space-y-2 text-sm text-muted">
          <p>
            <span className="font-semibold text-ink-2">Upload ulang aman:</span> data yang sama tidak ditulis ulang;
            yang berubah diperbarui, data baru ditambahkan, dan yang sudah ada tidak dihapus.
          </p>
          <p>
            Unduh <span className="font-semibold">Rekap Penilaian</span> periode{" "}
            <span className="font-semibold">Bulanan</span> dari portal e-Kinerja BKN. Kalau satu file berisi beberapa
            sheet bulan (Januari, Februari, dst), <span className="font-semibold">semuanya diproses sekaligus</span> -
            tidak perlu dipisah per bulan.
          </p>
          <p>
            <span className="font-semibold text-ink-2">Bisa pilih beberapa file sekaligus.</span> Satu satuan kerja
            sering dinilai lebih dari satu penilai (mis. Subbagian Tata Usaha dan Biro), masing-masing punya file
            sendiri berisi orang yang berbeda - pilih semuanya dalam satu kali upload.
          </p>
          <p>
            File-nya sendiri <span className="font-semibold text-ink-2">tidak disimpan</span> - yang masuk database cuma
            NIP, periode, dan predikatnya. Predikat yang labelnya tidak dikenali akan dilewati dan dilaporkan, bukan
            ditebak.
          </p>
        </div>
      </details>
      <HasilUploadPredikat state={state} />
    </div>
  );
}
