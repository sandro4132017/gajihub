import { redirect } from "next/navigation";

/**
 * Halaman Rekonsiliasi DIGABUNG ke Monitoring Banding (keputusan user
 * 2026-11-30): keputusan pembayaran (tahan / koreksi siklus berikutnya) dan
 * riwayatnya sudah ada di /ppabp/banding. Alamat lama dialihkan supaya
 * bookmark tidak berakhir 404.
 */
export default function RekonsiliasiDialihkan(): never {
  redirect("/ppabp/banding?status=PERLU_KEPUTUSAN");
}
