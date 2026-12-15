# Batal pesanan (pengganti Hapus)

Tanggal: 2026-12-15 · Status: disetujui

## Tujuan

Sekarang tombol Hapus menghapus pesanan secara permanen. Sekali salah pencet, atau pembeli batal lalu berubah pikiran, data hilang tanpa jejak dan angka laba berubah. Dengan fitur ini pesanan bisa dibatalkan dan dipulihkan, dan hapus permanen tetap tersedia untuk data salah input atau tes.

## Syarat utama

Aplikasi sudah berjalan dengan baik. Untuk data yang tidak dibatalkan, setiap angka harus sama persis seperti sebelum perubahan. Fitur diuji di `dev` dulu sebelum masuk produksi.

## Bukan tujuan

- Alasan batal, riwayat, atau log audit.
- Mengubah halaman Modal atau Resep (keduanya tetap hapus permanen).
- Menegakkan kuota cup saat Pulihkan (itu tindakan admin).

## Pendekatan

| | Cara | Hasil |
|---|---|---|
| **A** | **Batal menggantikan Hapus; hapus permanen hanya dari filter Batal** | **Dipilih** |
| B | Batal dan Hapus berdampingan | Ditolak: salah pencet masih bisa menghapus permanen |
| C | Batal saja, tanpa hapus permanen | Ditolak: data tes dan dobel menumpuk |

## Data

- Migrasi `0012_sales_cancelled.sql`: `ALTER TABLE sales ADD cancelled_at integer;`. Hanya menambah kolom, tanpa mengubah data.
- Batal mengisi `cancelled_at = now`. Pulihkan mengisi `NULL`. `paid_at` dan `ready_at` tidak disentuh.

## Pengecualian di lapisan query

| Fungsi | Pemakai | Perubahan |
|---|---|---|
| `getSalesByDate` | Pesanan, Penjualan, halaman publik | hanya `cancelled_at IS NULL`; add-on ikut tersaring |
| `getCancelledByDate` (baru) | filter Batal | hanya `cancelled_at IS NOT NULL` |
| `countCups` | kuota harian, Pengaturan | `cancelled_at IS NULL` |
| `pendingOrdersQuery` | lencana navigasi | `cancelled_at IS NULL` |
| `getRecap` | Rekap | CTE `s` dan `a` diberi `cancelled_at IS NULL` |

## Tampilan

- Kartu Pesanan: tombol hapus diganti **Batal** (ikon ⊘), dengan dialog konfirmasi "Batalkan pesanan?". Tombol tolak di dialog itu bertuliskan "Tidak", bukan "Batal", supaya tidak rancu.
- Filter baru **Batal** di halaman Pesanan, dengan jumlahnya. Kartu batal menampilkan menu, total, dan jam batal, beserta tombol **Pulihkan** (dengan konfirmasi) dan **Hapus permanen** (pakai `DeleteButton` yang sudah ada).
- Pesanan batal dikelompokkan terpisah dari pesanan aktif pembeli yang sama di hari yang sama.
- Penjualan: tombol hapus per baris menjadi Batal untuk baris itu. Pemulihannya lewat filter Batal di halaman Pesanan.

## Verifikasi

1. Sebelum mengubah kode, catat angka di database lokal berisi data contoh: Rekap, Penjualan, Pesanan, halaman publik, kuota, dan lencana.
2. Sesudah perubahan dan migrasi, tanpa ada yang dibatalkan, semua angka harus identik.
3. Batalkan satu pesanan: setiap angka berkurang sebesar pesanan itu. Pulihkan: semua angka kembali ke awal. Hapus permanen: baris hilang.
4. `npm run check` dan `npm run build` lokal, lalu CI.
5. Merge ke `dev` (CI memigrasi database preview), uji di `dev-kedai`, baru kemudian ke `main`.

## Diserahkan ke pembangun

Ikon dan warna tombol Batal, serta isi persis kartu batal.
