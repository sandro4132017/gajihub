-- Index untuk query PER PERIODE lintas unit (daftar periode, dashboard
-- lintas unit, ADK). Unique (pegawai_id, periode_bulan, periode_tahun) yang
-- sudah ada tidak bisa dipakai karena pegawai_id kolom pertamanya.
-- Hanya MENAMBAH index - tidak ada kolom/data yang berubah.

-- CreateIndex
CREATE INDEX "tukin_calculation_periode_tahun_periode_bulan_idx" ON "tukin_calculation"("periode_tahun", "periode_bulan");

-- CreateIndex
CREATE INDEX "uang_makan_periode_tahun_periode_bulan_idx" ON "uang_makan"("periode_tahun", "periode_bulan");

-- CreateIndex
CREATE INDEX "uang_lembur_periode_tahun_periode_bulan_idx" ON "uang_lembur"("periode_tahun", "periode_bulan");

-- Notifikasi PPABP mencari ekspor ADK sejak tanggal tertentu
-- (entitas = 'export_adk' AND timestamp >= ...), lihat src/app/kabarData.ts.
-- CreateIndex
CREATE INDEX "audit_trail_entitas_timestamp_idx" ON "audit_trail"("entitas", "timestamp");
