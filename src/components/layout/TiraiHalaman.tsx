"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

/** Lama tirai menutup (ms) - harus sama dengan animasi gj-tirai-tutup. */
const LAMA_TUTUP = 450;
/** Lama tirai tersingkap (ms) - harus sama dengan animasi gj-tirai-buka. */
const LAMA_BUKA = 600;

type Tahap = "diam" | "tutup" | "buka";

/**
 * Transisi pindah halaman bergaya "wipe mask" (permintaan user 2026-12-01,
 * rujukan: tutorial Framer "Smooth Page Transitions"): panel navy menyapu
 * MENUTUP area isi dari bawah saat tautan diklik, lalu tersingkap ke atas
 * begitu halaman baru tiba, sementara isi baru sedikit ber-zoom ke tempatnya.
 *
 * Hanya untuk PINDAH HALAMAN (path berubah). Filter, paginasi, dan form GET
 * di halaman yang sama TIDAK memicu tirai - menutup tabel tiap filter diubah
 * akan sangat mengganggu. Sidebar tidak ikut tertutup (tirai di bawah z-50).
 *
 * Pengguna "kurangi gerakan": tidak ada tirai sama sekali.
 * Tanpa dependency - state + animasi CSS (lihat .tirai-halaman di globals.css).
 */
export function TiraiHalaman() {
  const pathname = usePathname();
  const [tahap, setTahap] = useState<Tahap>("diam");
  const mulaiTutup = useRef(0);
  const pathAwal = useRef(pathname);
  const batas = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Path berubah = halaman baru (atau kerangkanya) sudah terpasang. Tunggu
  // sampai tirai selesai menutup dulu, baru disingkap - kalau tidak, halaman
  // yang cepat tiba membuat tirai "patah" di tengah jalan.
  useEffect(() => {
    if (pathname === pathAwal.current) return;
    pathAwal.current = pathname;
    if (tahap !== "tutup") return;
    const sisa = Math.max(0, LAMA_TUTUP - (Date.now() - mulaiTutup.current));
    const t = setTimeout(() => setTahap("buka"), sisa);
    return () => clearTimeout(t);
    // tahap sengaja tidak masuk dependensi: yang ditunggu hanya perubahan path.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    if (tahap !== "buka") return;
    if (batas.current) clearTimeout(batas.current);
    const t = setTimeout(() => setTahap("diam"), LAMA_BUKA);
    return () => clearTimeout(t);
  }, [tahap]);

  useEffect(() => {
    const kurangiGerak = window.matchMedia("(prefers-reduced-motion: reduce)");

    const onKlik = (e: MouseEvent) => {
      if (kurangiGerak.matches) return;
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const tujuan = new URL(a.href, window.location.href);
      if (tujuan.origin !== window.location.origin) return;
      // Unduhan (export, berkas, berkas ADK) tidak berpindah halaman - kalau
      // tirai ditutup di sini, ia menunggu path berubah yang tidak pernah
      // datang dan layar tertutup sampai batas 8 detik.
      if (/\/(export|berkas|api)(\/|$)/.test(tujuan.pathname)) return;
      if (/^\/ppabp\/adk\/(tukin|uang-makan|uang-lembur)$/.test(tujuan.pathname)) return;
      // Path sama (hanya query / #jangkar) = filter atau paginasi: tanpa tirai.
      if (tujuan.pathname === window.location.pathname) return;
      mulaiTutup.current = Date.now();
      setTahap("tutup");
      // Navigasi batal / gagal: jangan biarkan layar tertutup selamanya.
      if (batas.current) clearTimeout(batas.current);
      batas.current = setTimeout(() => setTahap((t) => (t === "tutup" ? "buka" : t)), 8_000);
    };

    document.addEventListener("click", onKlik);
    return () => {
      document.removeEventListener("click", onKlik);
      if (batas.current) clearTimeout(batas.current);
    };
  }, []);

  // Penanda di <html> supaya isi halaman bisa ikut mengecil saat tertutup.
  useEffect(() => {
    document.documentElement.dataset.tirai = tahap;
  }, [tahap]);

  if (tahap === "diam") return null;
  return (
    <div aria-hidden="true" className={`tirai-halaman print:hidden ${tahap === "tutup" ? "tirai-tutup" : "tirai-buka"}`}>
      <span className="tirai-halaman__merek">
        Gaji<span className="opacity-60">hub</span>
      </span>
    </div>
  );
}
