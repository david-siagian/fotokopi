# CLAUDE.md

## Aturan alur kerja Git

- Setiap permintaan fitur baru atau bug fix dikerjakan di branch kerja tersendiri (bukan langsung di `dev` atau `main`).
- Setelah pekerjaan selesai (kode sudah di-commit dan build/cek berhasil), **langsung merge branch kerja tersebut ke `dev`** lalu push `dev` ke `origin`, tanpa perlu meminta konfirmasi lagi.
- Gunakan merge biasa (`git merge --no-ff <branch>`), jangan force-push ke `dev`.
- Jika terjadi konflik saat merge, hentikan dan tanyakan ke user sebelum menyelesaikannya.
- Jangan membuat pull request kecuali diminta secara eksplisit.
