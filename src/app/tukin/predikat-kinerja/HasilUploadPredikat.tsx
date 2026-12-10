import Link from "next/link";
import { RiErrorWarningLine } from "react-icons/ri";
import { IoMdCheckmark } from "react-icons/io";
import { NAMA_BULAN } from "../../../lib/format/bulan";
import { semuaBarisDitolak } from "../../../business-logic/selisihPredikatKinerja";
import type { UploadRekapPredikatFormState } from "./actions";

/**
 * Tampilan hasil upload Rekap Penilaian - presentasi murni, tidak punya state
 * dan tidak memanggil apa pun. Seluruh isinya datang dari state action.
 */

const ALASAN_TERKUNCI = "rekap Tukin sudah dikirim ke PPABP (terkunci), minta PPABP mengembalikannya dulu";

function namaPeriode(bulan: number, tahun: number): string {
  return `${NAMA_BULAN[bulan - 1] ?? bulan} ${tahun}`;
}

export function HasilUploadPredikat({ state }: { state: UploadRekapPredikatFormState }) {
  return (
    <>
      {state.error && <p className="mt-3 text-sm font-medium text-red">{state.error}</p>}
      {/* HIJAU HANYA kalau tidak ada unit yang datanya kurang dan tidak ada
          periode yang seluruhnya ditolak. "Berhasil" berwarna hijau tepat di
          atas peringatan kuning membuat orang berhenti membaca di baris
          pertama - padahal yang kurang justru data yang belum masuk. */}
      {state.success && (
        <p
          className={`mt-3 text-sm font-semibold ${
            state.kelengkapan?.some((k) => !k.terkunci && k.belumPunya > 0) ||
            state.ringkasanPerPeriode?.some((r) => semuaBarisDitolak(r))
              ? "text-ink-2"
              : "text-green"
          }`}
        >
          {state.success}
        </p>
      )}

      {/* PERIODE YANG SEMUA BARISNYA DITOLAK. Dulu periode ini hilang begitu
          saja dari laporan (tidak ada yang tersimpan, jadi tidak ada barisnya),
          dan yang membaca mengira bulan itu ikut masuk. */}
      {state.ringkasanPerPeriode
        ?.filter((r) => semuaBarisDitolak(r))
        .map((r) => (
          <div
            key={`ditolak-${r.namaFile}-${r.namaSheet}-${r.periodeBulan}-${r.periodeTahun}`}
            className="mt-3 rounded-lg border-l-4 border-l-gold bg-gold-tint p-3 text-sm"
          >
            <p className="flex items-start gap-1 font-semibold text-gold-deep">
              <RiErrorWarningLine aria-hidden className="mt-0.5 shrink-0" />
              <span>
                {namaPeriode(r.periodeBulan, r.periodeTahun)}: <span className="font-mono">0</span> tersimpan -{" "}
                {r.terkunci > 0
                  ? ALASAN_TERKUNCI
                  : r.ditolak.map((d) => `${d.alasan} (${d.jumlah} baris)`).join("; ") || "semua baris ditolak"}
              </span>
            </p>
            {r.terkunci > 0 && (
              <p className="mt-1 text-xs text-ink-2">
                <span className="font-mono">{r.terkunciSama}</span> sama dengan yang tersimpan,{" "}
                <span className="font-mono">{r.terkunciBerbeda}</span> berbeda
              </p>
            )}
            {r.terkunci > 0 && r.ditolak.length > 0 && (
              <p className="mt-1 text-xs text-ink-2">
                Ditolak juga: {r.ditolak.map((d) => `${d.alasan} (${d.jumlah} baris)`).join("; ")}
              </p>
            )}
            <p className="mt-1 text-xs text-muted">{r.namaSheet}</p>
          </div>
        ))}

      {/* VERIFIKASI KELENGKAPAN - inti dari upload beberapa file. Muncul
          langsung setelah upload supaya file penilai yang belum masuk
          ketahuan saat itu juga, bukan nanti waktu kalkulasi. */}
      {state.kelengkapan?.map((k) =>
        k.terkunci ? (
          // Periode terkunci cukup satu baris: tidak ada yang bisa ditagih
          // atau ditambah selama rekapnya masih di PPABP.
          <p
            key={`${k.periode}-${k.satuanKerja}`}
            className="mt-3 rounded-lg border border-line bg-surface-2 p-3 text-sm text-ink-2"
          >
            <span className="font-semibold text-ink">
              <span className="font-mono">{k.sudahPunya}</span> dari <span className="font-mono">{k.totalAktif}</span>{" "}
              data kinerja ditemukan
            </span>{" "}
            &middot; {k.satuanKerja} &middot; periode {k.periode} &middot; terkunci (sudah dikirim ke PPABP)
          </p>
        ) : (
          <div
            key={`${k.periode}-${k.satuanKerja}`}
            className={`mt-3 rounded-lg p-3 text-sm ${
              k.belumPunya === 0 ? "border border-line bg-surface-2" : "border-l-4 border-l-gold bg-gold-tint"
            }`}
          >
            {/* ANGKA KELENGKAPAN DULUAN, baru nama unitnya. Yang dicari orang
                sesudah mengunggah adalah "kurang berapa" - bukan konfirmasi
                nama unit yang barusan dia pilih sendiri. */}
            <p className="text-[15px] font-extrabold text-ink">
              {k.sudahPunya} dari {k.totalAktif} data kinerja ditemukan
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {k.satuanKerja} &middot; periode {k.periode}
              {k.jumlahDikecualikan > 0 && (
                <> &middot; {k.jumlahDikecualikan} pegawai dikecualikan, tidak ikut dihitung</>
              )}
            </p>

            {k.belumPunya > 0 ? (
              <>
                <p className="mt-2.5 flex items-center gap-1 font-semibold text-gold-deep">
                  <RiErrorWarningLine aria-hidden className="shrink-0" /> {k.belumPunya} pegawai belum memiliki
                  predikat kinerja
                </p>
                <p className="mt-0.5 text-xs text-ink-2">
                  Periksa kembali data SKP sebelum melanjutkan perhitungan. Kalau unit ini dinilai lebih dari satu
                  penilai, kemungkinan besar berkas penilai lain belum diunggah.
                </p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-ink-2">
                  {k.contohBelum.map((p) => (
                    <li key={p.nama}>
                      {p.nama}
                      {/* Pejabat pimpinan tinggi ditandai: penilaiannya datang
                          dari penilai di ATAS unit, jadi menagihnya ke penilai
                          unit ini tidak akan pernah menghasilkan berkasnya.
                          Spasi NYATA di antara nama dan chip - margin saja
                          membuat teks yang disalin/dibaca pembaca layar
                          menempel. */}
                      {p.pejabatPimpinanTinggi && (
                        <>
                          {" "}
                          <span className="ml-1.5 chip chip-wait align-middle">pejabat pimpinan tinggi</span>
                        </>
                      )}
                    </li>
                  ))}
                  {k.belumPunya > k.contohBelum.length && (
                    <li className="text-muted">...dan {k.belumPunya - k.contohBelum.length} pegawai lainnya</li>
                  )}
                </ul>
              </>
            ) : (
              <p className="mt-2 flex items-start gap-1 font-semibold text-green">
                <IoMdCheckmark aria-hidden className="mt-1 shrink-0" />
                <span>Lengkap - semua pegawai yang ikut dihitung periode ini sudah punya predikat.</span>
              </p>
            )}

            {k.sumberPenilaian.length > 0 && (
              <p className="mt-2 border-t border-line-2 pt-2 text-xs text-muted">
                Sumber penilaian yang sudah masuk: {k.sumberPenilaian.join(", ")}
              </p>
            )}
          </div>
        )
      )}

      {state.ringkasanPerPeriode && state.ringkasanPerPeriode.some((r) => !semuaBarisDitolak(r)) && (
        <div className="mt-3 space-y-2">
          {state.ringkasanPerPeriode
            .filter((r) => !semuaBarisDitolak(r))
            .map((r) => (
              <div
                key={`${r.namaFile}-${r.namaSheet}-${r.periodeBulan}-${r.periodeTahun}`}
                className="rounded-lg border border-line bg-surface-2 p-3 text-sm"
              >
                <p className="text-ink-2">
                  <span className="font-semibold text-ink">{namaPeriode(r.periodeBulan, r.periodeTahun)}</span>
                  <span className="text-muted"> - {r.namaSheet}</span>
                  {r.unitPenilaian && <span className="text-muted"> - penilai: {r.unitPenilaian}</span>}
                </p>
                <p className="mt-1.5 text-ink-2">
                  <span className="font-mono font-semibold">{r.jumlahTersimpan}</span> baru/berubah,{" "}
                  <span className="font-mono font-semibold">{r.jumlahSama}</span> sama (tidak ditulis ulang)
                  {r.jumlahKembarDigabung > 0 && (
                    <span className="text-muted">
                      {" "}
                      - <span className="font-mono">{r.jumlahKembarDigabung}</span> baris kembar digabung
                    </span>
                  )}
                </p>
                {r.jumlahMenimpaManual > 0 && (
                  <p className="mt-1 text-xs text-gold-deep">
                    <span className="font-mono">{r.jumlahMenimpaManual}</span> input manual ditimpa predikat dari file
                    BKN.
                  </p>
                )}
                {r.terkunci > 0 && (
                  <p className="mt-1 text-xs text-ink-2">
                    <span className="font-mono">{r.terkunci}</span> baris di unit yang rekap Tukin-nya terkunci tidak
                    ditulis (<span className="font-mono">{r.terkunciSama}</span> sama,{" "}
                    <span className="font-mono">{r.terkunciBerbeda}</span> berbeda).
                  </p>
                )}
                {r.perSatuanKerja.length > 0 && (
                  <ul className="mt-1.5 space-y-1 text-ink-2">
                    {r.perSatuanKerja.map((s) => (
                      <li key={s.satuanKerja}>
                        {s.satuanKerja}: <span className="font-semibold">{s.jumlah} pegawai</span>
                      </li>
                    ))}
                  </ul>
                )}
                {r.perPredikat.length > 0 && (
                  <p className="mt-1.5 text-ink-2">
                    Sebaran predikat: {r.perPredikat.map((p) => `${p.predikat} (${p.jumlah})`).join(", ")}
                  </p>
                )}
              </div>
            ))}
        </div>
      )}

      {state.sheetDilewati && state.sheetDilewati.length > 0 && (
        <div className="mt-3 rounded-lg bg-gold-tint px-3 py-2">
          <p className="text-xs font-bold uppercase tracking-wide text-gold-deep">Sheet yang dilewati</p>
          <ul className="mt-1.5 space-y-1 text-sm text-ink-2">
            {state.sheetDilewati.map((s) => (
              <li key={s.namaSheet}>
                <span className="font-semibold">{s.namaSheet}</span> - {s.alasan}
              </li>
            ))}
          </ul>
        </div>
      )}

      {state.dilewati && state.dilewati.length > 0 && (
        <div className="mt-3 rounded-lg bg-gold-tint px-3 py-2">
          <p className="text-xs font-bold uppercase tracking-wide text-gold-deep">Baris yang dilewati</p>
          <ul className="mt-1.5 space-y-1 text-sm text-ink-2">
            {state.dilewati.map((d) => (
              <li key={d.alasan}>
                <span className="font-semibold">{d.jumlah} baris</span> - {d.alasan}
                {d.contohNip.length > 0 && <span className="text-muted"> (mis. {d.contohNip.join(", ")})</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {state.perluHitungUlang && (
        <div className="mt-3 rounded-lg bg-gold-tint px-3 py-2">
          <p className="text-xs font-bold uppercase tracking-wide text-gold-deep">Kalkulasi Tukin perlu dihitung ulang</p>
          <p className="mt-1.5 text-sm text-ink-2">
            Pegawai berikut sudah punya kalkulasi Tukin untuk periode ini, yang dibuat SEBELUM predikat barusan masuk -
            jadi komponen kinerja 70%-nya masih memakai nilai lama:
          </p>
          <ul className="mt-1.5 space-y-1 text-sm text-ink-2">
            {state.perluHitungUlang.map((s) => (
              <li key={`${s.periode}-${s.satuanKerja}`}>
                <span className="font-semibold">{s.periode}</span> - {s.satuanKerja}:{" "}
                <span className="font-semibold">{s.jumlah} pegawai</span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 text-xs text-muted">
            Hitung ulang lewat{" "}
            <Link href="/kasubag/kalkulasi" className="font-semibold text-teal-deep underline">
              Kalkulasi Unit
            </Link>
            . Ingat: menghitung ulang MERESET status approval yang sudah jalan ke DRAFT - lakukan kalau memang
            predikatnya berubah, bukan sebagai rutinitas.
          </p>
        </div>
      )}
    </>
  );
}
