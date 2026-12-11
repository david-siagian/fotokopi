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

Nama branch diubah jadi huruf kecil dengan minus: `Fitur/Baru_Menu` → `fitur-baru-menu-kedai.fotokopi.workers.dev` (dipotong 50 karakter).
Konfigurasinya di `wrangler.jsonc`: bagian utama = produksi, blok `previews` = database preview.

### CI/CD (GitHub Actions)

Setiap push ke branch mana pun, `.github/workflows/build.yml` menjalankan type check dan build, lalu:

- **`main`**: migrasi `fotokopi-db` → `wrangler deploy` ke alamat utama.
- **`dev`**: migrasi `fotokopi-preview-db` → `wrangler preview` (alamat `dev-kedai…`).
- **branch lain**: `wrangler preview` saja, **tanpa migrasi**, karena database preview dipakai bersama.

`wrangler preview` masih berstatus open beta. Deploy hanya jalan kalau secret berikut sudah diisi di GitHub (Settings → Secrets and variables → Actions). Kalau belum, workflow hanya build.

| Secret | Isi |
|---|---|
| `CLOUDFLARE_API_TOKEN` | API token Cloudflare dengan izin *Workers Scripts: Edit* dan *D1: Edit* |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID Cloudflare (dashboard → Workers & Pages) |

Hasil build juga tersimpan sebagai artifact selama 7 hari. Preview branch yang sudah tidak dipakai bisa dihapus dengan `npx wrangler preview delete --name <nama-branch>`.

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
npm run preview:deploy   # preview dari branch git saat ini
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
