---
name: gajihub-role-otorisasi
description: Use whenever touching src/auth/permissions.ts, a can* function, a page guard, a Server Action authorization check, User vs Pegawai satuanKerja scoping, multi-role / rolesTambahan / ganti role, seed akun, or the 7 roles (PEGAWAI, KASUBAG_TU, OSDMA, PPABP, PIMPINAN, ADMIN, KEPALA_TIM). Use before writing any new Server Action - there is a required pattern (ambilUserSesi, re-fetch from DB, check per row). Use when a user reports seeing an empty page or "akses ditolak", when adding a role assignment, and before assuming PPABP or ADMIN is scoped to one unit.
---

# Gajihub - role & otorisasi

> Diekstrak **verbatim** dari `CLAUDE.md` (baris 105-962, 3173-3231) saat
> pemecahan skill 2026-08-31.

**Dua jebakan yang sudah pernah menggigit dan ada di bawah**: `cekPpabp()` tidak
boleh membaca `User.satuanKerja` (akun multi-role kehilangan jangkauan), dan akun
`KASUBAG_TU` dengan `satuanKerja` NULL lolos guard tapi melihat halaman kosong
tanpa penjelasan.

---

## Role matrix versi awal (SELESAI - Tukin/Uang Makan/Uang Lembur + Banding dasar)

Role matrix ORIGINAL (7 role) yang dipakai buat langkah 1-3 fitur "user &
role" pertama SUDAH DIGANTI oleh "Simulasi role matrix lengkap" di bawah -
enum `Role` sudah di-migrasi (BIRO_OSDMA→OSDMA, ADMIN_SISTEM→ADMIN, ITJEN
DIHAPUS dari cakupan simulasi ini, lihat TODO(confirm) di enum `Role`
schema.prisma). Detail lengkap 6 role yang aktif sekarang ada di bagian
"Simulasi role matrix lengkap" - JANGAN pakai nama role lama di kode baru.

Sisa yang masih relevan dari langkah awal:
- **User vs AkunApprover** - dua model akun berjalan paralel sekarang
  (`AkunApprover` buat login approver Tukin yang sudah ada, `User` buat
  role/otorisasi). BELUM diputuskan cara menyatukannya. Jangan kembangkan
  keduanya sebagai sistem independen permanen.
- **Auto-mapping jabatan→role** - BELUM diputuskan apakah role di-assign
  otomatis dari jabatan/eselon di SIAP atau manual oleh Admin. Sekarang
  manual/seed dulu (lihat `TODO(legal-confirm)` di model `User`).
- **SLA batas waktu banding** - field `Banding.batasWaktuVerifikasi` dan
  `ReconciliationStatus.windowVerifikasiBerakhir` sudah ada, durasinya belum
  diisi dari konstanta resmi manapun.
- Banding ↔ ReconciliationStatus **SUDAH TERSAMBUNG** -
  `ajukanBandingAction` (`src/app/saya/actions.ts`) upsert
  `ReconciliationStatus.status` jadi `"SANGGAH"` untuk pegawai+periode yang
  sama, dalam satu `$transaction` bareng pembuatan baris `Banding`-nya.
  Durasi `windowVerifikasiBerakhir` dan aturan hold-pembayaran-vs-koreksi-
  siklus TETAP belum diisi - itu masih TODO(confirm) kebijakan terpisah.
- **Mekanisme penyimpanan file bukti dukung** - `BuktiDukung.fileUrl` cuma
  referensi string generik (placeholder `https://placeholder.local/...` di
  seed), belum ada implementasi storage (local disk vs object storage)
  ataupun kebijakan retensi dokumen.
- **PPABP per satker - TERJAWAB (2026-08-13)**: keterangan user, *"PPABP itu
  tim keuangan di Biro Keuangan dan BMN"*. Jadi **unit ASAL** mereka memang
  Biro Keuangan dan BMN, TAPI pekerjaannya memproses pembayaran SELURUH
  satuan kerja - approval jenjang final, export ADK, rekonsiliasi lintas
  unit. **Unit asal BUKAN batas kewenangan**, dan perilaku yang sekarang
  (`cekPpabp()` sengaja mengabaikan `satuanKerja`) memang yang benar.
  Sejalan dengan Pasal 20 ayat (5)-(6) yang memisahkan unit penyusun dari
  unit keuangan sebagai pembayar.
  - Ini juga menjawab keterangan susulan *"PPABP di bawah Kasubag TU,
    Kasubag TU di bawah Pimpinan"*: itu hierarki **di dalam Biro Keuangan
    dan BMN**, BUKAN berarti PPABP tunduk pada Kasubag TU tiap unit. Jadi
    alur Kasubag TU jenjang 1 -> PPABP jenjang final tidak terbalik -
    Kasubag TU memverifikasi data unitnya sendiri, PPABP memeriksanya
    sebagai sisi keuangan.
  - Terlihat di data: akun PPABP Hanindita Widagdo punya `User.satuanKerja`
    **NULL** (lintas satker) sementara `Pegawai.satuanKerja`-nya **Biro
    Keuangan dan Barang Milik Negara** - dua kolom itu memang menjawab
    pertanyaan berbeda, dan di sinilah bedanya paling kelihatan.
  - **CATATAN PENTING** yang tetap berlaku: rencana numpang kolom
    `satuanKerja` buat men-scope PPABP sudah DICABUT karena bentrok dengan
    multi-role (lihat "Bug akun multi-role kehilangan jangkauan PPABP" di
    bawah). Kalau suatu saat tiap satker benar-benar punya PPABP sendiri,
    itu BUTUH kolom sendiri + migrasi - jangan pakai `User.satuanKerja`.

## Simulasi role matrix lengkap (in progress - demo stakeholder)

Perluasan besar dari fitur "user & role" di atas, diminta khusus buat
SIMULASI/DEMO ke stakeholder (bukan spesifikasi final produksi tanpa
konfirmasi lebih lanjut - lihat TODO(confirm) di tiap poin). Boleh pakai
mock data lebih kaya dari sebelumnya, TAPI tetap ikuti pola adapter yang
sudah ada (`src/adapters/`) - jangan hardcode data ke komponen UI.

**Progress**: (1) skema Prisma - SELESAI, (2) seed data - SELESAI, (3)
authorization layer - SELESAI (`src/auth/permissions.ts`, ~40 pure
function, 39 unit test baru termasuk kasus DITOLAK & bypass ADMIN), (4a) UI
Pegawai - SELESAI, (4b) UI Kasubag TU - SELESAI, (4c) UI OSDMA - SELESAI,
(4d) UI PPABP - SELESAI, (4e) UI Admin - SELESAI, (4f) UI Pimpinan -
SELESAI (lihat detail masing-masing di bawah). **SEMUA 6 ROLE SUDAH PUNYA
UI** - urutan pengerjaan yang diminta (Pegawai → Kasubag TU → OSDMA →
PPABP → Admin → Pimpinan) SELESAI DIKERJAKAN SEMUA. Sisa pekerjaan
selanjutnya (kalau ada) adalah review/refinement lintas role, BUKAN
membangun role baru - lihat "Yang BELUM ada / open items" dan TODO(confirm)
di CLAUDE.md buat gap yang masih terbuka.

**Detail UI Pegawai (langkah 4a)** - semua di `src/app/saya/`, guard tetap
`canViewDataSendiri` (berlaku semua role, bukan cuma PEGAWAI):
- `page.tsx` dirombak jadi 7 bagian: Profil (nama/NIP/jabatan/golongan/
  satuan kerja/status kepegawaian), Ringkasan pendapatan (stat tile Tukin/
  Uang Makan/Uang Lembur/Total buat periode TERBARU yang ada datanya, +
  link ke slip gaji), Presensi & Predikat kinerja (sudah ada sebelumnya),
  daftar kalkulasi per periode (Tukin/UM/Lembur, sudah ada), **Slip gaji**
  (baru - daftar periode + link `/saya/slip-gaji/[bulan]/[tahun]`),
  **Bukti potong pajak** (baru - daftar dari `prisma.buktiPotongPajak`,
  link `<a href={fileUrl}>` - CUMA link, TIDAK ADA upload form, sesuai role
  matrix "pegawai cuma bisa lihat/download"), Banding saya (sudah ada,
  SEKARANG pakai `BandingStepper` - badge 3 tahap DIAJUKAN → Verifikasi
  Kasubag TU → Approval final OSDMA, atau chip merah kalau DITOLAK,
  daripada nampilin raw enum string).
- `slip-gaji/[bulan]/[tahun]/page.tsx` (BARU) - slip gaji PLACEHOLDER
  (badge kuning eksplisit bilang "belum format final", sesuai instruksi
  user). Gabungan Tukin (breakdown komponen kinerja/kehadiran/potongan PPh)
  + Uang Makan + Uang Lembur + Total, tombol Cetak (`PrintButton.tsx`,
  `window.print()`, BUKAN generate PDF - belum ada library PDF, dan
  formatnya memang belum final jadi sengaja tidak invest ke situ dulu).
  `src/components/layout/AppShell.tsx` ditambah class `print:hidden` di sidebar/topbar
  mobile supaya halaman ini bisa dicetak bersih tanpa chrome nav.
- **TIDAK ADA** perubahan skema/model baru di langkah ini - murni UI di
  atas data yang sudah diseed. Upload bukti dukung banding TETAP belum ada
  (masih TODO(confirm) storage, sama seperti sebelumnya).
- Diverifikasi manual: PEGAWAI (Indraswari Purnomo, skenario banding) dan PPABP
  (Hanindita Widagdo, buka `/saya` miliknya sendiri lewat privilege universal)
  - profil, ringkasan pendapatan, slip gaji per periode, bukti potong
  pajak (Hanindita Widagdo), dan stepper banding semua tampil benar.

**Detail UI Kasubag TU (langkah 4b)** - semua di `src/app/kasubag/`, guard
per halaman pakai fungsi scope-unit dari `permissions.ts`
(`canViewRekapUnitKerja`/`canViewDashboardUnit`/
`canAjukanKalkulasiTukinMassalUnit`/`canAjukanSkKgb`/
`canInputSkHukumanDisiplin`), satuan kerja efektif SELALU lewat
`ambilAksesUnit()` (`src/app/kasubag/access.ts`, wrapper tipis di atas
`resolveSatkerEfektif` yang sudah ada) - KASUBAG_TU dipaksa ke unitnya
sendiri, ADMIN/role lintas-satker pilih unit lewat `SatkerPicker.tsx`
(varian `FilterBar` tanpa filter periode, buat halaman yang tidak
butuh filter bulan/tahun):
- `page.tsx` (Dashboard Unit) - 5 stat tile (total pegawai, total nominal
  periode dengan notasi ringkas, status siklus turunan, tertolak, belum
  diajukan) + 3 card ringkasan per domain. Tally approved/tertolak/proses/
  belum-diajukan dihitung dari `ApprovalLog` + `evaluasiApproval` yang
  SAMA dipakai dashboard approver (`tallyApproval()` lokal di halaman ini)
  - SENGAJA TIDAK menebak dari `catatanAnomali` (field itu juga dipakai
    validation gate buat anomali kalkulasi, bukan cuma alasan penolakan,
    jadi tidak reliabel buat tally).
