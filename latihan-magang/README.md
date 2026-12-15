# Latihan Coding Magang - Gajihub

Lima soal kecil untuk mengenal cara kerja Gajihub. Semua soal berupa
**fungsi murni TypeScript**: tidak perlu database, tidak perlu menjalankan
aplikasi, dan tidak perlu file `.env`.

Baca dulu dokumen **Share Knowledge Gajihub** (PDF dari mentor) supaya
istilah seperti SPKL, Tukin, dan SBM tidak asing.

## Soal

| No | Berkas | Topik | Perkiraan waktu |
|---|---|---|---|
| 1 | `soal/01-golongan.ts` | Membaca golongan PNS ("III/d" -> "III") | 15 menit |
| 2 | `soal/02-uang-makan.ts` | Uang makan sebulan per golongan | 30 menit |
| 3 | `soal/03-tukin.ts` | Tukin: bobot 30/70 dan potongan Pasal 13 | 40 menit |
| 4 | `soal/04-lembur.ts` | Jam lembur yang dibayar (SPKL + laporan) | 40 menit |
| 5 | `soal/05-samarkan-nip.ts` | **Bonus**: menyamarkan NIP | 15 menit |

Aturan tiap soal ditulis di komentar di atas fungsinya. Baca sampai habis
sebelum mulai menulis kode.

## Cara mengerjakan

1. Pasang dependency sekali saja dari folder utama repo:

   ```
   npm install
   ```

2. Buat branch kerja sendiri dari branch latihan ini:

   ```
   git switch -c magang/<nama-kamu>
   ```

3. Ganti baris `throw new Error("... belum dikerjakan")` dengan jawabanmu.

4. Jalankan test latihan:

   ```
   npx vitest run --config latihan-magang/vitest.config.ts
   ```

   Satu soal saja, misalnya soal 2:

   ```
   npx vitest run --config latihan-magang/vitest.config.ts 02
   ```

5. Periksa tipe TypeScript:

   ```
   npx tsc -p latihan-magang/tsconfig.json
   ```

6. Commit per soal, misalnya `git commit -m "soal 2: uang makan"`.

Beberapa test penolakan (yang mengharapkan Error) sudah hijau sejak awal
karena fungsi kosong memang melempar Error. Itu wajar. Soal dianggap selesai
kalau **semua** test soal itu hijau.

## Aturan main

- **Jangan mengubah berkas `*.uji.ts`.** Test adalah spesifikasinya.
- Boleh membaca kode di `src/` sebagai referensi. Tapi tulis jawabanmu
  sendiri, dan kamu harus bisa menjelaskan setiap barisnya saat review.
- Jangan menambah dependency baru.
- Jangan menulis NIP, NIK, atau nama pegawai asli di kode maupun commit.
  Semua data di latihan ini palsu.

## Penilaian

| Aspek | Bobot |
|---|---|
| Test lulus (soal 1-4) | 50% |
| Kode mudah dibaca: nama jelas, tidak berulang, tanpa kode mati | 20% |
| Penjelasan saat review: kenapa aturannya begitu | 20% |
| Soal 5 (bonus) dan kerapian commit | 10% |
