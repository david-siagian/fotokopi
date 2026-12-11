# Fotokopi: Dashboard Penjualan Kopi

Dashboard untuk mencatat penjualan kopi harian, modal, dan rekap laba bersih.
Dibangun dengan **Astro 7 (SSR) + TypeScript**, berjalan di **Cloudflare Workers** dengan database **Cloudflare D1** (via Drizzle ORM) dan styling **Tailwind CSS v4**.

## Fitur

| Halaman | Isi |
|---|---|
| `/dashboard` | Daftar pembeli per hari (default hari ini, WIB): nama, item + varian, harga item, add on, keterangan, tanggal beli, total. Pilih tanggal lewat date picker atau tombol ◀ ▶. Form tambah penjualan (harga otomatis mengikuti item). Tabel distribusi item terjual. |
| `/dashboard/modal` | Pengeluaran modal (bahan / alat / operasional), filter kategori dan bulan, subtotal per kategori. |
| `/dashboard/rekap` | Rekap semua hari (1 tanggal per baris): transaksi, cup, penjualan, modal per tanggal, selisih harian, laba kumulatif. **Laba bersih = total penjualan − total modal.** |
| `/dashboard/pengguna` | Kelola akun admin: tambah, ganti password, hapus. |
| `/dashboard/menu` | Ubah nama, harga, varian (Hot/Iced, Beans), dan status aktif menu serta add on. |

Catatan desain:
- Satu baris penjualan = satu item (beli 2 menu berbeda dicatat 2 baris; menu yang sama bisa memakai kolom jumlah).
- Nama dan harga item/add on **disalin saat transaksi**, jadi perubahan harga tidak mengubah data lama.
- Semua halaman `/dashboard/*` wajib login (username + password, sesi di D1, cookie httpOnly).
  Halaman publik (mis. pemesanan kopi oleh pembeli anonim) nanti cukup dibuat di luar `/dashboard`. Kolom `sales.source` sudah disiapkan untuk menandai pesanan dari sana.

## Menjalankan secara lokal

```bash
npm install
npm run db:migrate:local          # buat tabel + menu awal di D1 lokal
npm run dev                       # http://localhost:4321 → buka /daftar untuk membuat admin pertama
```

## Environment dan database

| Branch | Alamat | Database D1 |
|---|---|---|
| `main` (produksi) | `kedai.fotokopi.workers.dev` | `fotokopi-db` |
| branch lain, mis. `dev` | `<nama-branch>-kedai.fotokopi.workers.dev` | `fotokopi-preview-db` (dipakai bersama semua preview) |

Penamaan alamat per branch diatur Cloudflare.
Konfigurasinya di `wrangler.jsonc`: bagian utama = produksi, blok `previews` = database preview.

### Deploy (Cloudflare Workers Builds)

Deploy dikerjakan Cloudflare, bukan GitHub Actions. Di dashboard: *Workers & Pages → kedai → Settings → Builds*, hubungkan repo ini lalu isi:

| Pengaturan | Isi |
|---|---|
| Build command | `npm run build:ci` |
| Deploy command (branch produksi `main`) | `npx wrangler deploy` |
| Non-production branch deploy command | `npx wrangler versions upload` (biarkan default) |

> **Jangan** mengisi perintah branch non-produksi dengan `wrangler deploy`. Perintah itu akan menimpa deployment produksi dengan kode branch tersebut. `versions upload` hanya membuat versi preview dengan alamat `<nama-branch>-kedai…`.

Build command wajib `npm run build:ci` (atau minimal `npm run build`): tanpa build itu `wrangler deploy` gagal dengan "Missing entry-point to Worker script", karena file worker dibuat oleh build Astro.

GitHub Actions (`.github/workflows/build.yml`) hanya menjalankan type check dan build di setiap push sebagai pemeriksaan. Tidak ada secret Cloudflare yang dibutuhkan di GitHub.

**Migrasi database otomatis.** `npm run build:ci` (`scripts/ci-build.mjs`) membangun aplikasi lalu menerapkan migrasi D1 sesuai branch:

| Branch | Migrasi |
|---|---|
| `main` | `fotokopi-db` (produksi) |
| `dev` | `fotokopi-preview-db` |
| lainnya | tidak ada (database preview dipakai bersama; gabungkan ke `dev` agar skema ikut berubah) |

Migrasi berjalan **sebelum** deploy. Kalau migrasi gagal, build ikut gagal dan kode baru tidak ter-deploy. Tulis migrasi yang kompatibel dengan kode lama (tambah kolom/tabel, jangan langsung menghapus atau mengganti nama) supaya tidak ada jeda error.

Syaratnya, token build Workers Builds harus punya izin **D1: Edit**. Kalau build gagal dengan error otorisasi D1, beri izin itu pada token build (*Settings → Builds → API token*). Sementara itu, set variable `SKIP_MIGRATIONS=1` di *Settings → Variables and secrets* pada bagian Build, dan jalankan migrasi manual:

```bash
npm run db:migrate:preview   # fotokopi-preview-db
npm run db:migrate:remote    # fotokopi-db (produksi)
```

### Setup sekali di Cloudflare

```bash
npx wrangler login

# Preview
npx wrangler d1 create fotokopi-preview-db    # salin database_id ke env.preview di wrangler.jsonc
npm run db:migrate:preview

# Produksi
npx wrangler d1 create fotokopi-db            # salin database_id ke wrangler.jsonc (bagian atas)
npm run db:migrate:remote
```

### Akun admin

- Buka `/daftar` di aplikasi untuk membuat **admin pertama**. Halaman ini hanya aktif selama belum ada akun, jadi **buat segera setelah deploy** sebelum orang lain menemukannya.
- Setelah itu, tambah akun, ganti password, atau hapus akun dari menu **Pengguna** (`/dashboard/pengguna`).
- Cadangan lewat terminal: `npm run user:create -- <username> [--preview|--remote]`.

### Deploy manual (darurat)

```bash
npm run deploy           # produksi (fotokopi-db)
```

## Struktur

```
src/
  db/schema.ts        skema tabel (Drizzle)
  db/queries.ts       query penjualan, distribusi, modal, rekap
  db/client.ts        koneksi D1
  lib/auth.ts         hash password (PBKDF2) dan sesi
  lib/format.ts       format Rupiah dan tanggal WIB
  middleware.ts       proteksi /dashboard
  pages/              login, dashboard (penjualan), modal, rekap, menu
migrations/           SQL migrasi D1 (0001 berisi menu dari poster)
scripts/create-user.mjs
```

Ubah skema: edit `src/db/schema.ts` → `npm run db:generate` → `npm run db:migrate:local`.
