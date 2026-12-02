-- Ubah & batal perintah lembur sebelum 15.00 WIB hari lemburnya
-- (keputusan user 2026-12-01). Hanya MENAMBAH: tidak ada data yang diubah
-- atau dihapus. Nilai enum baru tidak dipakai di migrasi ini.

ALTER TYPE "StatusPerintahLembur" ADD VALUE 'DIBATALKAN';

ALTER TABLE "perintah_lembur"
  ADD COLUMN "dibatalkan_pada" TIMESTAMP(3),
  ADD COLUMN "alasan_batal" TEXT,
  ADD COLUMN "diubah_pada" TIMESTAMP(3);

ALTER TABLE "perintah_lembur_anggota"
  ADD COLUMN "dibatalkan_pada" TIMESTAMP(3),
  ADD COLUMN "alasan_batal" TEXT;
