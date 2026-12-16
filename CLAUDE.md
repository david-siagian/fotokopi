# CLAUDE.md

## Identitas commit

- Commit harus atas nama orang yang sedang bekerja, bukan `Claude`. Sebelum commit, cek `gh api user --jq '"\(.id) \(.login) \(.name)"'`, lalu set di repo:
  - `git config user.name "<nama>"`
  - `git config user.email "<id>+<login>@users.noreply.github.com"`
- Jika `git config user.email` masih `noreply@anthropic.com`, atur dulu sebelum commit. Jika login GitHub tidak dikenali, tanyakan ke user.
- Jangan menulis ulang history commit lama hanya untuk mengganti author.
- Jangan menambahkan baris `Claude-Session: ...` (URL sesi) di pesan commit maupun deskripsi PR. Baris `Co-Authored-By` boleh tetap ada.

## Aturan alur kerja Git

- Setiap orang punya branch pribadi: `dev_<user>`. Tentukan pemiliknya dari login GitHub sesi yang berjalan (`gh api user --jq .login`), bukan dari email akun Claude:

  | Login GitHub | Branch pribadi |
  |---|---|
  | `david-siagian` | `dev_david` |
  | `vikoabastian` | `dev_viko` |

  Jika login tidak ada di tabel, hentikan dan tanyakan ke user.
- Setiap permintaan fitur baru atau bug fix dikerjakan di branch kerja tersendiri bernama `feature/<nama>` atau `fix/<nama>` (tanpa awalan nama orang). Jangan bekerja langsung di `dev_<user>`, `dev`, atau `main`.
- Branch kerja baru selalu ditarik dari `origin/main` (setelah `git fetch origin main`), bukan dari `dev_<user>` atau `dev`, supaya hanya berisi perubahan fitur/fix itu sendiri.
- Setelah pengerjaan selesai (kode sudah di-commit, build/cek berhasil, dan branch sudah di-push), berikan URL preview branch tersebut dengan format:

  `https://<nama-branch>.fotokopi.party`

  `<nama-branch>` mengikuti aturan alias di `.github/workflows/build.yml`: huruf kecil, karakter selain huruf/angka diganti `-`, tanpa `-` di awal/akhir, maksimal 50 karakter.
- Setiap akhir pengerjaan selalu tanyakan: **"Apakah sudah sesuai dan bisa dimerge ke dev_<user>?"** (isi `<user>` sesuai pemilik sesi).
- **Jangan merge sebelum user menyetujui.** Setelah disetujui, merge branch kerja ke `dev_<user>` milik user itu (`git merge --no-ff <branch>`) lalu push `dev_<user>` ke `origin`.
- Merge ke `main` hanya jika user menginstruksikannya secara eksplisit (bukan otomatis setelah merge ke `dev_<user>`). Branch `dev` tidak lagi dipakai dalam alur ini.
- Jangan force-push ke `dev_<user>`, `dev`, atau `main`.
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
