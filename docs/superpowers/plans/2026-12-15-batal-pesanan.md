# Batal Pesanan Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pesanan bisa dibatalkan, dipulihkan, dan dihapus permanen dari filter Batal, tanpa mengubah angka apa pun untuk data yang tidak dibatalkan.

**Architecture:** Kolom `sales.cancelled_at` yang nullable. Pesanan batal disaring di `src/db/queries.ts`, jadi halaman-halaman otomatis memakai data aktif saja. UI memakai `StatusConfirm` (dengan nada baru `cancel`) dan `DeleteButton` yang sudah ada.

**Tech Stack:** Astro 7 SSR, Cloudflare D1 + Drizzle, Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-12-15-batal-pesanan-design.md`

## Global Constraints

- Migrasi hanya menambah kolom: `ALTER TABLE sales ADD cancelled_at integer;`. Tidak ada UPDATE atau DELETE data.
- Untuk data tanpa pesanan batal, angka di setiap halaman identik dengan baseline.
- Kontrol kustom: konfirmasi lewat `StatusConfirm`/`DeleteButton`, tanpa `confirm()`.
- Teks persis: judul "Batalkan pesanan?", tombol "Ya, batalkan", tombol tolak "Tidak", filter "Batal", "Pulihkan pesanan?", "Ya, pulihkan".
- Tidak ada test runner. Regresi diuji dengan snapshot teks halaman sebelum dan sesudah, ditambah `npm run check` dan `npm run build`.

## Review Focus

1. Pembeli yang sama membatalkan lalu memesan lagi di tanggal yang sama: pesanan batal tidak boleh tergabung dengan pesanan aktif.
2. `delete_order` dikirim untuk pesanan yang belum dibatalkan (misalnya form lama di tab yang masih terbuka): server tidak boleh menghapusnya.
3. Add-on milik pesanan batal tidak boleh ikut terhitung di Rekap atau distribusi add-on.
4. Kuota cup terbuka lagi setelah pesanan dibatalkan, dan terpakai lagi setelah dipulihkan.
5. Halaman Penjualan setelah baris dibatalkan: total dan distribusi berkurang, tidak ada error.

---

### Task 1: Baseline snapshot

**Files:** script sementara di scratchpad (tidak di-commit).

- [ ] Tambahkan data contoh di D1 lokal: dua pesanan berisi add-on, sebagian lunas atau siap, untuk hari ini dan besok.
- [ ] `snap.sh <out-dir>`: login dengan curl, lalu simpan teks terlihat (tag HTML dibuang, spasi dirapatkan) dari `/`, `/?hari=ini`, `/dashboard?date=<hari ini>`, `/dashboard/pesanan`, `/dashboard/pesanan?date=<besok>`, `/dashboard/rekap`, dan `/dashboard/pengaturan`.
- [ ] Jalankan di `dev` sebelum perubahan, ke `baseline/`.

### Task 2: Migrasi dan query

**Files:** Create `migrations/0012_sales_cancelled.sql`; Modify `src/db/schema.ts`, `src/db/queries.ts`.

**Interfaces (Produces):**
- `sales.cancelledAt: Date | null` (kolom `cancelled_at`, mode timestamp).
- `getSalesByDate(db, date)` hanya mengembalikan baris aktif.
- `getCancelledByDate(db, date): Promise<SaleRow[]>`, dengan bentuk baris sama.
- `countCups`, `pendingOrdersQuery`, dan `getRecap` mengecualikan baris batal.

- [ ] Tulis migrasi dan kolom schema. `getSalesByDate` dan `getCancelledByDate` memakai satu helper internal dengan syarat `isNull`/`isNotNull(sales.cancelledAt)`, dan query add-on memakai syarat yang sama.
- [ ] `npm run db:migrate:local`, lalu `snap.sh after-t2/` → `diff -r baseline after-t2` kosong.
- [ ] Commit `Tambah kolom cancelled_at; saring pesanan batal di query`.

### Task 3: Aksi server

**Files:** Modify `src/pages/dashboard/pesanan.astro`, `src/lib/sales.ts`, `src/pages/dashboard/index.astro`.

**Interfaces (Produces):** intent `cancel_order` dan `restore_order` (`ids`); `delete_order` hanya menghapus baris dengan `cancelled_at IS NOT NULL`; intent `cancel_sale` (`id`) di halaman Penjualan menggantikan `delete_sale`.

- [ ] `cancel_order` → `cancelledAt = now`, flash "Pesanan {nama} dibatalkan.". `restore_order` → `cancelledAt = null`, flash "Pesanan {nama} dipulihkan." (nama diambil dari baris).
- [ ] `delete_order` diberi syarat `isNotNull(sales.cancelledAt)`. `deleteSale` diganti `cancelSale`, yang mengisi `cancelledAt`.
- [ ] Verifikasi dengan curl: `delete_order` untuk id aktif → baris tetap ada (Review Focus 2).
- [ ] Commit `Aksi batal, pulihkan, dan hapus permanen khusus pesanan batal`.

### Task 4: Tampilan

**Files:** Modify `src/components/StatusConfirm.astro`, `src/lib/pesananFilters.ts`, `src/components/pesanan/PesananBody.astro`, `src/components/penjualan/PenjualanBody.astro`.

- [ ] `StatusConfirm`: nada `cancel` (ikon ⊘, tombol ok merah) dan atribut opsional `data-status-no` untuk teks tombol tolak (bawaan "Batal").
- [ ] `FILTERS` ditambah `{ value: "batal", label: "Batal" }`. Di `PesananBody`, filter `batal` merender `groupOrders(cancelledRows)` sebagai kartu batal: menu, total, "Dibatalkan {jam}", tombol Pulihkan (`restore_order`, nada `undo`), dan `DeleteButton` `delete_order`. Filter lain tetap memakai baris aktif seperti sebelumnya.
- [ ] Tombol hapus di kartu aktif menjadi form `cancel_order` bernada `cancel`. Penjualan: `DeleteButton delete_sale` menjadi form `cancel_sale` bernada `cancel`. Pastikan `StatusConfirm` terpasang di halaman Penjualan.
- [ ] Verifikasi di browser pada 375px dan desktop.
- [ ] Commit `Tombol Batal, filter Batal, Pulihkan dan Hapus permanen`.

### Task 5: Regresi dan dev

- [ ] `snap.sh after-all/` tanpa pesanan batal → diff terhadap baseline hanya berisi label baru ("Batal 0" di filter). Angka identik.
- [ ] Batalkan pesanan berisi add-on → angka Rekap, Penjualan, kuota, dan lencana berkurang tepat sebesar pesanan itu. Pulihkan → diff terhadap baseline kembali hanya label. Batal, pesan ulang dengan nama sama, lalu cek pengelompokan (Review Focus 1).
- [ ] `npm run check` dengan 0 error, `npm run build` sukses.
- [ ] Merge `--no-ff` ke `dev`, push, pastikan CI memigrasi `fotokopi-preview-db` dan deploy sukses. Lalu kirim link `dev-kedai`.
