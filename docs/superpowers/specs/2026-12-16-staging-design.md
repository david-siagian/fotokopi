# Staging dengan salinan data produksi

## Tujuan

Sebelum `dev` di-merge ke `main`, rilis dicoba dulu di lingkungan terpisah yang memakai salinan data produksi. Yang diuji: migrasi berjalan di data asli dan aplikasi bekerja dengan menu, pesanan, dan pengaturan yang sebenarnya. Web live tidak tersentuh selama uji.

Bukan tujuan: rilis bertahap per persen pengunjung, sinkronisasi data terus-menerus, atau menyamarkan nama pemesan (nama yang tersimpan hanya nama pendek; pemilik memutuskan disalin apa adanya).

## Pendekatan

Dipilih A (staging dengan salinan data prod) daripada B (rilis bertahap), karena risiko terbesar ada di migrasi, dan B tetap menjalankan migrasi langsung di database prod.

## Bentuknya

- Worker terpisah `kedai-staging` di `https://kedai-staging.fotokopi.workers.dev`, dengan database D1 sendiri `fotokopi-staging-db`. Worker `kedai` (prod) dan preview tidak berubah.
- Workflow manual baru **Staging** di GitHub Actions (tombol Run workflow, dari `dev`):
  1. Ekspor database prod (hanya baca).
  2. Buat ulang database staging (hapus lalu buat, lokasi APAC), lalu impor struktur prod dan isinya per tabel, induk sebelum anak (`scripts/table-order.mjs`). Satu file ekspor utuh tidak bisa diimpor ke database kosong karena isi tabel anak ditulis sebelum tabel induknya.
  3. Jalankan migrasi yang belum ada di prod pada salinan itu.
  4. Deploy kode `dev` ke `kedai-staging`.
- ID database staging dicari lewat nama di setiap run dan diisikan ke `wrangler.jsonc` di salinan CI saja; repo menyimpan penanda `00000000-…`.
- Tombol Run workflow baru muncul setelah `staging.yml` ada di `main` (aturan GitHub untuk `workflow_dispatch`). Run pertama untuk rilis ini dijalankan lewat pemicu push sementara di branch `staging-env`, yang sudah dihapus.
- Aplikasi tidak butuh secret lain selain binding `DB`, jadi tidak ada secret yang perlu disalin.
- Alur rilis: merge ke `dev` → jalankan Staging → coba di staging → merge `dev` ke `main` (dengan backup otomatis sebelum migrasi).

## Batasan

- Ekspor D1 mengunci database prod sebentar selama ekspor (data sekarang kecil, hitungan detik).
- Pesanan yang dibuat di staging tidak pernah masuk ke prod dan hilang di run berikutnya.
- Akun admin ikut tersalin, jadi login staging memakai akun prod.
- Alamat `kedai-staging.fotokopi.workers.dev` publik seperti alamat prod, kecuali pemilik menyalakan Cloudflare Access untuk worker itu di dashboard (Workers → kedai-staging → Settings → Domains & Routes).

