import { defineConfig } from "vitest/config";
import path from "node:path";

// Konfigurasi khusus latihan magang. Berkas uji memakai akhiran `.uji.ts`
// (bukan `.test.ts`) supaya `npm test` proyek utama tidak ikut menjalankannya.
export default defineConfig({
  test: {
    root: path.resolve(__dirname),
    include: ["soal/**/*.uji.ts"],
  },
});
