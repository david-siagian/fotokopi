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

| Environment | Branch | Database D1 | Worker |
|---|---|---|---|
| Produksi | `main` | `fotokopi-db` | `fotokopi-dashboard` |
| Preview | `dev` | `fotokopi-preview-db` | `fotokopi-dashboard-preview` |

Keduanya didefinisikan di `wrangler.jsonc` (preview = `env.preview`).

### CI/CD preview (GitHub Actions)

Setiap push ke `dev`, `.github/workflows/build.yml` otomatis:

1. `npm ci`, `npm run check` (type check), `npm run build` dengan `CLOUDFLARE_ENV=preview`
2. Migrasi D1 `fotokopi-preview-db` (`npm run db:migrate:preview`)
3. `wrangler deploy` ke worker `fotokopi-dashboard-preview`

Langkah 2 dan 3 hanya jalan kalau secret berikut sudah diisi di GitHub (Settings → Secrets and variables → Actions). Kalau belum, workflow hanya build.

| Secret | Isi |
|---|---|
| `CLOUDFLARE_API_TOKEN` | API token Cloudflare dengan izin *Workers Scripts: Edit* dan *D1: Edit* (template "Edit Cloudflare Workers" + izin D1). KV dan Images tidak dipakai |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID Cloudflare (dashboard → Workers & Pages) |

Hasil build juga tersimpan sebagai artifact selama 7 hari. Workflow bisa dijalankan manual dari tab Actions.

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

### Deploy manual

```bash
npm run deploy:preview   # fotokopi-preview-db
npm run deploy           # fotokopi-db (produksi)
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
