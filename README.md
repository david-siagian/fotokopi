# Fotokopi: Dashboard Penjualan Kopi

Dashboard untuk mencatat penjualan kopi harian, modal, dan rekap laba bersih.
Dibangun dengan **Astro 7 (SSR) + TypeScript**, berjalan di **Cloudflare Workers** dengan database **Cloudflare D1** (via Drizzle ORM) dan styling **Tailwind CSS v4**.

## Fitur

| Halaman | Isi |
|---|---|
| `/dashboard` | Daftar pembeli per hari (default hari ini, WIB): nama, item + varian, harga item, add on, keterangan, tanggal beli, total. Pilih tanggal lewat date picker atau tombol ◀ ▶. Form tambah penjualan (harga otomatis mengikuti item). Tabel distribusi item terjual. |
| `/dashboard/modal` | Pengeluaran modal (bahan / alat / operasional), filter kategori dan bulan, subtotal per kategori. |
| `/dashboard/rekap` | Rekap semua hari (1 tanggal per baris): transaksi, cup, penjualan, modal per tanggal, selisih harian, laba kumulatif. **Laba bersih = total penjualan − total modal.** |
| `/dashboard/menu` | Ubah nama, harga, varian (Hot/Iced, Beans), dan status aktif menu serta add on. |

Catatan desain:
- **Mobile first.** Navigasi tab di bawah layar (HP) dan di header (layar lebar). Daftar pembeli, modal, distribusi, dan rekap tampil sebagai kartu di HP dan sebagai tabel di layar lebar. Form tambah data muncul sebagai lembar dari bawah lewat tombol `+`. Input 16px (anti auto-zoom iOS) dan target ketuk minimal 44px.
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

### CI/CD (GitHub Actions)

Setiap push ke branch mana pun, `.github/workflows/build.yml` menjalankan, berurutan dalam satu job:
type check → build → migrasi database → deploy. Migrasi yang gagal menghentikan deploy.

| Branch | Migrasi | Deploy |
|---|---|---|
| `main` | `fotokopi-db` | `wrangler deploy` → `kedai.fotokopi.workers.dev` |
| `dev` | `fotokopi-preview-db` | `wrangler preview` → `dev-kedai.fotokopi.workers.dev` |
| lainnya | tidak ada (database preview dipakai bersama; gabungkan ke `dev` agar skema ikut berubah) | `wrangler preview` → `<nama-branch>-kedai.fotokopi.workers.dev` |

Nama branch diubah jadi huruf kecil dengan minus (`Fitur/Baru_Menu` → `fitur-baru-menu`) dan dipotong 50 karakter.
`wrangler preview` masih open beta. Preview yang tidak dipakai lagi bisa dihapus dengan `npx wrangler preview delete --name <nama-branch>`.

**Matikan Cloudflare Workers Builds** (*Workers & Pages → kedai → Settings → Builds → Disconnect*) agar tidak ada dua sistem yang men-deploy bersamaan.

Secret di GitHub (*Settings → Secrets and variables → Actions*). Kalau belum diisi, workflow hanya build:

| Secret | Isi |
|---|---|
| `CLOUDFLARE_API_TOKEN` | API token Cloudflare dengan izin *Workers Scripts: Edit* dan *D1: Edit* |
| `CLOUDFLARE_ACCOUNT_ID` | Account ID Cloudflare (dashboard → Workers & Pages) |

Migrasi manual (jika perlu): `npm run db:migrate:preview` atau `npm run db:migrate:remote`.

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
- Cadangan lewat terminal: `npm run user:create -- <username> [--preview|--remote]`.

### Deploy manual (darurat)

```bash
npm run preview:deploy   # preview dari branch git saat ini
npm run deploy           # produksi (fotokopi-db)
```

## Struktur

### Struktur organisasi

Tim kami adalah tim yang tumbuh seperti sebuah keluarga: saling menjaga, saling mendukung, dan selalu kompak di setiap langkah. Kami bekerja dengan hati yang hangat namun tetap profesional, karena kebersamaan membuat kami kuat dan tanggung jawab membuat kami dipercaya.

| Jabatan | Nama |
| --- | --- |
| CEO | Reyzaldi |
| Secretary | Anggoro |
| Head Barista | Reyzaldi |
| Head of Sales | Reyzaldi |
| Head of Operation | Reyzaldi |
| Head of R&D | Reyzaldi |
| Head of Commissioner | Stevanus |
| Anak Magang | Nopal, Viko, Riandika, David, Rafi |

### Struktur kode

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
