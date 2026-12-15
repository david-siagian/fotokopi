# Beans dengan harga berbeda

## Tujuan

Kedai mulai menjual beans yang lebih mahal dari beans standar. Sekarang pilihan beans hanya teks di kolom varian tiap menu, tanpa harga, jadi Gayo Wine dan Sissyphus Blend dijual dengan harga yang sama. Fitur ini memberi setiap beans tambahan harga sendiri, satu daftar beans untuk semua menu, dan status habis yang bisa diubah sekali ketuk.

Bukan tujuan: stok beans dalam gram (masuk fitur stok berikutnya), harga beans yang berbeda per menu, catatan rasa.

Yang tidak boleh terjadi: pesanan lama berubah harga, angka Rekap bergeser untuk data yang sudah ada, atau pembeli kena tambahan harga tanpa memilihnya sendiri.

## Pendekatan

- A. Tambahan harga ditulis di teks varian tiap menu (`Gayo Wine +5000`). Kecil, tapi harga diketik ulang di setiap menu dan tidak ada status habis.
- B. Daftar beans terpusat dengan tambahan harga, tiap menu memilih beans yang tersedia. **Dipilih.** Beans diatur di satu tempat, ada status habis, dan nanti bisa disambungkan ke stok.

Tambahan harga sama di semua menu. Beans espresso dan filter biasanya beda, jadi satu beans jarang muncul di dua jenis menu.

## Data

- Tabel `beans`: `id`, `name` (unik), `surcharge` (Rupiah, 0 = standar), `is_available`, `sort_order`.
- Tabel `menu_beans`: pasangan `menu_item_id` dan `bean_id`, terhapus bersama menu atau beans.
- Kolom baru `sales.option_extra` (bawaan 0): tambahan harga varian yang sudah termasuk di `item_price`. Dipakai saat edit supaya harga dasar bisa dihitung ulang tanpa menebak.
- Migrasi memindahkan grup `Beans` yang sekarang ada di kolom varian menjadi baris `beans` dengan tambahan Rp0, menyambungkannya ke menu, lalu menghapus grup itu dari teks varian. Hanya grup Beans yang berada di urutan terakhir yang dipindah, karena pilihan Beans dari daftar terpusat selalu diletakkan paling akhir dan varian pesanan lama ("Hot · Machoffee") dicocokkan per urutan.

## Harga

- Harga item = harga menu + tambahan beans, disimpan saat pesanan masuk. Rekap, total, belum lunas, dan pesanan lama tidak berubah.
- `option_extra` menyimpan tambahan itu. Saat varian sebuah baris diganti, harga baru = `item_price - option_extra + tambahan baru`. Kalau menunya ikut diganti, harga baru = harga menu baru + tambahan baru. Kalau varian tidak berubah, harga tidak disentuh.
- Mengubah tambahan harga atau nama beans hanya berlaku untuk pesanan baru.

## Siapa melihat apa

| Tempat | Beans yang tampil |
|---|---|
| Halaman pesan (pembeli) | Hanya yang tersedia. Kalau semua beans untuk menu itu habis, menu tampil "Habis" dan tidak bisa ditambahkan. |
| Form dashboard (tambah dan edit penjualan, edit pesanan) | Semua beans yang tersambung, yang habis diberi tanda "habis". Staf boleh mencatat pesanan dengan beans yang habis karena mereka tahu kondisinya. |
| Server | Pesanan publik ditolak kalau beans habis, dengan pesan yang menyebut nama beansnya. Jalur dashboard menerima beans habis. |

## Tampilan

Arah desain mengikuti dashboard yang sudah ada: netral abu-abu, aksen maroon, chip, kartu, dan lembar dari bawah. Dial ENERGY 1 / RHYTHM 1 / MOTION 1, karena ini alat kerja harian.

1. **Daftar Menu, bagian Beans** di antara Menu dan Add On. Setiap baris: nama, "standar" atau "+Rp5.000", dan tombol status Tersedia/Habis yang langsung berlaku tanpa konfirmasi. Ketuk nama untuk mengubah nama, tambahan harga, dan urutan, atau menghapus beans. Pesanan lama tetap menyimpan nama beansnya sebagai teks.
2. **Ubah dan Tambah Menu**: chip beans untuk memilih beans yang dijual di menu itu. Kolom teks varian tetap untuk pilihan lain seperti Penyajian. Menulis grup bernama Beans di kolom teks ditolak dengan pesan yang mengarahkan ke chip beans.
3. **Halaman pesan**: chip "Gayo Wine +Rp5rb", beans standar tanpa keterangan. Yang tercentang otomatis selalu beans standar pertama, jadi tambahan harga hanya terjadi kalau dipilih sengaja. Harga di tombol ikut berubah.
4. **Keranjang**: item yang beansnya habis atau sudah tidak dijual tetap ada, diberi tanda "Gayo Wine sedang habis. Ketuk untuk ganti." Tombol kirim pesanan nonaktif sampai item itu diganti atau dihapus.
5. **Form dashboard**: opsi beans tampil "Gayo Wine — +Rp5.000" (format yang dibaca `SelectEnhance` untuk menaruh harga di kanan), total di form ikut menghitung tambahan. Varian lama yang pilihannya sudah tidak ada ditampilkan sebagai opsi "(lama)" supaya edit tidak mengganti beans diam-diam.
6. **Kartu Pesanan**: teks varian memakai warna teks biasa, bukan abu-abu muda, karena bagi barista nama beans adalah instruksi kerja.

## Yang diputuskan builder

- Nama kolom dan helper (`option_extra`, `optionExtra`), urutan beans mengikuti `sort_order` lalu nama.
- Hapus beans memakai `DeleteButton` yang sudah ada. Pesanan tidak terpengaruh karena variannya teks.
