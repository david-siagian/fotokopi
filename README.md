# Fotokopi: Pemesanan dan Dashboard Penjualan Kopi

Aplikasi untuk kedai kopi Fotokopi: pembeli memesan lewat halaman publik, admin mengelola pesanan, penjualan, modal, menu, resep, dan melihat rekap laba bersih.
Dibangun dengan **Astro 7 (SSR) + TypeScript**, berjalan di **Cloudflare Workers** dengan database **Cloudflare D1** (via Drizzle ORM) dan styling **Tailwind CSS v4**.

## Fitur

### Halaman publik (tanpa login)

| Halaman | Isi |
|---|---|
| `/` | Pemesanan kopi oleh pembeli: tab **Hari ini** / **Besok**, pilih menu, varian (mis. Hot/Iced, beans), add on, jumlah, dan catatan. Menu dan beans yang habis ditandai. Harga awal dan tambahan harga beans tampil otomatis. Pemesanan mengikuti jam buka-tutup, batas jam pesan, dan limit cup per hari dari Pengaturan. Setelah pesanan berhasil, layar sukses menampilkan **QRIS bernominal** sesuai total pesanan dan tombol **notifikasi saat pesanan siap** (Web Push; di iPhone harus dipasang ke Layar Utama). Tombol Admin di header menuju login. |
| `/login`, `/daftar` | Masuk admin. `/daftar` hanya aktif selama belum ada akun. |

### Dashboard admin (wajib login)

| Halaman | Isi |
|---|---|
| `/dashboard/pesanan` | Pesanan per hari (◀ ▶ atau date picker) dengan lencana jumlah pesanan belum selesai di navigasi. Tandai **lunas** dan **siap**, bayar semua, ubah, batalkan/pulihkan, atau hapus pesanan. Ada ringkasan **persiapan**: total item per menu dan takaran bahan, dengan daftar centang (checklist) yang menandai item siap. Bisa mencatat pesanan langsung dari admin. |
| `/dashboard` | Penjualan harian (default hari ini, WIB; pre-order boleh sampai besok): nama, item + varian, harga, add on, keterangan, total. Tambah, ubah, dan batalkan penjualan. Tabel distribusi item terjual. Pesanan yang dibatalkan tidak dihitung di mana pun. |
| `/dashboard/modal` | Pengeluaran modal (bahan / alat / operasional), filter kategori dan bulan, subtotal per kategori. |
| `/dashboard/rekap` | Rekap semua hari (1 tanggal per baris): transaksi, cup, penjualan, modal per tanggal, selisih harian, laba kumulatif. **Laba bersih = total penjualan − total modal.** |
| `/dashboard/menu` | Kelola menu (nama, deskripsi, harga, varian, status aktif, urutan), **daftar beans** (tambahan harga per beans dan status habis), dan **add on**. Add on dan beans dipasangkan per menu. |
| `/dashboard/resep` | Resep tiap menu: bahan, takaran, dan satuan (gram, ml, shot, dst.), catatan resep, serta resep **trial** untuk uji coba. Takaran dikali jumlah porsi di ringkasan persiapan pesanan. |
| `/dashboard/pengaturan` | **Jam pemesanan** (jam buka dan tutup, batas pesan besok, batas pesan hari ini; masing-masing bisa dimatikan) dan **limit pemesanan** (maksimal cup per hari atau tanpa batas). |

Catatan desain:
- **Mobile first.** Navigasi tab di bawah layar (HP) dan di header (layar lebar); menu tambahan (Daftar Menu, Resep, Pengaturan) ada di "Lainnya". Daftar tampil sebagai kartu di HP dan tabel di layar lebar. Form muncul sebagai lembar dari bawah. Input 16px (anti auto-zoom iOS) dan target ketuk minimal 44px.
- **Tanpa kontrol bawaan browser** untuk pilihan, tanggal, dan waktu: dipakai komponen kustom (`SelectEnhance`, `DateField`, `TimeField`, `RupiahInput`, `Sheet`, `DeleteButton`, `StatusConfirm`, `CancelButton`).
- Satu baris penjualan = satu item (beli 2 menu berbeda dicatat 2 baris; menu yang sama memakai kolom jumlah). Pesanan dikelompokkan per pembeli per hari.
- Nama dan harga item, add on, dan tambahan harga varian **disalin saat transaksi**, jadi perubahan harga tidak mengubah data lama.
- Pesanan dari halaman publik ditandai `sales.source = 'order'`; yang dicatat admin `'dashboard'`.
- Semua halaman `/dashboard/*` wajib login (username + password PBKDF2, sesi di D1, cookie httpOnly), dan tidak disimpan di cache browser.
- QRIS: `public/qris.jpg` dan `QRIS_STATIC` di `src/lib/qris.ts` harus berisi QR yang sama; QR bernominal dibuat dari konstanta itu.

## Menjalankan secara lokal

