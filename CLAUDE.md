# CLAUDE.md

## Identitas commit

- Commit harus atas nama orang yang sedang bekerja, bukan `Claude`. Sebelum commit, cek `gh api user --jq '"\(.id) \(.login) \(.name)"'`, lalu set di repo:
  - `git config user.name "<nama>"`
  - `git config user.email "<id>+<login>@users.noreply.github.com"`
- Jika `git config user.email` masih `noreply@anthropic.com`, atur dulu sebelum commit. Jika `gh api user` tidak mengembalikan login, tanyakan ke user.
- Jangan menulis ulang history commit lama hanya untuk mengganti author.
- Jangan menambahkan baris `Claude-Session: ...` (URL sesi) di pesan commit maupun deskripsi PR. Baris `Co-Authored-By` boleh tetap ada.

## Aturan alur kerja Git

- Setiap permintaan fitur baru atau bug fix dikerjakan di branch kerja tersendiri dengan awalan sesuai jenisnya: `feature/<nama>`, `fix/<nama>`, `chore/<nama>`, `docs/<nama>`, atau `refactor/<nama>` (tanpa awalan nama orang). Jangan bekerja langsung di `main`.
- Branch kerja baru selalu ditarik dari `origin/main` (setelah `git fetch origin main`), supaya hanya berisi perubahan fitur/fix itu sendiri.
- Branch `dev`, `dev-david`, dan `dev-viko` tidak lagi dipakai dalam alur ini. Jangan membuat branch kerja dari sana dan jangan merge ke sana.
- Setiap push ke branch mana pun selain `main` otomatis menjalankan GitHub Actions: type check, migrasi database preview (`fotokopi-preview-db`, dipakai bersama semua branch kerja), lalu deploy preview. Migrasi D1 di branch kerja langsung diterapkan ke database preview itu, jadi jangan push migrasi yang belum siap diuji.
- Jika perubahan hanya dokumen (mis. `README.md`, `CLAUDE.md`, `docs/`) atau hal lain yang tidak berdampak ke aplikasi, tidak perlu mengirim URL preview (dan tidak perlu menunggu cek deploy); cukup laporkan perubahannya dan tanyakan soal merge.
- Sebelum memberikan URL preview, pastikan deploy-nya berhasil dulu. Tunggu run GitHub Actions (`build.yml`) untuk commit terakhir branch itu selesai dengan sukses (`gh api repos/david-siagian/fotokopi/actions/runs?head_sha=<sha>`; semua job `check`, `migrate-preview`, dan `deploy` harus `success`). Lalu pastikan deploy Cloudflare-nya juga berhasil: langkah deploy di job itu sukses dan URL preview menjawab (mis. `curl -sI <url>` mengembalikan 200). Jika ada yang gagal atau belum selesai, jangan kirim URL: perbaiki atau laporkan kegagalannya ke user beserta log singkatnya.
- Setelah pengerjaan selesai (kode sudah di-commit, build/cek berhasil, dan branch sudah di-push), berikan URL preview branch tersebut dengan format:

  `https://<nama-branch>.fotokopi.party`

  `<nama-branch>` mengikuti aturan alias di `.github/workflows/build.yml`: huruf kecil, karakter selain huruf/angka diganti `-`, tanpa `-` di awal/akhir, maksimal 50 karakter.
- Setiap akhir pengerjaan selalu tanyakan: **"Apakah sudah sesuai dan bisa dimerge ke main?"**
- **Jangan merge sebelum user menyetujui.** Setelah disetujui:
  1. `git fetch origin main`. Jika `main` sudah maju, merge `origin/main` ke branch kerja lebih dulu dan push, supaya konflik atau bentrok nomor migrasi muncul di branch kerja, bukan di `main`.
  2. Pindah ke `main` (`git checkout -B main origin/main`), lalu `git merge --no-ff <branch-kerja>` dan push `main` ke `origin`.
- Push ke `main` langsung men-deploy produksi (`https://fotokopi.party`) dan memigrasi `fotokopi-db` (dengan backup otomatis sebelum migrasi). Karena itu merge ke `main` hanya dilakukan setelah user menyetujuinya secara eksplisit.
- Branch kerja tidak dihapus setelah dimerge. Workflow `prune-merged-branches.yml` menghapusnya otomatis kalau sudah dimerge ke `main`, tidak ada commit tertinggal, dan tidak aktif 7 hari. Jangan menghapus branch kerja secara manual kecuali diminta.
- Nomor migrasi D1 harus berurutan dan unik. Sebelum membuat migrasi baru, periksa `migrations/` di `origin/main` dan di branch kerja lain yang masih aktif agar nomornya tidak bentrok.
- Jangan force-push ke `main`.
- Jika terjadi konflik saat merge, hentikan dan tanyakan ke user sebelum menyelesaikannya.
- Jangan membuat pull request kecuali diminta secara eksplisit.

## Aturan pengecekan

- Jangan menjalankan `astro check` (terlalu lambat). Cukup tinjau diff secara manual; build penuh hanya jika diminta.

## Aturan tampilan (UI)

- **Jangan pernah memakai kontrol bawaan browser** untuk dropdown/filter pilihan, tanggal, waktu, dan sejenisnya. Tampilannya harus seragam dengan komponen yang sudah ada:
  - Dropdown: `<select class="input">` biasa (otomatis diganti tampilannya oleh `SelectEnhance`, termasuk yang dibuat belakangan lewat JS). Format opsi "Nama — Rp20.000" menampilkan harga di kanan.
  - Tanggal: `DateField` (`src/components/DateField.astro`), bukan `<input type="date">` telanjang.
  - Konfirmasi hapus/status: `DeleteButton` / `StatusConfirm` (dialog sendiri), bukan `confirm()`, `alert()`, atau `prompt()`.
  - Lembar isian: `Sheet`.
- Untuk kontrol baru yang belum ada komponennya (mis. waktu, bulan, `datalist`, `type="color"`, `type="file"`, `type="range"`), buat komponen kustom dengan gaya yang sama lebih dulu; jangan jatuh ke tampilan bawaan browser.
- Elemen asli boleh tetap ada tersembunyi di balik komponen kustom untuk pengiriman form dan validasi, selama yang terlihat dan dipakai pengguna adalah komponen kustom.

## QRIS

- `public/qris.jpg` dan `QRIS_STATIC` di `src/lib/qris.ts` harus berisi QR yang sama. Kalau gambar QRIS diganti, baca isi QR-nya lalu perbarui `QRIS_STATIC`; QR bernominal di layar sukses pesanan dibuat dari konstanta itu.

## Sinkronisasi CLAUDE.md dan GEMINI.md

- `CLAUDE.md` dan `GEMINI.md` harus selalu berisi konten yang persis sama. Setiap kali ada perubahan di salah satu file tersebut, file lainnya wajib ikut diubah secara identik dalam commit yang sama.
