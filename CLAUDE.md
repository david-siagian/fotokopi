# CLAUDE.md

## Aturan alur kerja Git

- Setiap permintaan fitur baru atau bug fix dikerjakan di branch kerja tersendiri (bukan langsung di `dev` atau `main`).
- Setelah pengerjaan selesai (kode sudah di-commit, build/cek berhasil, dan branch sudah di-push), berikan URL preview branch tersebut dengan format:

  `https://<nama-branch>-kedai.fotokopi.workers.dev`

  `<nama-branch>` mengikuti aturan alias di `.github/workflows/build.yml`: huruf kecil, karakter selain huruf/angka diganti `-`, tanpa `-` di awal/akhir, maksimal 50 karakter.
- Setiap akhir pengerjaan selalu tanyakan: **"Apakah sudah sesuai dan bisa dimerge ke dev?"**
- **Jangan merge ke `dev` sebelum user menyetujui.** Setelah disetujui, merge branch kerja ke `dev` (`git merge --no-ff <branch>`) lalu push `dev` ke `origin`.
- Jangan force-push ke `dev`.
- Jika terjadi konflik saat merge, hentikan dan tanyakan ke user sebelum menyelesaikannya.
- Jangan membuat pull request kecuali diminta secara eksplisit.