```bash
npm install
npm run db:migrate:local          # buat tabel + menu awal di D1 lokal
npm run dev                       # http://localhost:4321 → buka /daftar untuk membuat admin pertama
```

## Environment dan database

| Branch | Alamat | Database D1 |
|---|---|---|
| `main` (produksi) | `fotokopi.party` | `fotokopi-db` |
| branch kerja, mis. `feature/menu-baru` | `<nama-branch>.fotokopi.party` | `fotokopi-preview-db` (dipakai bersama semua preview) |
| staging (manual) | `kedai-staging.fotokopi.workers.dev` | `fotokopi-staging-db` (salinan data produksi, dibuat ulang tiap run) |

Konfigurasinya di `wrangler.jsonc`: bagian utama = produksi, blok `previews` dan `env.preview` = database preview, `env.staging` = staging.

### CI/CD (GitHub Actions)

Setiap push ke branch mana pun, `.github/workflows/build.yml` menjalankan type check lebih dulu.
Untuk branch selain `main` migrasi database preview jalan sebelum build dan deploy;
untuk `main` backup dan migrasi produksi jalan setelah build, sebelum deploy. Migrasi yang gagal menghentikan deploy.

| Branch | Migrasi | Deploy |
|---|---|---|
| `main` | `fotokopi-db` (dengan backup otomatis sebelum migrasi) | `wrangler deploy` → `fotokopi.party` |
| branch selain `main` | `fotokopi-preview-db` (diserialkan lintas branch lewat grup `preview-db`, dengan backup sebelum migrasi) | `wrangler preview` → `<nama-branch>.fotokopi.party` |

Nama branch diubah jadi huruf kecil dengan minus (`Fitur/Baru_Menu` → `fitur-baru-menu`) dan dipotong 50 karakter.
`wrangler preview` masih open beta. Workflow lain:

- **Cleanup Preview** (`cleanup-preview.yml`): menghapus preview saat branch dihapus, atau manual lewat Actions.
- **Prune Merged Branches** (`prune-merged-branches.yml`): tiap hari menghapus branch kerja yang sudah dimerge ke `main`, tanpa commit tertinggal, dan tidak aktif 7 hari (manual: simulasi dulu).
- **Staging** (`staging.yml`, manual dari branch kerja): membuat ulang `fotokopi-staging-db` dari salinan produksi, menjalankan migrasi yang belum ada di produksi, lalu deploy ke `kedai-staging.fotokopi.workers.dev`. Dipakai untuk menguji migrasi pada data asli sebelum merge ke `main`.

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

### Alur kerja Git

Detail lengkap ada di `CLAUDE.md`. Ringkasnya:

1. Buat branch kerja dari `origin/main` dengan awalan `feature/`, `fix/`, `chore/`, `docs/`, atau `refactor/`. Jangan bekerja langsung di `main`.
2. Push: CI menjalankan type check, migrasi database preview, lalu deploy ke `<nama-branch>.fotokopi.party`.
3. Setelah disetujui, merge ke `main` (`git merge --no-ff`); push ke `main` men-deploy produksi (`fotokopi.party`).
4. Nomor migrasi di `migrations/` harus berurutan dan unik (cek `origin/main` dan branch aktif lain sebelum membuat).

### Deploy manual (darurat)

```bash
npm run preview:deploy   # preview dari branch git saat ini
npm run deploy           # produksi (fotokopi-db)
```

## Struktur

```
src/
  db/schema.ts        skema tabel (Drizzle): users, sessions, menu_items, addons, beans,
                      menu_addons, menu_beans, recipe_items, trial_recipes, trial_items,
                      sales, sale_addons, capital_expenses, settings,
                      push_subscriptions, order_push_subscriptions
  db/queries.ts       query penjualan, pesanan, distribusi, modal, rekap, pengaturan
  db/client.ts        koneksi D1
  lib/                auth (PBKDF2, sesi), orders (pesanan publik), sales, orderHours (jam buka-tutup),
                      menuOptions (varian + beans), prepareOrders (ringkasan persiapan),
                      qris (QRIS bernominal), format (Rupiah, tanggal WIB), flash, expense
  components/         Sheet, DateField, TimeField, RupiahInput, SelectEnhance, DeleteButton,
                      StatusConfirm, CancelButton, StatCard, dan komponen per halaman
  middleware.ts       proteksi /dashboard
  pages/              index (pesan), login, daftar, dashboard/{pesanan,index,modal,rekap,menu,resep,pengaturan}
migrations/           SQL migrasi D1 (0000–0024)
scripts/              create-user.mjs, table-order.mjs (urutan impor tabel untuk staging)
tests/                prepareOrders.test.mjs
docs/superpowers/     spesifikasi dan rencana fitur
public/               logo, ikon, foto menu, qris.jpg, suara notifikasi
```

Ubah skema: edit `src/db/schema.ts` → `npm run db:generate` → `npm run db:migrate:local`.
Tes: `node --test tests/prepareOrders.test.mjs`.
