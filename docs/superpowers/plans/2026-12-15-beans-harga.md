# Beans dengan harga berbeda: rencana implementasi

> Dieksekusi langsung di sesi ini (Native), sama seperti fitur Batal. Satu review seluruh branch di akhir.

**Goal:** daftar beans terpusat dengan tambahan harga dan status habis, dipakai di halaman pesan, dashboard, dan kartu pesanan.

**Architecture:** beans disimpan di tabel sendiri lalu ditempelkan ke `options` menu saat dibaca, sebagai grup `Beans` terakhir yang membawa `extra` (tambahan harga per pilihan) dan `soldOut`. Validasi yang sudah ada (`g.choices.includes`) tetap bekerja. Tambahan harga dilebur ke `item_price` dan dicatat di `option_extra`, jadi Rekap dan total tidak perlu diubah.

**Tech stack:** Astro 7 SSR, Cloudflare D1 lewat Drizzle, Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-12-15-beans-harga-design.md`

## Global constraints

- Migrasi hanya menambah tabel dan kolom, ditambah pemindahan grup Beans terakhir dari teks varian.
- Data tanpa beans bertambahan harga harus menghasilkan angka yang identik di semua halaman.
- Tidak memakai kontrol bawaan browser (aturan UI di `CLAUDE.md`): chip, `select.input`, `Sheet`, `DeleteButton`.
- Tidak ada em dash di teks yang terlihat, kecuali pemisah harga `SelectEnhance` ("Nama — Rp") yang memang formatnya.

## Review focus

1. Pesanan lama (beans tanpa tambahan) diedit tanpa mengganti varian: harga tidak berubah.
2. Edit yang mengganti beans dari standar ke premium dan sebaliknya: harga naik lalu kembali persis.
3. Pesanan publik dengan beans habis atau beans yang tidak tersambung ke menu: ditolak dengan pesan yang jelas.
4. Menu yang semua beansnya habis: tidak bisa dipesan di halaman publik, item di keranjang ditandai.
5. Grup Beans yang tidak di urutan terakhir tidak dipindah oleh migrasi, dan tidak rusak.

## Task 1: baseline

- Ambil snapshot teks 8 halaman dengan kode `dev` (`snap.sh .../snap/beans-baseline`).

## Task 2: data dan query

**Files:** `migrations/0013_beans.sql`, `src/db/schema.ts`, `src/db/queries.ts`, `src/lib/menuOptions.ts`

- Migrasi: tabel `beans`, `menu_beans`, kolom `sales.option_extra integer NOT NULL DEFAULT 0`, pemindahan grup Beans terakhir.
- `MenuOptionGroup` mendapat `extra?: Record<string, number>` dan `soldOut?: string[]`.
- `getActiveMenu(db, audience: "public" | "staff")` dan `withBeans(db, items, audience)`.
- `optionExtra(options, chosen): number` dan `badOption(item, chosen, keep?)` di `src/lib/menuOptions.ts`.
- Verifikasi: snapshot setelah migrasi identik dengan baseline.

## Task 3: harga di jalur simpan

**Files:** `src/lib/orders.ts`, `src/lib/sales.ts`, `src/pages/dashboard/pesanan.astro`

- Pesan publik dan tambah penjualan: `itemPrice = price + extra`, `optionExtra = extra`.
- Edit penjualan dan edit pesanan: hitung ulang hanya bila varian atau menu berubah.
- Pesan publik menolak beans habis dengan nama beansnya.
- Verifikasi lewat curl: harga tersimpan, edit naik lalu turun kembali, beans habis ditolak.

## Task 4: tampilan

**Files:** `src/pages/dashboard/menu.astro`, `src/pages/index.astro`, `src/components/penjualan/SaleSheet.astro`, `src/components/penjualan/PenjualanBody.astro`, `src/pages/dashboard/index.astro`, `src/pages/dashboard/pesanan.astro`, `src/components/pesanan/PesananBody.astro`

- Bagian Beans, chip beans di form menu, penolakan grup Beans di teks.
- Halaman pesan: chip harga, bawaan standar, menu habis, tanda di keranjang, tombol kirim ditahan.
- Form dashboard: label harga, total, opsi "(lama)".
- Kartu Pesanan: varian berwarna teks biasa.
- Verifikasi di 375px dan desktop.

## Task 5: regresi dan dev

- Snapshot akhir dengan data tanpa beans premium identik dengan baseline (kecuali bagian yang memang baru).
- `npm run check`, `npm run build`, `/code-review`, gerbang antislop.
- Merge `--no-ff` ke `dev`, pantau CI.
