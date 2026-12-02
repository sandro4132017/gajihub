-- Pengiriman unit PER KOMPONEN (keputusan user 2026-12-01).
-- Satu baris per (satuan kerja, periode, komponen): TUKIN | UANG_MAKAN.
-- UANG_MAKAN menaungi juga Uang Lembur.
--
-- Baris lama = kiriman SEMUA komponen sekaligus. Masing-masing dipertahankan
-- sebagai TUKIN, lalu disalin apa adanya sebagai UANG_MAKAN. Tidak ada data
-- yang dihapus. Catatan: pada salinan UANG_MAKAN, jumlah_kalkulasi berisi
-- cacah Tukin saat kiriman lama (angka historis, tidak direkonstruksi), dan
-- audit KIRIM lamanya tercatat tanpa komponen (= semua komponen).

-- 1. Kolom baru; baris lama diisi TUKIN.
ALTER TABLE "pengiriman_unit" ADD COLUMN "komponen" TEXT NOT NULL DEFAULT 'TUKIN';

-- 2. Kunci unik lama (satker, periode) -> baru (satker, periode, komponen).
--    HARUS sebelum penggandaan: kunci lama menolak salinan UANG_MAKAN.
DROP INDEX "pengiriman_unit_satuan_kerja_periode_bulan_periode_tahun_key";
CREATE UNIQUE INDEX "pengiriman_unit_satker_periode_komponen_key"
  ON "pengiriman_unit"("satuan_kerja", "periode_bulan", "periode_tahun", "komponen");

-- 3. Gandakan tiap baris lama sebagai UANG_MAKAN, semua kolom disalin.
--    id dibuat dari md5 (bukan gen_random_uuid) supaya jalan di versi
--    PostgreSQL mana pun tanpa ekstensi.
INSERT INTO "pengiriman_unit" (
  "id", "satuan_kerja", "periode_bulan", "periode_tahun", "komponen", "status",
  "jumlah_pegawai", "jumlah_kalkulasi", "catatan_pengirim",
  "dikirim_oleh_id", "dikirim_pada",
  "alasan_kembali", "dikembalikan_oleh_id", "dikembalikan_pada",
  "created_at", "updated_at"
)
SELECT
  md5(random()::text || clock_timestamp()::text || "id")::uuid::text,
  "satuan_kerja", "periode_bulan", "periode_tahun", 'UANG_MAKAN', "status",
  "jumlah_pegawai", "jumlah_kalkulasi", "catatan_pengirim",
  "dikirim_oleh_id", "dikirim_pada",
  "alasan_kembali", "dikembalikan_oleh_id", "dikembalikan_pada",
  "created_at", "updated_at"
FROM "pengiriman_unit"
WHERE "komponen" = 'TUKIN';

-- 4. Tanpa default: setiap penulis wajib menyebut komponennya.
ALTER TABLE "pengiriman_unit" ALTER COLUMN "komponen" DROP DEFAULT;
ALTER TABLE "pengiriman_unit"
  ADD CONSTRAINT "pengiriman_unit_komponen_check" CHECK ("komponen" IN ('TUKIN', 'UANG_MAKAN'));