- `pegawai/page.tsx` - roster unit + pencarian nama/NIP (`?q=`, GET biasa).
- `kalkulasi/page.tsx` + `kalkulasi/actions.ts` - **Kalkulasi Tukin + Uang
  Makan massal** dihitung LANGSUNG dari `PresensiHarian` + `PredikatKinerja`
  yang sudah ada di database (BUKAN lewat job scheduler
  `src/jobs/hitungTukinPeriodeJob.ts`, karena job itu iterate
  `siap.getPegawaiAktif()` yang cuma mengembalikan 2 pegawai mock, tidak
  mencakup ±5.069 baris data Pegawai asli - masalah yang sama persis
  dengan `src/db/seedSimulasi.ts`). Reuse pure function `hitungTukin`/
  `hitungUangMakan` + `validasiTukin`/`validasiUangMakan` apa adanya,
  cuma orchestration-nya beda. Pegawai tanpa presensi/predikat periode itu
  DILEWATI dengan alasan eksplisit ditampilkan di UI (bukan gagal diam-
  diam) - dari 81 pegawai Pusdatik cuma 3 (karakter simulasi yang
  benar-benar diseed datanya) yang berhasil dihitung, 78 sisanya (pegawai
  asli tanpa data simulasi) dilewati dengan pesan jelas - sudah
  diverifikasi manual.
  - **Konsekuensi PENTING yang perlu diketahui**: sama seperti
    `hitungTukinPeriodeJob.ts`, recalculation SELALU reset
    `status`→"DRAFT" + `approvedAt`/`approvedBy`→null + refresh
    `calculatedAt` (siklus approval lama otomatis dianggap basi, harus
    approval ulang) - INI KONSISTEN dengan konvensi yang sudah ada
    (`src/approval/approvalTukinService.ts`, modulnya sudah dihapus 2026-10-28), TAPI berarti Kasubag TU
    TIDAK BOLEH asal klik "Hitung sekarang" untuk pegawai yang datanya
    sudah APPROVED kalau tidak ada perubahan data presensi/kinerja -
    tombol ini akan mem-buka-lagi siklus approval yang sudah selesai.
    Belum ada pengaman/konfirmasi UI untuk ini (misal dialog "X pegawai
    sudah approved, tetap hitung ulang?") - TODO(confirm) buat langkah
    UI berikutnya kalau dirasa perlu.
  - Uang Lembur SENGAJA TIDAK ikut kalkulasi massal - tidak ada sumber
    data jam lembur harian yang tersimpan di skema manapun (lihat
    TODO(confirm) di `RekapKehadiranPeriode`, `src/types/index.ts`).
    Sebagai gantinya, tabel di halaman yang sama punya kolom "Koreksi jam
    lembur" per pegawai (`koreksiUangLemburAction`) - input manual +
    hitung ulang `hitungUangLembur` dengan tarif yang sudah ada di baris
    itu (atau tarif default kalau belum ada baris sama sekali). Ini
    mewakili "telaah/koreksi ajuan Uang Lembur unit" di role matrix -
    BUKAN "tarik ulang" otomatis seperti presensi, karena memang belum
    ada adapter/sumber datanya.
  - Tarif Uang Makan/Uang Lembur di file ini adalah angka contoh lokal
    (35.000 / 25.000), SAMA dengan `src/db/seedSimulasi.ts` tapi
    SENGAJA TIDAK di-import dari situ - `seedSimulasi.ts` punya
    `main()` di top-level TANPA guard `require.main`, jadi meng-import
    apapun darinya dari kode aplikasi (bukan cuma menjalankannya lewat
    `npx tsx`) akan me-re-run SELURUH seed script setiap kali action ini
    dipanggil. Ketemu & dihindari sebelum sempat masuk kode - kalau nanti
    tarif ini mau disatukan, pindahkan ke modul konstanta terpisah yang
    tidak punya efek samping saat di-import, JANGAN import dari
    `seedSimulasi.ts` langsung.
- `banding/page.tsx` + `banding/actions.ts` - daftar Banding unit (semua
  status, bukan cuma yang pending) dengan `StatusBadge` per tahap, form
  verifikasi (`VerifikasiBandingForm.tsx`) cuma muncul buat status
  "DIAJUKAN". Guard LIST pakai `canViewRekapUnitKerja` (bukan
  `canVerifikasiBandingJenjang1` yang butuh target banding spesifik) -
  izin verifikasi PER-BARIS dicek ULANG di action
  (`verifikasiBandingJenjang1Action`, fetch ulang `User` dari database,
  pola sama dengan approval Tukin/UM/Lembur). SETUJU → status
  "MENUNGGU_APPROVAL_FINAL" (lanjut ke OSDMA), TOLAK → "DITOLAK" (selesai).
  Sudah diverifikasi manual end-to-end (banding Indraswari Purnomo, lewat ADMIN +
  `SatkerPicker` karena Biro Keuangan dan BMN belum punya akun KASUBAG_TU
  di seed data - status berubah dari "Menunggu verifikasi" ke "Diteruskan
  ke OSDMA" dengan benar).
- `sk-kgb/page.tsx` + `sk-kgb/actions.ts` - form ajukan SK KGB (pilih
  pegawai dari roster unit, nomor SK, tanggal SK, TMT, golongan lama/baru)
  + daftar SK KGB unit dengan `StatusBadge`. Approval final OSDMA belum
  ada UI-nya (langkah 4c) - status selalu "DIAJUKAN" dari sini.
- `sk-hukuman-disiplin/page.tsx` + `sk-hukuman-disiplin/actions.ts` -
  SAMA polanya dengan SK KGB, TAPI dengan banner kuning eksplisit di
  puncak halaman: "TODO(confirm) - alur approval OSDMA untuk SK Hukuman
  Disiplin di halaman ini ASUMSI dari spesifikasi simulasi, BELUM ada
  konfirmasi resmi dari OSDMA/Biro Hukum..." - sesuai instruksi eksplisit
  user supaya asumsi ini tidak "hilang" jadi keputusan diam-diam.
  `jenisHukuman` input bebas teks (bukan dropdown/enum), konsisten dengan
  schema.
- `src/components/layout/AppShell.tsx` - `MENU_KASUBAG` baru (Dashboard Unit, Pegawai
  Unit, Kalkulasi, 3 dashboard approver Tukin/UM/Lembur yang sudah ada,
  Verifikasi Banding, SK KGB, SK Hukuman Disiplin, Data Saya). Link "Data
  Saya" SEKARANG ditambahkan buat KASUBAG_TU (item yang sengaja ditunda
  dari langkah 3) - menyusul privilege universal `canViewDataSendiri`.
  Role lain (OSDMA/PPABP/PIMPINAN/ADMIN) MASIH pakai `MENU_APPROVER` lama
  (belum ada menu khusus mereka) - akan diganti pas langkah 4c-4f masing-
  masing role dikerjakan.
- Diverifikasi manual (KASUBAG_TU Maheswari Yudhanto, unit Pusdatik):
  Dashboard Unit, Pegawai Unit, Kalkulasi (massal + koreksi lembur), SK
  KGB, SK Hukuman Disiplin (termasuk banner TODO(confirm)) semua tampil &
  berfungsi benar dengan scope unit yang dipaksa ke Pusdatik. Verifikasi
  Banding diuji lewat ADMIN (lihat di atas) karena tidak ada banding
  pending di Pusdatik pada seed data saat ini.

**Detail UI OSDMA (langkah 4c)** - semua di `src/app/osdma/`, guard per
halaman pakai fungsi role-check tanpa scope satker dari `permissions.ts`
(`canApproveBandingFinal`/`canApproveSkKgb`/`canApproveSkHukumanDisiplin`/
`canUpdateSkPegawaiStrukturalFungsional`) - OSDMA adalah biro pusat, jadi
SEMUA fitur di sini LINTAS satuan kerja (BEDA dengan Kasubag TU yang
di-scope unit) - TIDAK ada `SatkerPicker`/filter satker sama sekali di
halaman-halaman ini:
- `page.tsx` (Dashboard OSDMA) - 3 stat tile (banding menunggu final, SK
  KGB menunggu, SK Hukuman Disiplin menunggu) + link ke Update SK. Guard
  pakai `canReviewPerubahanDataMaster` (fungsi paling umum) sebagai gate
  landing page, guard per-fitur yang lebih spesifik tetap dicek ulang di
  masing-masing halaman fitur.
- `banding/page.tsx` + `banding/actions.ts` - approval jenjang FINAL (2)
  Banding. List CUMA nampilin banding berstatus `MENUNGGU_APPROVAL_FINAL`
  (baru lolos jenjang 1 Kasubag TU) + histori `DISETUJUI`/`DITOLAK` - status
  `DIAJUKAN` (masih di jenjang 1) SENGAJA tidak ditampilkan, itu urusan
  Kasubag TU. `approveBandingFinalAction` fetch ulang `User` dari database
  (pola sama dengan verifikasi jenjang 1), tulis `ApprovalLog` jenjang=2 +
  update `Banding.status`.
- `sk-kgb/page.tsx` + `sk-kgb/actions.ts` - approval SK KGB (jenjang
  tunggal). **SETUJU langsung meng-update `Pegawai.golongan` ke
  `golonganBaru`** + isi `appliedAt`/`appliedBy` + catat `AuditTrail`
  (entitas "pegawai") - ini MELENGKAPI bagian yang sebelumnya cuma schema
  (lihat TODO(confirm) SK KGB di atas: "service layer yang benar-benar
  meng-update Pegawai.golongan... belum diimplementasikan" - SEKARANG
  SUDAH, karena OSDMA-lah yang mengeksekusinya sesuai role matrix). TOLAK
  cuma ubah status, tidak sentuh data Pegawai.
- `sk-hukuman-disiplin/page.tsx` + `sk-hukuman-disiplin/actions.ts` -
  approval SK Hukuman Disiplin (jenjang tunggal), CUMA ubah status
  (approval TIDAK memberi efek potongan Tukin otomatis - Pasal 15 belum
  diimplementasikan). Banner kuning TODO(confirm) yang sama dengan sisi
  Kasubag TU ditampilkan lagi di sini, karena OSDMA adalah pihak approve
  di alur yang sama-sama masih asumsi itu.
- `update-sk/page.tsx` + `update-sk/actions.ts` - **BEDA POLA** dari 3
  fitur approval di atas: ini update LANGSUNG (satu langkah, OSDMA
  eksekusi sendiri), BUKAN ajukan-lalu-approve, sesuai kalimat role matrix
  "update SK pegawai baru dilantik/naik pangkat". Tidak ada model skema
  baru buat ini (langsung `prisma.pegawai.update` pada `jabatan`/
  `golongan`/`kelasJabatan`/`tmtSkTerakhir`) + `AuditTrail` entry. Pencarian
  pegawai GET-based (`?q=`, mirip `kasubag/pegawai`) karena populasi
  pegawai lintas satker (~5.069 baris) terlalu besar buat `<select>` biasa
  - alur "cari -> pilih dari hasil -> form muncul" (`?pegawaiId=`), BUKAN
  dropdown penuh seperti form SK KGB Kasubag TU yang scope-nya cuma ~80
  pegawai per unit.
- `SetujuTolakForm.tsx` - komponen generik baru (dipakai bareng ketiga
  fitur approval OSDMA), SENGAJA cuma 2 tombol (Setuju/Tolak) - BEDA dari
  `ApprovalForm.tsx` (Tukin/UM/Lembur) yang punya tombol "Minta revisi"
  juga, karena Banding/SK KGB/SK Hukdis model-nya cuma
  `DISETUJUI`/`DITOLAK`, tidak ada siklus revisi terpisah.
- `src/components/layout/AppShell.tsx` - `MENU_OSDMA` baru (Dashboard OSDMA, Approval
  Final Banding, SK KGB, SK Hukuman Disiplin, Update SK Pegawai, Data
  Saya). TIDAK ikut 3 dashboard approver Tukin/UM/Lembur (`MENU_APPROVER`)
  - itu domain Kasubag TU (jenjang 1) + PPABP (jenjang final), bukan OSDMA.
- Diverifikasi manual (OSDMA Nirmala Hartanto): Dashboard OSDMA (3 stat
  tile benar), approval SK KGB (Setuju -> golongan Firmansyah berubah
  IV/a→IV/b + AuditTrail tercatat, diverifikasi lewat query DB langsung),
  approval final Banding (Setuju -> banding Gemilang Anggara jadi DISETUJUI),
  approval SK Hukuman Disiplin (Tolak -> banding Elang Sasmita jadi
  DITOLAK, banner TODO(confirm) tampil benar), Update SK (cari "Kharina" ->
  pilih -> update jabatan/golongan -> redirect dengan banner sukses,
  diverifikasi lewat DB jabatan/golongan Kharina berubah + AuditTrail
  tercatat). **PENTING**: keempat aksi verifikasi ini SEMPAT benar-benar
  mengubah data seed simulasi (approval yang tereksekusi = perubahan
  state permanen, bukan cuma preview) - SUDAH DI-REVERT SETELAHNYA supaya
  seed data kembali ke skenario "pending" semula (Firmansyah SK KGB
  DIAJUKAN, Gemilang Anggara banding MENUNGGU_APPROVAL_FINAL, Elang Sasmita SK
  Hukdis DIAJUKAN, Jagaditya Saraswati jabatan/golongan semula) - supaya demo
  ke stakeholder masih punya item pending buat ditunjukkan di UI OSDMA
  ini. Kalau mau re-verifikasi lagi, ingat aksinya PERMANEN kecuali
  di-revert manual lagi (belum ada mekanisme "undo" otomatis).
- Fungsi `canMonitorKepatuhanData` (monitor log akses/audit) SENGAJA BELUM
  ada UI-nya - tidak disebut eksplisit di baris tabel role matrix OSDMA,
  beda dengan 4 fungsi lain di atas yang jelas dipakai. Tunggu kebutuhan
  eksplisit sebelum bikin halaman audit-log generik.

**Detail UI PPABP (langkah 4d)** - semua di `src/app/ppabp/`, guard per
halaman pakai fungsi PPABP dari `permissions.ts`
(`canViewDashboardLintasUnit`/`canViewRekonsiliasiLintasSatker`/
`canMonitorUbahStatusLintasUnit`/`canGenerateAdk`/`canUploadAnggaranRealisasi`/
`canUsulkanPerubahanRole`) - SEMUA lintas satuan kerja (PPABP scope pilot =
tim pusat, `User.satuanKerja` NULL, lihat TODO(confirm) "PPABP per satker"
di CLAUDE.md), pakai `resolveSatkerEfektif`/`resolveSatuanKerjaListUntukFilter`
yang sudah ada (PPABP lolos tanpa dipaksa ke satu unit, beda dari
KASUBAG_TU) buat halaman yang punya filter satker opsional:
- `page.tsx` (Dashboard Lintas Unit) - SAMA strukturnya dengan Dashboard
  Unit Kasubag TU (stat tile + 3 card ringkasan per domain + FilterBar),
  BEDA-nya: (1) tidak di-scope ke satu unit (`satkerEfektif` boleh kosong =
  semua satker), (2) tambahan tile "Rekonsiliasi perlu ditangani" (COUNT
  `ReconciliationStatus` berstatus SELISIH/SANGGAH, link ke
  `/ppabp/rekonsiliasi` (sejak 2026-11-30 dialihkan ke `/ppabp/banding`)), (3) card "Anggaran vs Realisasi" (total pagu vs
  realisasi periode ini, link ke `/ppabp/anggaran`). Logic tally di-extract
  jadi `src/app/tallyApproval.ts` (REFACTOR, bukan fitur baru) supaya
  dipakai bareng `kasubag/page.tsx` DAN halaman ini - tidak ada duplikasi
  logic evaluasi approval.
- `rekonsiliasi/page.tsx` + `rekonsiliasi/actions.ts` - monitoring
  `ReconciliationStatus` LINTAS unit (mencakup `canHandleSelisih` +
  `canMonitorUbahStatusLintasUnit` + `canViewRekonsiliasiLintasSatker`
  sekaligus, karena ketiganya jelas dipakai bareng buat satu alur yang
  sama: lihat kasus SELISIH/SANGGAH lalu putuskan tindak lanjutnya).
  **Catatan model penting**: `ReconciliationStatus.pegawaiId` BUKAN
  foreign key relasi Prisma (cuma string + unique constraint, lihat
  schema.prisma) - join ke `Pegawai` dilakukan manual di halaman ini
  (`Map` dari query terpisah), bukan lewat `include`. Aksi
  `putuskanRekonsiliasiAction` set `keputusanAkhir`
  (`HOLD_PEMBAYARAN`/`KOREKSI_SIKLUS_BERIKUTNYA`) + status jadi
  "DIPUTUSKAN" - field `windowVerifikasiBerakhir` TETAP belum dipakai
  (durasinya masih TODO(confirm) kebijakan terpisah, lihat item 7 di
  "Yang BELUM ada").
- `adk/page.tsx` + 3 **Route Handler** (`adk/tukin/route.ts`,
  `adk/uang-makan/route.ts`, `adk/uang-lembur/route.ts`) - export CSV
  baris kalkulasi berstatus APPROVED per periode, 3 jenis terpisah sesuai
  role matrix. SENGAJA pakai Route Handler (`GET`, bukan Server Action) -
  supaya bisa jadi `<a href>` biasa yang trigger download langsung tanpa
  JavaScript, konsisten dengan filosofi "no-JS-required" yang sudah
  dipegang project ini di form-form filter GET lainnya. Guard otorisasi
  dicek di dalam Route Handler-nya sendiri (`getSessionAccount` + `canGenerateAdk`).
- `anggaran/page.tsx` + `anggaran/actions.ts` - form upload Anggaran &
  Realisasi (satker + periode + pagu + realisasi, upsert - unique
  constraint `satuanKerja+periode` sudah ada di skema) + tabel semua baris
  yang sudah ada, dengan kolom persentase realisasi.
- `usulan-role/page.tsx` + `usulan-role/actions.ts` - form usulkan
  perubahan role (pilih dari `User` yang aktif - CUMA 13 akun demo, BUKAN
  dari ±5.069 baris `Pegawai`, karena `UsulanPerubahanRole.userId`
  memang mengacu ke `User`/akun otorisasi, bukan data kepegawaian mentah)
  + daftar semua usulan dengan status. Action CUMA membuat baris status
  "MENUNGGU" - TIDAK PERNAH mengubah `User.role` sama sekali, eksekusi
  final (mengubah role beneran) ditunda ke langkah 4e (UI Admin,
  `canEksekusiPerubahanRole`).
- `SetujuTolakForm.tsx`/`ApprovalForm.tsx` TIDAK dipakai di sini - "telaah
  & validasi pengajuan Tukin/Uang Makan/Uang Lembur SEMUA unit" dan
  "approval jenjang final" (role matrix) SUDAH tercakup oleh 3 dashboard
  approver yang sudah ada (`/tukin`, `/uang-makan`, `/uang-lembur`) -
  PPABP sudah otomatis lintas satker di situ (`dashboardScope.ts` tidak
  memaksa PPABP ke satu unit), jadi TIDAK dibikin halaman "telaah" duplikat
  di `src/app/ppabp/`.
- `canTarikAtauUploadPresensiFallback` **SENGAJA BELUM ada UI-nya** - sama
  seperti Kasubag TU, tidak ada mekanisme upload/tarik presensi manual yang
  benar-benar dibangun (Kalkulasi massal Kasubag TU langsung baca
  `PresensiHarian` yang sudah ada di database, bukan lewat form input) -
  ini KONSISTEN dengan keputusan yang sama di langkah 4b, BUKAN celah baru
  yang kelewatan khusus di PPABP.
- **Seed data baru buat demo**: ditambahkan 1 `ReconciliationStatus` baru
  berstatus SELISIH (Jagaditya Saraswati, periode 7/2026, `detailSelisih` contoh
  selisih 1 hari jumlahHariHadir Gajihub-vs-eAbsensi) di
  `src/db/seedSimulasi.ts` (upsert, aman di-run ulang) - SEBELUM ini cuma
  ada 2 baris `ReconciliationStatus`, keduanya status SANGGAH dari Banding,
  jadi tidak ada contoh kasus SELISIH murni buat mendemokan fitur
  "handle selisih" PPABP. Diterapkan juga ke database yang sedang berjalan
  (bukan cuma di file seed) supaya langsung kepakai tanpa perlu re-seed.
- Diverifikasi manual (PPABP Hanindita Widagdo): Dashboard Lintas Unit (5.069
  total pegawai lintas satker, tally 3 domain benar, tile rekonsiliasi
  benar - termasuk 1 baris SANGGAH lawas dari mock demo "Contoh Pegawai
  Satu" yang masih ada di database sejak fitur user & role versi awal),
  Rekonsiliasi (putuskan "Koreksi siklus berikutnya" untuk kasus SELISIH
  Jagaditya Saraswati - pindah ke histori dengan benar), Export ADK (download
  CSV Tukin lewat `fetch()` langsung ke Route Handler, isi & header
  Content-Disposition benar), Anggaran & Realisasi (tambah baris baru,
  muncul di tabel dengan persentase benar), Usulan Perubahan Role (usulkan
  Bramantya Adiwangsa → Kasubag TU, muncul status MENUNGGU). **PENTING**: sama
  seperti verifikasi OSDMA - keputusan rekonsiliasi, baris Anggaran test,
  dan usulan role test SEMPAT benar-benar tersimpan (bukan preview) -
  SUDAH DI-REVERT (baris Anggaran & usulan role test dihapus, rekonsiliasi
  Kharina dikembalikan ke SELISIH/pending) supaya seed data tetap di
  skenario "pending" buat demo berikutnya.

**Detail UI Admin (langkah 4e)** - semua di `src/app/admin/`, guard pakai
`canKelolaAssignmentRole`/`canEksekusiPerubahanRole`/`canMonitorKesehatanSistem`
+ `canKonfigurasiAdapter` (ADMIN-only, TIDAK ada bypass role lain - lihat
komentar di permissions.ts). Cakupan UI ini SENGAJA cuma 4 fitur admin-only
(role matrix), BUKAN membangun ulang halaman role lain - ADMIN sudah
otomatis bisa akses `/kasubag`, `/osdma`, `/ppabp`, `/tukin` dst lewat
bypass otorisasi (`cekRoleAtauAdmin` dkk) yang sudah ada sejak langkah 3:
- `page.tsx` (Dashboard Admin) - link ke 3 fitur admin-only + banner
  kuning eksplisit "BUKAN DESAIN FINAL production" (reminder yang sama
  dengan TODO(confirm) besar di CLAUDE.md soal kewajiban memecah role ini)
  + panel "Akses lintas role lainnya" (link cepat ke dashboard PPABP/
  Kasubag TU/OSDMA/Data Saya, BUKAN menu sidebar - biar sidebar ADMIN
  tetap ringkas 4 item + Data Saya, bukan gabungan menu 5 role sekaligus).
- `role-assignment/page.tsx` + `role-assignment/actions.ts` - **Kelola
  Assignment Role** (`canKelolaAssignmentRole`): tabel SEMUA 13 akun
  `User`, tiap baris punya form ubah role/satuanKerja (field satuanKerja
  cuma muncul kalau role dipilih KASUBAG_TU)/status aktif LANGSUNG - BEDA
  dari alur usulan (poin di bawah): TIDAK membuat baris
  `UsulanPerubahanRole` sama sekali, cuma dicatat `AuditTrail` (entitas
  "app_user"). Ini jalur administratif cepat (nonaktifkan akun, koreksi
  kesalahan input), BUKAN pengganti alur usul-lalu-eksekusi formal.
- `usulan-role/page.tsx` + `usulan-role/actions.ts` - **Eksekusi Usulan
  Perubahan Role** (`canEksekusiPerubahanRole` - SENGAJA TIDAK ikut bypass
  PPABP, lihat komentar di permissions.ts): daftar SEMUA
  `UsulanPerubahanRole`, tombol Eksekusi/Tolak CUMA muncul buat status
  MENUNGGU. Eksekusi benar-benar mengubah `User.role` (+ `AuditTrail`) dan
  set `diputuskanOlehId`/`diputuskanPada`; Tolak cuma ubah status usulan,
  `User.role` tidak disentuh. **GAP YANG KETEMU saat verifikasi** (belum
  diperbaiki, cuma dicatat): `UsulanPerubahanRole` TIDAK punya kolom
  `satuanKerja` - jadi kalau usulan mempromosikan seseorang ke
  `KASUBAG_TU`, eksekusi di sini mengubah role-nya TAPI `User.satuanKerja`
  tetap NULL (butuh langkah manual terpisah lewat "Kelola Assignment
  Role" buat mengisi unitnya) - akun itu jadi KASUBAG_TU "buta unit" kalau
  cuma dieksekusi dari sini tanpa langkah susulan itu. TODO(confirm):
  perlu diputuskan apakah `UsulanPerubahanRole` perlu kolom `satuanKerja`
  tambahan (migrasi baru) atau cukup didokumentasikan sebagai langkah
  manual dua tahap - BELUM diputuskan, jangan anggap alur promosi ke
  KASUBAG_TU lewat usulan ini "selesai otomatis".
- `sistem/page.tsx` - **Konfigurasi & Kesehatan Sistem**
  (`canMonitorKesehatanSistem` + `canKonfigurasiAdapter`, digabung satu
  halaman karena keduanya sama-sama informational/monitoring, tidak ada
  state actionable terpisah buat masing-masing). Stat tile dasar (total
  pegawai, total akun User, total baris AuditTrail, periode kalkulasi
  terbaru) dari data yang SUDAH ada (BUKAN metrik infra asli - sistem ini
  prototype, tidak ada uptime/APM beneran buat dimonitor) + tabel
  "Konfigurasi Adapter" (daftar STATIS SIAP/e-Presensi/e-Kinerja BKN/Web
  Gaji/SAKTI, semua Mock/belum ada, hardcoded di komponen - BUKAN dibaca
  dari database, karena binding adapter memang masih hardcode di
  composition root/job scheduler, tidak ada tabel config buat di-switch)
  + tabel 10 `AuditTrail` terbaru. **TIDAK ADA toggle/switch adapter
  beneran** - halaman ini CUMA visibilitas status, bukan kontrol panel
  fungsional, karena tidak ada adapter alternatif (non-Mock) buat
  di-switch ke situ sampai akses API resmi tersedia (lihat CLAUDE.md item
  open #5).
- `src/components/layout/AppShell.tsx` - `MENU_ADMIN` baru (Dashboard Admin, Kelola
  Assignment Role, Eksekusi Usulan Role, Konfigurasi & Kesehatan Sistem,
  Data Saya) - SENGAJA TIDAK mencantumkan link ke `/kasubag`/`/osdma`/
  `/ppabp`/dashboard approver di sidebar (biar tidak jadi gabungan 5 menu
  role sekaligus) - akses ke situ lewat panel "Akses lintas role lainnya"
  di `/admin` sendiri, bukan sidebar permanen.
- Diverifikasi manual (ADMIN Purnama Kusuma): Dashboard Admin
  (banner + 3 card + panel akses lintas role tampil benar), Konfigurasi &
  Kesehatan Sistem (stat tile benar - 5.069 pegawai/13 akun/33 audit
  trail/periode 7/2026, tabel adapter & aktivitas terbaru tampil benar),
  Kelola Assignment Role (ubah role Quraisy Kusuma ke PIMPINAN,
  tersimpan & terverifikasi lewat query DB), Eksekusi Usulan Role
  (eksekusi usulan Jagaditya Saraswati → KASUBAG_TU, `User.role` berubah
  terverifikasi lewat DB - inilah yang mengungkap gap `satuanKerja` di
  atas). **PENTING**: sama seperti OSDMA/PPABP - kedua perubahan role
  verifikasi ini SEMPAT benar-benar tersimpan, SUDAH DI-REVERT (Prasetyo
  kembali PEGAWAI, Kharina kembali PEGAWAI + usulannya kembali MENUNGGU,
  AuditTrail test dihapus) supaya seed data tetap di skenario "pending"
  buat demo berikutnya.

**Detail UI Pimpinan (langkah 4f) - LANGKAH TERAKHIR, semua 6 role selesai**:
guard `canViewDashboardLintasUnit` (SATU-SATUNYA fungsi otorisasi yang
dipunyai PIMPINAN di `permissions.ts` - TIDAK ADA fungsi
canApprove/canUbah apapun buat role ini, SENGAJA, sesuai role matrix
"read-only, tanpa approval/ubah data apapun"):
- **Refactor besar sebelum nulis halaman baru**: konten dashboard
  `/ppabp/page.tsx` (langkah 4d) di-extract jadi komponen shared
  `src/components/dashboard/DashboardLintasUnit.tsx` (`DashboardLintasUnit({searchParams,
  authUser, readOnly})`) - SATU-SATUNYA cara menghindari duplikasi logic
  query+tally yang sama persis, karena role matrix eksplisit bilang
  dashboard Pimpinan "SAMA seperti PPABP". `/ppabp/page.tsx` SEKARANG
  tinggal guard + panggil komponen ini dengan `readOnly={false}` (perilaku
  tidak berubah, murni refactor - sudah di-tsc+test ulang buat pastikan).
- `pimpinan/page.tsx` (BARU) - guard sendiri + panggil
  `DashboardLintasUnit` dengan `readOnly={true}`. Bedanya di komponen
  shared: tile "Rekonsiliasi perlu ditangani" jadi ANGKA SAJA (bukan
  `<Link>` ke `/ppabp/rekonsiliasi` (sejak 2026-11-30 dialihkan ke `/ppabp/banding`)) dan link "Kelola Anggaran &
  Realisasi" disembunyikan - keduanya menuju halaman yang PIMPINAN
  memang tidak berwenang akses (`canViewRekonsiliasiLintasSatker`/
  `canUploadAnggaranRealisasi` cuma PPABP/ADMIN, TIDAK ADA PIMPINAN) -
  daripada nautkan ke halaman yang bakal mentok "Akses ditolak".
- **Perbaikan kecil di 3 dashboard approver yang sudah ada** (`tukin/
  page.tsx`, `uang-makan/page.tsx`, `uang-lembur/page.tsx`): ditemukan
  saat mengerjakan langkah ini - `canViewApproverDashboard` (dipakai
  ketiga halaman itu) SUDAH mengizinkan PIMPINAN membuka halamannya
  (`role !== "PEGAWAI"`, PIMPINAN lolos), TAPI form `<ApprovalForm>`
  (Setuju/Minta revisi/Tolak) SEBELUMNYA tetap dirender ke SEMUA role
  yang bisa lihat halaman, termasuk PIMPINAN - padahal
  `ajukanApprovalTukin`/`UangMakan`/`UangLembur` (lewat
  `cekOtorisasiApprovalJenjang`) MEMANG SUDAH menolak PIMPINAN di
  server-side (jadi bukan celah keamanan), tapi tombolnya jadi
  "dead-end" (nongol tapi selalu gagal kalau diklik) - bertentangan
  dengan pengalaman "read-only" yang diminta role matrix buat Pimpinan.
  Ditambahkan `authUser.role !== "PIMPINAN"` ke kondisi render
  `<ApprovalForm>` di ketiga halaman - PIMPINAN sekarang lihat data +
  histori approval SAMA seperti sebelumnya, TAPI TIDAK LAGI lihat tombol
  aksi apapun. INI FIX UNTUK UX/KONSISTENSI ROLE MATRIX, BUKAN celah
  keamanan yang baru ditemukan (guard server-side sudah benar dari awal).
- `src/components/layout/AppShell.tsx` - `MENU_PIMPINAN` baru, CUMA 2 item (Dashboard
  Lintas Unit, Data Saya) - paling ringkas dari semua role, sesuai
  cakupan fitur Pimpinan yang memang paling sempit.
- Diverifikasi manual (PIMPINAN Wisnu Purnomo): Dashboard Lintas Unit
  tampil data SAMA dengan yang PPABP lihat (5.069 pegawai, tally 3
  domain, tile rekonsiliasi 4) TAPI tile rekonsiliasi bukan link dan tidak
  ada link "Kelola Anggaran & Realisasi" (dicek: nol `<a>` tag di konten
  utama halaman) - dashboard Tukin dicek terpisah, cuma tombol "Terapkan
  filter" yang muncul, TIDAK ADA tombol Setuju/Revisi/Tolak sama sekali.
  Verifikasi ini PURE READ-ONLY (tidak submit form apapun), jadi TIDAK
  ADA mutasi data yang perlu di-revert kali ini - beda dengan verifikasi
  OSDMA/PPABP/Admin sebelumnya.
- **Catatan 2026-10-22**: kartu "Status Dokumen & Anggaran" di Dashboard Lintas Unit (komponen shared `DashboardLintasUnit.tsx`, termasuk tampilan PIMPINAN) sudah DICABUT atas keputusan user (opsi a). Pimpinan kini tidak lagi melihat kartu/angka Anggaran di dashboard ini. Uraian Anggaran di atas dipertahankan sebagai riwayat.

**Detail authorization layer (langkah 3)**:
- Fungsi baru per role sesuai tabel di bawah: KASUBAG_TU (9 fungsi scope
  unit - presensi/kinerja/kalkulasi massal/telaah UM & lembur/dashboard
  unit/SK KGB/SK Hukuman Disiplin), OSDMA (`canUpdateSkPegawaiStruktural
  Fungsional`, `canApproveSkKgb`, `canApproveSkHukumanDisiplin`), PPABP
  (`canTelaahValidasiPengajuanLintasUnit`, `canUploadAnggaranRealisasi`,
  `canMonitorUbahStatusLintasUnit`, `canUsulkanPerubahanRole`,
  `canViewDashboardLintasUnit` - dipakai bareng PPABP/PIMPINAN/ADMIN),
  ADMIN (`canEksekusiPerubahanRole` - SENGAJA TIDAK dipakai PPABP, supaya
  cuma satu pihak yang eksekusi, sesuai role matrix poin 4 & 6).
- **Perubahan penting**: `canViewDataSendiri`/`canAjukanBanding`/
  `canCetakSlipGajiSendiri`/`canDownloadBuktiPotongPajakSendiri`/dst
  SEKARANG cuma cek kecocokan NIP + akun aktif, TIDAK LAGI mengecek
  `role === "PEGAWAI"` - soalnya role matrix eksplisit bilang "semua role
  di bawah otomatis punya privilege PEGAWAI juga". Efek sampingnya:
  halaman `/saya` yang sudah dibangun di fitur user & role versi awal
  SEKARANG otomatis bisa diakses SEMUA role (bukan cuma role PEGAWAI) buat
  lihat data diri sendiri - sudah diverifikasi manual (KASUBAG_TU Ayu
  Puspita Sari bisa buka `/saya` lewat URL langsung, data miliknya
  sendiri tampil benar). Link nav ke `/saya` buat role selain PEGAWAI
  BELUM ditambahkan (`src/components/layout/AppShell.tsx` masih nampilin menu approver
  vs "Data Saya" secara eksklusif) - itu keputusan UI, sengaja ditunda ke
  langkah 4.
- **ADMIN "privilege semua role"** diimplementasikan lewat helper eksplisit
  `cekRoleAtauAdmin`/`cekScopeSatkerAtauAdmin`/`cekPpabpAtauAdmin` di
  `permissions.ts` (BUKAN `user.role === "ADMIN"` tersebar ad-hoc) - biar
  gampang di-grep & dicabut kalau role ini dipecah lagi sebelum production
  (lihat TODO(confirm) besar di kepala file & enum `Role`). Fungsi
  admin-only sendiri (`canKelolaAssignmentRole`, `canEksekusiPerubahanRole`,
  `canMonitorKesehatanSistem`, `canKonfigurasiAdapter`) dan
  `canEditPresensiKinerjaLangsung` (invariant "tidak ada yang boleh edit
  langsung") SENGAJA TIDAK ikut bypass ini.
- Fungsi yang BELUM ditambahkan sama sekali (masih nunggu langkah UI buat
  tau kebutuhan detailnya): apapun terkait tampilan slip gaji (formatnya
  masih placeholder, lihat TODO(confirm) di atas).

### 7 role & cakupan fitur

| Role | Cakupan fitur |
|---|---|
| `PEGAWAI` (semua role lain otomatis punya privilege ini juga) | Lihat total pendapatan per komponen (Tukin/Uang Makan/Uang Lembur) periode berjalan & sebelumnya. Profil: status kepegawaian, presensi, kinerja terkini. Ajukan banding + upload bukti dukung. Lihat status banding sendiri (diajukan → verifikasi Kasubag TU → approval final OSDMA). Cetak/download slip gaji (placeholder, BELUM final - lihat item di bawah). Download bukti potong pajak (hasil UPLOAD MANUAL Kasubag TU/PPABP, pegawai cuma lihat/download, TIDAK BISA upload sendiri). |
| `KASUBAG_TU` | Privilege Pegawai + scope unit kerjanya: lihat semua pegawai unit, approval tahap 1 banding, tarik/upload manual data presensi (dasar bobot 30% Tukin), upload/koreksi predikat kinerja (bobot 70% Tukin - lewat `/predikat-kinerja`, upload file Rekap Penilaian e-Kinerja BKN, di-scope ke unitnya), tombol "tarik ulang data" presensi (BUKAN auto-sync - koreksi sebenarnya terjadi di e-Presensi eksternal), "ajukan semua pegawai unit" buat kalkulasi Tukin massal + preview nominal, telaah & ajukan Uang Makan unit, telaah/koreksi/ajukan Uang Lembur unit, dashboard unit (total pegawai, total nominal, status siklus, jumlah tertolak/belum diajukan - filter periode), ajukan SK KGB (approval OSDMA), input SK Hukuman Disiplin (approval OSDMA - TODO(confirm) besar, lihat di bawah). |
| `OSDMA` | Privilege Pegawai + approval final banding & SK KGB, update SK pegawai baru dilantik/naik pangkat. |
| `KEPALA_TIM` (2026-11-19) | Privilege Pegawai (hanya data diri sendiri) + membuat perintah lembur (SPKL) untuk anggota timnya di satker yang sama, khusus satker yang ada di `SPKL_AKTIF`. TIDAK masuk dashboard approver Tukin/Uang Makan/Uang Lembur, TIDAK masuk panel Kabar. |
| `PPABP` (Tim PPABP Rokeu) | Privilege Pegawai + tarik/upload manual presensi (fallback kalau Kasubag TU tidak bisa), upload rekap predikat kinerja e-Kinerja BKN lintas unit (`/predikat-kinerja`, fallback yang sama pola dengan presensi), telaah & validasi pengajuan Tukin/Uang Makan/Uang Lembur SEMUA unit, export ADK (3 jenis terpisah), upload Anggaran & Realisasi Belanja Pegawai, monitoring lintas unit + ubah status pengajuan, LIHAT & USULKAN perubahan role (eksekusi final di Admin), dashboard lintas unit (+ total Anggaran vs Realisasi), upload riwayat gaji induk dari ADK GPP + input honorarium (bahan slip gaji pegawai - lihat "Riwayat gaji pegawai (gaji induk) & slip gaji format asli"). |
| `PIMPINAN` | Privilege Pegawai + dashboard lintas unit SAMA seperti PPABP, read-only (tanpa approval/ubah data apapun). **PENGECUALIAN LEMBUR (keputusan user 2026-11-20)**: memantau dan MEMBUAT perintah lembur untuk unit sendiri, lihat bagian "PIMPINAN - pengecualian lembur" di bawah. |
| `ADMIN` | Privilege Pegawai + dashboard lintas unit (sama PPABP/Pimpinan) + konfigurasi sistem + **privilege SEMUA role di atas** + eksekusi final perubahan role. **BUKAN DESAIN FINAL production** - lihat TODO(confirm) besar di bawah. |

### TODO(confirm) / asumsi yang WAJIB dikonfirmasi sebelum production

- **ADMIN privilege penuh** (enum `Role` di schema.prisma, `canViewDataPayroll`
  di `src/auth/permissions.ts`) - SENGAJA diberi akses ke SEMUA fitur +
  seluruh data payroll, BERTENTANGAN dengan prinsip pemisahan kewenangan
  teknis vs bisnis yang sudah didokumentasikan sebelumnya (`ADMIN_SISTEM`
  lama SENGAJA tidak boleh lihat data payroll). Ini KHUSUS buat kebutuhan
  simulasi (satu akun nunjukin semua fitur ke stakeholder). **SEBELUM
  production, role ini WAJIB dipecah lagi** jadi System Admin (akses
  teknis saja: config, monitoring, eksekusi role assignment) + role bisnis
  terpisah - jangan biarkan pemisahan ini "lupa" karena kepraktisan demo.
- **ITJEN dihapus dari enum `Role`** - bukan keputusan permanen, cuma di
  luar cakupan simulasi/demo ini. Kalau auditor read-only dibutuhkan lagi,
  tinggal ditambahkan lagi ke enum + `src/auth/permissions.ts`.
- **Alur Banding 2 jenjang (Kasubag TU → OSDMA final)** - SEKARANG SUDAH
  DITETAPKAN di model `Banding` (schema.prisma) untuk kebutuhan simulasi
  ini, pakai pola `jenjang` yang sama dengan approval Tukin/Uang Makan/Uang
  Lembur (reuse `ApprovalLog` + `evaluasiApproval`). Ini MENJAWAB open item
  lama ("alur verifikasi sanggahan berapa tahap") TAPI belum konfirmasi
  resmi dari Biro OSDMA/Hukum - jangan anggap final buat production.
- **SK Hukuman Disiplin - alur approval OSDMA ASUMSI, BUKAN keputusan
  final** (lihat komentar panjang di model `SkHukumanDisiplin`,
  schema.prisma). Dikasih alur approval OSDMA (jenjang tunggal, pola sama
  dengan SK KGB) karena (1) Pasal 15 soal potongan disiplin belum
  diimplementasi di `business-logic/tukin.ts` (item 2 di "Yang BELUM ada"),
  (2) data ini sensitif. WAJIB dikonfirmasi ke OSDMA/Biro Hukum sebelum
  dipakai production. `jenisHukuman` sengaja free-text (bukan enum kaku)
  karena kategorisasi resmi (PP 94/2021) belum dipetakan ke sistem ini.
- **SK KGB disederhanakan jadi golongan saja** (model `SkKgb`) - sistem ini
  TIDAK punya tabel skala gaji pokok PNS/masa-kerja-golongan (di luar
  cakupan "don't replace, integrate", itu domain Web Gaji/BKN).
  `appliedAt`/`appliedBy` disiapkan tapi service layer yang benar-benar
  meng-update `Pegawai.golongan` SETELAH disetujui OSDMA **belum
  diimplementasikan** - baru schema.
- ~~**Slip gaji** - formatnya "placeholder dulu, jangan didesain sebagai
  final", tunggu format detail dari user.~~ **RESOLVED** - user memberi
  contoh slip ASLI cetakan PPABP Setjen, dan formatnya sekarang diikuti
  persis. Slip TETAP tidak punya model tersimpan sendiri (dihitung
  on-the-fly), TAPI sekarang ada model `GajiInduk` buat komponen gaji
  pokok/tunjangan yang memang datang dari luar - lihat bagian "Riwayat gaji
  pegawai (gaji induk) & slip gaji format asli" di bawah. PDF generation
  masih BELUM ada (tetap `window.print()`).
- **AnggaranRealisasi belum dipecah per jenis belanja** (Tukin/Uang
  Makan/Uang Lembur) - satu baris = total pagu/realisasi per satuan
  kerja+periode, karena kebutuhan dashboard saat ini cuma minta total.
  Kalau nanti butuh breakdown, itu perlu migrasi tambahan.
- **Usulan Perubahan Role** (model `UsulanPerubahanRole`, BUKAN nama yang
  diminta eksplisit user - dibuat buat mewadahi "PPABP usul, Admin
  eksekusi") - action/UI SUDAH ADA (langkah 4d PPABP mengusulkan, langkah
  4e Admin eksekusi/tolak). Bukan approval berjenjang seperti
  `ApprovalLog` - cuma usul (PPABP) lalu keputusan tunggal (Admin):
  eksekusi atau tolak. ~~**Gap yang ketemu**: model ini TIDAK punya kolom
  `satuanKerja`, jadi promosi ke `KASUBAG_TU` lewat alur ini menghasilkan
  akun "buta unit".~~ **RESOLVED** - unit kerja sekarang diminta di form
  EKSEKUSI (Admin), bukan di model usulannya, jadi tidak perlu migrasi.
  Lihat bagian "Bug akun ber-role Kasubag TU tapi tidak bisa lihat
  apa-apa (FIXED)" di bawah.
- **Kalkulasi massal Kasubag TU tidak punya pengaman "sudah APPROVED"** -
  tombol "Hitung sekarang" (`src/app/kasubag/kalkulasi/`) akan mem-buka-
  lagi siklus approval pegawai yang datanya sudah disetujui penuh (reset
  ke DRAFT, sesuai konvensi recalculation yang sudah ada), tanpa
  konfirmasi/peringatan UI dulu. Perlu diputuskan apakah ini perilaku yang
  diinginkan (recalculation memang harus selalu buka ulang siklus) atau
  butuh guard tambahan (skip pegawai yang sudah APPROVED kecuali dipaksa)
  sebelum dipakai ke luar simulasi.

### Seed data simulasi

Dijalankan BERURUTAN (urutannya penting - lihat catatan di tiap file):

```bash
npx tsx src/auth/seedUsers.ts        # 13 akun demo dgn role khusus
npx tsx src/db/seedSimulasi.ts       # presensi/kalkulasi/approval/banding/dst
npx tsx src/auth/seedAkunPegawai.ts  # akun PEGAWAI massal buat SISA pegawai
```

**`seedAkunPegawai.ts` HARUS terakhir** (atau minimal setelah
`seedUsers.ts`): skrip itu cuma membuat akun buat NIP yang BELUM punya
`User` sama sekali, jadi kalau dijalankan duluan, 13 akun demo bakal
terlanjur dibuat sebagai PEGAWAI dan `seedUsers.ts` yang jalan belakangan
tetap membenarkan role-nya (upsert) - tapi urutan di atas lebih aman &
tidak bikin bingung. Ketiganya idempoten kecuali bagian `banding`/SK/usulan
role di `seedSimulasi.ts` (lihat catatan di bawah).

**PENTING**: NIP di seed ini adalah NIP ASLI dari data pegawai yang sudah
diimpor (`prisma.pegawai`, ±5.069 baris via `src/jobs/importPegawaiXlsx.ts`)
- BUKAN pegawai fiktif baru, supaya karakter simulasi punya data kepegawaian
konsisten dengan basis data yang sudah ada. Dulu login memakai NIP sebagai
username sekaligus password; jalur itu sudah dihapus (2026-11-05), jadi akun
demo masuk lewat SSO saja.

13 akun lintas 6 role & 3 satuan kerja (+ 2 pimpinan lintas unit).

**NIP-nya TIDAK dicantumkan di sini.** Akun demo memakai NIP pegawai ASLI, dan
NIP tetap pengenal pegawai asli, jadi mencantumkannya di repo publik berarti
menerbitkan data kepegawaian. Daftarnya ada di `seed-akun-demo.json` (di-gitignore);
kodenya membacanya lewat `nipDemo("kunci")` di `src/db/akunDemo.ts`.

| Nama | Satuan kerja | Role | Skenario periode berjalan (7/2026) |
|---|---|---|---|
| Purnama Kusuma | Biro Keuangan dan BMN (`User.satuanKerja` = Pusdatik, lihat catatan multi-role) | `ADMIN` + SEMUA role lain sebagai role tambahan | lancar |
| Hanindita Widagdo | Biro Keuangan dan BMN | `PPABP` | lancar |
| Indraswari Purnomo | Biro Keuangan dan BMN | `PEGAWAI` | banding (baru DIAJUKAN) |
| Quraisy Kusuma | Biro Keuangan dan BMN | `PEGAWAI` | uang lembur tidak biasa (52 jam, kena cap 40 jam + anomali) |
| Jagaditya Saraswati | Biro Keuangan dan BMN | `PEGAWAI` | lancar |
| Maheswari Yudhanto | Pusdatik | `KASUBAG_TU` | lancar |
| Firmansyah | Pusdatik | `PEGAWAI` | Tukin DITOLAK jenjang 1 |
| Bramantya Adiwangsa | Pusdatik | `PEGAWAI` | belum diajukan approval sama sekali |
| Kalingga Legowo | Biro Umum | `KASUBAG_TU` | lancar |
| Gemilang Anggara | Biro Umum | `PEGAWAI` | banding (jenjang 1 SETUJU, menunggu final OSDMA) |
| Elang Sasmita | Biro Umum | `PEGAWAI` | lancar |
| Nirmala Hartanto | Biro OSDMA | `OSDMA` | lancar |
| Wisnu Purnomo | Sekretariat Jenderal | `PIMPINAN` | lancar |

Periode 6/2026 (periode lalu) SEMUA 13 karakter berstatus lancar/APPROVED
penuh (histori pembayaran). Detail tambahan yang ikut diseed:
SK KGB (Firmansyah, diajukan Ayu, `DIAJUKAN`), SK Hukuman Disiplin (Herry
Susanto, diajukan Luthfi, `DIAJUKAN`), Anggaran Realisasi (3 satuan kerja,
periode 7/2026), Bukti Potong Pajak 2025 (Alpha & Irwan), Usulan Perubahan
Role (Irwan mengusulkan Jagaditya Saraswati jadi `KASUBAG_TU`, status
`MENUNGGU`), ReconciliationStatus SELISIH (Jagaditya Saraswati, periode
7/2026, ditambahkan belakangan di langkah 4d khusus buat demo "handle
selisih" PPABP - lihat detail di situ).

Re-jalankan `seedSimulasi.ts` aman (idempotent - pakai upsert untuk
kalkulasi/presensi/kinerja/anggaran/bukti potong pajak; `banding`/SK/usulan
role pakai create biasa, jadi kalau di-run ulang akan bikin baris duplikat
untuk bagian itu - belum ditambah guard idempotency di situ, jangan run
dua kali tanpa sadar).

### Akun PEGAWAI massal (`src/auth/seedAkunPegawai.ts`)

SEMUA pegawai (±5.069) sekarang otomatis punya akun `User` role `PEGAWAI` -
bukan cuma 13 karakter simulasi. Tujuannya: siapapun bisa dites/login, dan
pengelolaan role tinggal MENGUBAH role akun yang sudah ada (Pegawai ->
Kasubag TU/OSDMA/dst) lewat halaman Admin, BUKAN bikin akun dari nol.

- **Idempoten & tidak merusak**: cuma membuat akun buat NIP yang belum
  punya `User`. Akun yang sudah ada (termasuk 6 akun ber-role khusus dari
  `seedUsers.ts`) TIDAK di-reset - aman di-run ulang, termasuk setelah ada
  penambahan data Pegawai baru dari `importPegawaiXlsx.ts`.
- `satuanKerja` diisi NULL (bukan disalin dari `Pegawai.satuanKerja`) -
  konsisten dengan konvensi skema: scoping PEGAWAI ke data sendiri lewat
  relasi NIP ke Pegawai, field `User.satuanKerja` cuma dipakai KASUBAG_TU
  (lihat komentar model `User` di schema.prisma).
- **Akses akun ini** (fakta 2026-11-05): login NIP (password = NIP) sudah
  DIHAPUS TOTAL dari kode. Akun PEGAWAI massal tidak bisa masuk lewat kata
  sandi; pegawai masuk HANYA lewat SSO Akun Kemnaker (padanan sidik NIK).
  Akun-akun ini tetap ada sebagai data role. Lihat TODO(legal-confirm) di
  `src/auth/session.ts`.

**Dampak ke UI "Kelola Assignment Role"** (`src/app/admin/role-assignment/`):
tabel akun di bawah SEKARANG cuma menampilkan akun ber-role SELAIN
`PEGAWAI` (kalau semua ditampilkan jadi 5.000+ baris dan tidak berguna
buat cari "siapa yang punya kewenangan khusus"). Buat mengubah role
pegawai biasa, pakai pencarian nama/NIP di atasnya - hasil pencarian
nampilin role akun yang berlaku sekarang sebagai chip, lalu tombol "Ubah
role" (kalau akunnya sudah ada) atau "Buat akun" (fallback buat pegawai
yang belum punya akun sama sekali, mis. data Pegawai yang diimpor SETELAH
`seedAkunPegawai.ts` terakhir dijalankan).

### Multi-role per akun & menu akun (buat kemudahan TESTING)

Satu akun bisa dikasih beberapa role, lalu pemiliknya ganti "sudut pandang"
sendiri lewat menu di tombol akun (sidebar kiri bawah) - TANPA logout-login
pakai NIP orang lain. Dipakai buat testing alur lintas role (mis. ajukan SK
KGB sebagai Kasubag TU, lalu approve sebagai OSDMA).

**Model mentalnya - INI YANG PALING PENTING**: ini BUKAN "role gabungan".
Pada satu waktu akun tetap berperan sebagai SATU **role aktif** saja
(disimpan di cookie sesi). Otorisasi tetap dievaluasi terhadap satu role itu
lewat `src/auth/permissions.ts` - TIDAK ADA fungsi izin yang meng-OR-kan
beberapa role sekaligus, dan tidak ada satupun fungsi di `permissions.ts`
yang diubah oleh fitur ini. Konsekuensi praktisnya: ADMIN yang sedang
memakai role Kasubag TU BENAR-BENAR kehilangan akses `/admin` sampai dia
ganti balik (sudah diverifikasi manual - lihat di bawah).

- **Skema**: `User.rolesTambahan Role[]` (migrasi
  `20260728000000_tambah_roles_tambahan_multi_role`, satu `ALTER TABLE`,
  aman di database kosong maupun yang sudah ada isi - baris lama otomatis
  `{}` = single-role, perilaku persis seperti sebelumnya). `User.role` tetap
  role UTAMA, dipilih manual Admin. Role UTAMA TIDAK menentukan role saat login (lihat seksi "Role bawaan saat login" di bawah).
- **`src/auth/roleAktif.ts`** (BARU, pure): `daftarRoleTersedia()` (role
  utama selalu paling depan, duplikat dibuang), `punyaMultiRole()`,
  `resolveRoleAktif()` (kandidat dari cookie kalau memang dimiliki, kalau
  tidak JATUH BALIK ke role utama), dan `LANDING_ROLE` (halaman tujuan per
  role). 12 unit test baru.
- **`getSessionAccount()` SEKARANG SELALU query database** (`src/auth/
  getSessionAccount.ts`) - dulu cuma mendekode cookie. Ini yang membuat role
  aktif tidak bisa jadi basi: (1) role aktif dicocokkan ulang dengan role
  yang benar-benar dimiliki akun, (2) akun yang dinonaktifkan langsung
  dianggap tidak login, (3) `satuanKerja` dibaca dari database. Return
  type-nya bertambah `rolesTersedia` (backwards compatible - field lama
  tetap ada). **Konsekuensi performa**: +1 query per halaman/action; belum
  jadi masalah di prototype ini, tapi ingat ini kalau nanti ada halaman yang
  memanggilnya berkali-kali.
- **`ambilUserSesi()`** (di file yang sama) = baris `User` LENGKAP dengan
  `role` sudah diganti role aktif. MENGGANTIKAN pola lama `getSessionAccount()`
  lalu `prisma.user.findUnique({ where: { nip: akun.nip } })` di ~15 Server
  Action - pola itu selalu memakai role UTAMA, jadi kalau dibiarkan, user
  yang sedang ganti role tetap dinilai dengan role lamanya. **Kalau nanti
  nulis action baru, pakai `ambilUserSesi()`, JANGAN `prisma.user.findUnique`
  by nip lagi.**
- **JANGAN `revalidatePath` di Server Action halaman yang memuat daftar
  pegawai/akun, kalau response-nya tidak boleh membawa daftar itu.** Di Next.js,
  `revalidatePath` membuat response POST Server Action ikut memuat render ulang
  halaman, jadi 100+ akun berkewenangan ikut terkirim ke browser (F-02 pentest,
  2026-11-09). Kembalikan hanya baris yang berubah (lihat
  `src/app/admin/role-assignment/actions.ts`); angka ringkasan dan tab baru segar
  setelah muat ulang halaman.
- **UI**: `src/components/layout/AccountMenu.tsx` (BARU) - tombol akun jadi popover berisi
  daftar "Ganti role" (role aktif ditandai centang & tidak bisa diklik) +
  Logout. Menu "Ganti role" cuma muncul kalau akun punya >1 role. Tombol
  Logout yang dulu berdiri sendiri di kaki sidebar DAN di topbar mobile
  SUDAH DIHAPUS - di mobile, sisi kanan topbar sekarang chip role yang
  sedang aktif, logout-nya lewat drawer.
- **Ganti role** lewat route `/api/auth/ganti-role` (server action `gantiRoleAction` sudah DIHAPUS 2026-11-11, tak terpakai) cuma menerbitkan ulang
  cookie sesi. TIDAK mengubah data akun sama sekali (`User.role` di database
  tetap role utama) dan TIDAK menulis `AuditTrail` (bukan perubahan data) -
  lihat catatan di bawah soal implikasinya. Role tujuan diverifikasi ULANG
  ke database, bukan dipercaya dari form.
- **Login memakai `LANDING_ROLE[pilihRoleBawaan(...)]`** (urutan role bawaan: lihat seksi di bawah) - dulu semua role
  non-PEGAWAI mendarat di `/tukin`, padahal `/tukin` tidak ada di menu
  OSDMA/PIMPINAN/ADMIN. Sekarang tiap role diarahkan ke dashboard menu
  pertamanya (PEGAWAI `/saya`, KASUBAG_TU `/kasubag`, OSDMA `/osdma`, PPABP
  `/ppabp`, PIMPINAN `/pimpinan`, ADMIN `/admin`). Ini perbaikan sampingan
  yang kebawa fitur ini, bukan permintaan terpisah.
- **UI Admin** (`/admin/role-assignment`): tiap baris akun dapat blok
  checkbox "Role tambahan (buat testing)". Field "Satuan kerja" sekarang
  muncul kalau KASUBAG_TU ada di role utama ATAU role tambahan (satu akun
  cuma punya SATU `satuanKerja`) - dan action-nya MENOLAK simpan kalau
  KASUBAG_TU dipilih tapi satuan kerjanya kosong, supaya tidak bikin akun
  "buta unit". Tabel "akun dengan kewenangan khusus" sekarang juga
  memunculkan akun ber-role PEGAWAI yang punya role tambahan.
- **Seed**: akun demo ADMIN (Alpha Sandro) dikasih
  SEMUA role lain sebagai role tambahan + `satuanKerja` diisi Pusdatik
  (WAJIB, karena KASUBAG_TU ada di daftarnya). Jadi satu login itu cukup
  buat keliling semua sudut pandang. Akun demo lain tetap single-role.

**TODO(confirm) - BUKAN desain final production**: satu orang memegang
beberapa kewenangan sekaligus bertentangan dengan pemisahan kewenangan
(pengaju SK KGB tidak seharusnya juga jadi approver-nya). Sebelum
production, putuskan: kolom `rolesTambahan` dihapus, atau dibatasi (cuma
lingkungan non-production / kombinasi role tertentu). Catatan penting kalau
tetap dipakai: pergantian role TIDAK dicatat di `AuditTrail`, jadi
`ApprovalLog` cuma menunjukkan NIP approver - TIDAK menunjukkan role apa
yang sedang dipakai waktu aksi itu dilakukan.

**Diverifikasi manual** (dev lokal, akun Alpha Sandro): login mendarat di
`/admin`; menu akun menampilkan 6 role dengan Admin bercentang; ganti ke
Kasubag TU -> sidebar berubah jadi MENU_KASUBAG, redirect ke `/kasubag`
dengan scope Pusdatik (81 pegawai), dan `/admin` jadi "Akses ditolak"
(bukti otorisasi ikut role AKTIF, bukan role utama di database); role
tambahan dihapus lewat SQL saat sesi masih jalan -> halaman berikutnya
otomatis balik ke ADMIN (bukti cookie basi tidak dipercaya); assign role
tambahan lewat UI Admin tersimpan benar di database + tercatat di
`AuditTrail`; login akun single-role (Maheswari Yudhanto) -> menu akun cuma
berisi Logout, tanpa bagian "Ganti role"; logout dari menu baru berfungsi.
Semua mutasi verifikasi (role tambahan Ayu + baris AuditTrail-nya) SUDAH
DI-REVERT.

### Role bawaan saat login, Role Pegawai wajib & putus sesi (2026-11-11)

- **Urutan role bawaan** (`URUTAN_ROLE_BAWAAN` dan `pilihRoleBawaan()` di `src/auth/roleAktif.ts`): PIMPINAN > KASUBAG_TU > PPABP > OSDMA > KEPALA_TIM > PEGAWAI > ADMIN, atas gabungan role utama + tambahan (KEPALA_TIM ditambahkan 2026-11-19, lihat bagian "Role KEPALA_TIM" di bawah). Keputusan user final 2026-11-11 (tabel konfigurasi akun). Contoh: Kasubag TU + PPABP masuk sebagai Kasubag TU. ADMIN hanya bila satu-satunya role.
- **Role UTAMA tidak menentukan login.** `User.role` tetap dipilih manual Admin di `/admin/role-assignment`, tapi saat login yang dipakai selalu hasil `pilihRoleBawaan()`. Berlaku untuk semua jalur login (SSO, kata sandi dev, akun penguji). Setelah login selalu ke dashboard role bawaan, tanpa kembali ke halaman terakhir. Akun dev (semua role tambahan) mendarat di PIMPINAN; ini menggantikan catatan "login mendarat di `/admin`" di bagian "Diverifikasi manual" di atas.
- **Kelola Role** menampilkan "Masuk sebagai: X". Kalimat aturan di halaman itu diturunkan dari `URUTAN_ROLE_BAWAAN`; jangan ditulis manual.
- **Role PEGAWAI wajib**: setiap akun yang NIP-nya ada di `Pegawai` wajib punya PEGAWAI, sebagai role utama atau tambahan. Logika di `src/auth/rolePegawaiWajib.ts` (`lengkapiRolePegawai`, `kekuranganRolePegawai`), diterapkan di Kelola Role (ubah dan buat akun) dan eksekusi usulan role (dua jalur; audit kini memuat `rolesTambahan` sebelum). Chip PEGAWAI terkunci dengan keterangan "wajib untuk pegawai".
- **Penyebab akun yang melanggar**: role utama diganti dari PEGAWAI tanpa PEGAWAI dipindah ke tambahan. Job `npm run lengkapi:role-pegawai` (`src/jobs/lengkapiRolePegawai.ts`): uji kering bawaan, `-- --terapkan` untuk menulis, batch 500, satu AuditTrail per akun, tanpa NIP/nama di log. Uji kering lokal 2026-11-11: 4 dari 5.075 akun (1 PPABP, 2 KASUBAG_TU, 1 OSDMA).
- Job ini TIDAK menaikkan `sesiVersi`: pengguna yang sedang login melihat role baru setelah masuk ulang.
- **Putus semua sesi** (Admin): tombol di `/admin/role-assignment` memanggil `putusSemuaSesiAction` (`src/app/admin/role-assignment/actions.ts`), yang menaikkan `User.sesiVersi` sehingga semua perangkat keluar. Aturan sesi lengkap ada di `gajihub-akses-sso-deploy`.

### Role KEPALA_TIM & daftar diizinkan (2026-11-19, SPKL tahap 1)

- **Role baru `KEPALA_TIM`** (enum `Role`, migrasi `prisma/migrations/20261119090000_role_kepala_tim`, BELUM diterapkan). Fungsi: membuat perintah lembur (SPKL) untuk anggota timnya. Bukan verifikator: TIDAK melihat rekap Tukin/Uang Makan/Uang Lembur unit, hanya data dirinya sendiri (`canViewDataSendiri`). Landing `/kepala-tim` masih halaman minimal; form perintah menyusul tahap 5.
- **Aturan daftar diizinkan** (keputusan 2026-11-19): role BARU TIDAK otomatis lolos ke data lintas pegawai. Pola lama "semua role kecuali PEGAWAI" DIGANTI daftar eksplisit di tiga tempat:
  - `canViewApproverDashboard` (`src/auth/permissions.ts`, konstanta `ROLE_DASHBOARD_APPROVER`): KASUBAG_TU, OSDMA, PPABP, PIMPINAN, ADMIN. Dipakai dashboard Tukin/Uang Makan/Uang Lembur.
  - `ROLE_PANEL_KABAR` (`src/lib/kabar/rolePanelKabar.ts`): KASUBAG_TU, OSDMA, PPABP, PIMPINAN, ADMIN. Panel Kabar di AppShell memakai ini.
  - `tentukanCakupan` (`src/app/kabarData.ts`): memakai `ROLE_PANEL_KABAR` yang sama; KASUBAG_TU tanpa unit tetap tidak dapat panel.
  - KEPALA_TIM tidak ada di ketiganya: ditolak dashboard approver dan panel Kabar.
- **`canBuatPerintahLembur(user, satkerKepalaTim, satkerAnggota, tanggalIso)`** (`src/auth/permissions.ts`): akun aktif, role aktif KEPALA_TIM atau PIMPINAN (PIMPINAN: lihat bagian di bawah), satker kepala tim dan anggota sama dan tidak kosong, dan SPKL berlaku di satker itu pada tanggal perintah (`spklAktifUntuk`). ADMIN SENGAJA tanpa bypass.
- **PIMPINAN - pengecualian lembur** (keputusan user 2026-11-20). Pengecualian dari "PIMPINAN read-only" HANYA untuk lembur:
  - Boleh memantau (`/pimpinan/lembur`, menu "Pemantauan") dan MEMBUAT perintah lembur (`/kepala-tim`, menu "Perintah Lembur") untuk UNIT SENDIRI saja.
  - Unit diambil dari tabel `Pegawai` lewat NIP akun (`satkerPegawaiAkun`), BUKAN dari `User.satuanKerja`. Tanpa baris Pegawai, atau beda unit, ditolak.
  - ADMIN tetap ditolak. Tidak ada pengecualian lain untuk PIMPINAN (tetap read-only di luar lembur).
  - `canBukaHalamanPerintahLembur(user)` (menggantikan `canBukaHalamanKepalaTim`) membuka `/kepala-tim` untuk KEPALA_TIM dan PIMPINAN. Guard role saja, gerbang satker tetap lewat `berlakuMulaiSpkl`.
  - `canLihatPerintahLemburUnit(user, targetSatuanKerja, satkerPegawaiAkun?)`: untuk PIMPINAN, cocok bila `satkerPegawaiAkun` sama dengan unit target. Untuk role lain, komposisi `canExportRekapUnit`. Dipakai `/pimpinan/lembur` dan `/berkas/spkl-harian`.
- **Akun dev dan role KEPALA_TIM**: login akun dev (`src/app/login/actions.ts`, `src/app/api/auth/login/route.ts`) menambahkan role KEPALA_TIM ke `rolesTambahan` SEKALI bila belum ada. Alasan: Admin tidak bisa mengubah role akunnya sendiri, jadi sisi Kepala Tim tidak bisa dicoba tanpa SSO. Akun non-dev tidak tersentuh.
- **Gerbang pilot SPKL satu tempat**: `src/lib/lembur/gerbangSpkl.ts` (`SPKL_AKTIF`: Biro Keuangan dan Barang Milik Negara, berlaku mulai 2026-12-01, `TODO(confirm)`). Nama satker pilot tidak ditulis di berkas lain; menambah satker = menambah satu baris di sana.
- **Daftar role tunggal**: `SEMUA_ROLE` (`src/auth/roleLabel.ts`) menggantikan daftar role manual di `/admin/role-assignment` dan `/ppabp/usulan-role`. Role baru cukup ditambah di `roleLabel.ts`, lalu daftar diizinkan di atas diputuskan sendiri.
- Enam kepala tim diberi role `KEPALA_TIM` lewat UI admin oleh user (bukan lewat seed atau repo). NIP tidak boleh masuk repo.

### Data Pegawai (`/pegawai`) - ADMIN / PPABP / KASUBAG_TU

Halaman perbaikan data pokok pegawai, diminta user karena satuan kerja yang
salah/kosong bikin pegawai "hilang" dari semua rekap. SATU halaman dipakai
bertiga (bukan tiga salinan di `/admin`, `/ppabp`, `/kasubag`) - yang beda
cuma cakupan datanya, dan itu diurus fungsi izin.

- **Izin baru** di `src/auth/permissions.ts` (+13 unit test):
  `canKelolaDataPegawai` (buka halamannya - ADMIN/PPABP/KASUBAG_TU saja,
  OSDMA/PIMPINAN/PEGAWAI ditolak), `canEditDataPegawai(user, satkerTarget)`
  (KASUBAG_TU cuma unitnya sendiri), dan `canPindahSatuanKerjaPegawai` -
  **mutasi keluar unit SENGAJA cuma PPABP & ADMIN**: buat Kasubag TU itu
  operasi satu arah yang tidak bisa dia batalkan sendiri (begitu pegawainya
  pindah, dia langsung di luar jangkauannya).
- Field yang bisa diubah: nama, unit kerja, satuan kerja, jabatan, golongan,
  kelas jabatan (divalidasi 1-17, di luar itu lookup tarif tukin pasti
  gagal), status pegawai, TMT SK. **NIP SENGAJA read-only** - itu kunci
  relasi ke akun `User`, presensi, kalkulasi, banding, dan seluruh seed.
- **BEDA dari `/osdma/update-sk`** (yang sudah ada): halaman OSDMA itu
  KHUSUS perubahan karena SK (jabatan/golongan/kelas/TMT) dan lintas satker
  tanpa batas. Yang ini perbaikan data pokok TERMASUK satuan kerja, dengan
  Kasubag TU di-scope. Keduanya sama-sama menulis `AuditTrail`, jadi
  jejaknya tetap ada lewat jalur manapun. Sengaja tidak digabung - beda
  role, beda cakupan field, beda scoping.
- Halaman ini juga menampilkan **panel "Akun login pegawai ini"** (role +
  unit AKUN). Tujuannya menunjukkan bahwa `User.satuanKerja` (unit AKUN,
  dipakai buat scoping) itu kolom yang BEDA dari `Pegawai.satuanKerja`
  (unit ORANGNYA) - kebingungan antara keduanya yang bikin keluhan "role
  sudah diganti tapi tidak bisa lihat apa-apa".
- Tanpa kata kunci pencarian: KASUBAG_TU langsung dapat roster unitnya
  (~80 baris), ADMIN/PPABP diminta mencari dulu (5.069 baris tidak berguna
  ditampilkan semua).

### Bug "akun ber-role Kasubag TU tapi tidak bisa lihat apa-apa" (FIXED)

Penyebabnya BUKAN data yang hilang, tapi akun ber-role `KASUBAG_TU` dengan
`User.satuanKerja` NULL - lolos guard role, tapi tidak cocok dengan satuan
kerja manapun, jadi setiap halaman unit tampil kosong TANPA penjelasan.
Ini gap yang sudah didokumentasikan sejak langkah 4e (lihat "Detail UI
Admin"), sekarang ditutup dari empat sisi:

1. **`/admin/usulan-role` (sumber utamanya)** - eksekusi usulan dulu cuma
   `update({ role })`, tidak pernah mengisi `satuanKerja`. Sekarang form
   eksekusinya punya field unit kerja (WAJIB kalau role yang diusulkan
   KASUBAG_TU, prefill dari satuan kerja data pegawainya), dan action-nya
   menolak eksekusi tanpa unit. **SENGAJA TIDAK menambah kolom
   `satuanKerja` ke model `UsulanPerubahanRole`** (tidak perlu migrasi):
   unit ditentukan saat EKSEKUSI oleh Admin, bukan saat PPABP mengusulkan -
   PPABP mengusulkan orangnya, Admin yang tahu penempatannya. Ini
   menggantikan TODO(confirm) lama yang menyebut opsi "tambah kolom atau
   dokumentasikan sebagai langkah manual dua tahap".
2. **`/admin/role-assignment`** - banner kuning di atas halaman yang
   mendaftar semua akun Kasubag TU tanpa unit, plus peringatan per-baris.
   Field satuan kerja sekarang prefill dari satuan kerja data pegawainya
   kalau unit akunnya masih kosong.
3. **`/pegawai`** - kalau yang login KASUBAG_TU tanpa unit, halaman ini
   TIDAK menampilkan tabel kosong, tapi menjelaskan penyebab & jalan
   keluarnya.
4. `ubahAssignmentRoleAction` sudah menolak simpan kalau KASUBAG_TU dipilih
   tanpa satuan kerja (ditambahkan bareng fitur multi-role).

### Bug "akun multi-role kehilangan jangkauan PPABP" (FIXED)

Diminta user: akun ADMIN yang sedang memakai role PPABP harus bisa upload
untuk unit MANA SAJA dan edit pegawai MANA SAJA, "biar gak cuma PPABP yang
bisa tindak lanjut".

**Ternyata memang tidak bisa**, dan penyebabnya bukan di halaman-halaman
baru: `cekPpabp()` (`src/auth/permissions.ts`) menurunkan cakupan PPABP dari
`User.satuanKerja` - kalau kolom itu terisi, PPABP dianggap "PPABP per
satker" dan dikunci ke unit itu. Padahal kolom itu milik KASUBAG_TU dan
**WAJIB terisi** kalau akunnya punya role Kasubag TU (`ubahAssignmentRoleAction`
menolak simpan tanpa unit). Akun ADMIN demo memegang SEMUA role sekaligus,
jadi `satuanKerja`-nya = Pusdatik - dan begitu dia ganti sudut pandang ke
PPABP, jangkauannya menciut ke Pusdatik saja.

**Gagalnya diam-diam, dan itu bagian terburuknya**: halaman-halamannya TETAP
menampilkan semua unit (`dashboardScope.ts` dan `/pegawai` cuma memaksa
scope buat KASUBAG_TU), jadi datanya kelihatan tapi setiap aksi ditolak.
Yang ikut kena bukan cuma upload & edit pegawai yang disebut user, tapi juga
`canApproveJenjangFinal`, `canHandleSelisih`, `canViewRekonsiliasiLintasSatker`,
`canTelaahValidasiPengajuanLintasUnit`, `canMonitorUbahStatusLintasUnit`, dan
`canPindahSatuanKerjaPegawai`.

**Perbaikan**: `cekPpabp()` TIDAK LAGI membaca `satuanKerja` - PPABP selalu
lintas satker (sesuai asumsi pilot "tim PPABP pusat" yang memang berlaku
sekarang). Parameter `targetSatuanKerja` sengaja DIPERTAHANKAN di
signature-nya supaya kalau nanti scoping per-satker jadi diputuskan, cukup
fungsi itu yang diubah.
- **Ini TIDAK melebarkan kewenangan PPABP yang asli**: semua akun PPABP
  sungguhan punya `satuanKerja` NULL, jadi perilakunya persis sama seperti
  sebelumnya. Satu-satunya akun yang berubah adalah akun ADMIN demo - yang
  memang sudah punya privilege penuh lewat role utamanya.
- **Ganti role TETAP berarti**: sebagai PPABP, akun admin tetap KEHILANGAN
  `canKelolaAssignmentRole`/`canEksekusiPerubahanRole`/
  `canMonitorKesehatanSistem`/`canKonfigurasiAdapter`. Ada test khusus buat
  ini supaya tidak ada yang "memperbaiki" bug ini dengan cara meng-OR-kan
  seluruh role yang dimiliki - itu akan membatalkan seluruh gunanya ganti
  role.
- **Kolom `satuanKerja` tetap berfungsi penuh buat KASUBAG_TU** - akun yang
  sama, waktu berperan sebagai Kasubag TU, TETAP terkunci ke unitnya.
- Komentar `User.satuanKerja` di `schema.prisma` ikut diperbarui (perubahan
  KOMENTAR saja - `prisma migrate diff` menghasilkan migrasi KOSONG, tidak
  ada perubahan database).

**Test**: 1 test lama diganti (dulu mengunci "PPABP per-satker cuma
diizinkan buat satkernya"), 5 test baru khusus skenario akun multi-role -
termasuk yang memastikan hak khusus ADMIN TIDAK ikut terbawa, dan yang
memastikan role KASUBAG_TU-nya tetap terkunci unit.

**Diverifikasi manual** (production build, akun Alpha Sandro): login ->
`/admin`; ganti role ke PPABP lewat menu akun -> menu Admin hilang (bukti
bypass ADMIN tidak berlaku); upload rekap e-Kinerja berisi 28 pegawai **Biro
Keuangan** (bukan Pusdatik) -> 28 tersimpan, filter satuan kerja tetap
muncul; buka `/pegawai` untuk pegawai **Biro Umum** -> form edit tampil
(bukan "di luar kewenangan kamu"), field satuan kerja aktif; submit form ->
diterima, `AuditTrail` mencatat `"sumber":"Edit data pegawai (PPABP)"`.
Submit dilakukan TANPA mengubah nilai apa pun (data Elang Sasmita sebelum &
sesudah identik) dan baris AuditTrail uji itu sudah dihapus.



## Rincian lengkap 38 kolom untuk PPABP di `/tukin` (2026-11-11)

- **Aturan**: PPABP yang sudah memilih satu satker boleh melihat rincian lengkap
  (38 kolom, sama dengan Kalkulasi Unit Kasubag TU) lewat `/tukin?rincian=1`.
  Hanya unit yang SUDAH mengirim rekap yang tampil. Kelas jabatan memakai nilai
  EFEKTIF (sama dengan tabel ringkas & ADK), tanpa penanda basi.
- **Bawaan tetap ringkas** (7 kolom, keputusan 2026-09-06); "Tampilkan ringkas"
  kembali ke tampilan itu.
- **Satu sumber tabel**: komponen server `src/components/tables/TabelRincianTukinLengkap.tsx`
  dipakai `/tukin` dan `/kasubag/kalkulasi`. Ubah di satu tempat, jangan menyalin
  kolomnya ke halaman lain. `TabelRincianUnit` menerima prop `aksi` untuk tombol.
- Rekap presensi hanya di-query saat tampilan lengkap.
- Tombol "Kembali ke Rincian Tukin" di `/tukin/presensi/[nip]` hanya muncul kalau
  halaman itu dibuka dengan `dari=tukin`.
- Test: `src/app/tukin/__tests__/rincianLengkapPpabp.render.test.tsx` (3 kasus).

## Koreksi jam presensi: hanya Kasubag TU unit pegawai (2026-11-11)

- **Izin `canKoreksiJamPresensi(user, satkerPegawai)`** di `src/auth/permissions.ts`: akun aktif, role `KASUBAG_TU`, dan `user.satuanKerja` sama persis dengan satker pegawai yang dikoreksi. Satuan kerja kosong ditolak. Ini satu-satunya pemberi hak koreksi jam.
- **Dua jalur, satu izin**: `/tukin/presensi/[nip]` (`actionsKoreksi.ts`) dan tabel lembur Kalkulasi Unit (`src/app/kasubag/kalkulasi/actions.ts`). Satker diambil dari database, bukan dari form.
- **ADMIN SENGAJA TIDAK BYPASS.** Berbeda dengan `cekRoleAtauAdmin` dkk, izin ini tidak punya jalur ADMIN. Hibah `satuanKerjaTambahan` juga tidak ikut. PPABP dan ADMIN kehilangan hak koreksi, tetapi tetap bisa melihat koreksi, bukti, dan kartu jumlah koreksi per unit.
- **Preseden: `canTandatanganiSptjmUnit`** (`src/auth/permissions.ts`). Koreksi jam juga berisi pernyataan "saya sudah memeriksa bukti dan bertanggung jawab", dan pernyataan semacam itu melekat pada orang yang memegang unitnya. Karena itu aturannya disalin: tanpa bypass ADMIN, tanpa hibah.
- **Melihat bukti**: `canLihatBuktiKoreksiPresensi(user, {nipPegawai, satuanKerjaPegawai})` memberi akses kepada pegawai ybs (`canViewDataSendiri`), Kasubag TU unit (`canKoreksiJamPresensi`), dan PPABP/ADMIN (`cekPpabpAtauAdmin`). OSDMA dan PIMPINAN tidak termasuk.
- **Risiko yang diterima user (2026-11-11)**: unit tanpa akun Kasubag TU tidak bisa dikoreksi sama sekali. Kalau nanti butuh jalur lain, itu keputusan baru.
- Komentar `canEditPresensiKinerjaLangsung` diperbarui; fungsinya tetap `false` untuk semua role. Detail alur dan pengamannya: `gajihub-presensi-epresensi`.
