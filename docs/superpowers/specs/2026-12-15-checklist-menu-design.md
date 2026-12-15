# Checklist siap per menu di halaman Pesanan

Tanggal: 2026-12-15 · Status: disetujui

## Tujuan

Pembeli sering memesan beberapa menu sekaligus. Sekarang barista hanya bisa menandai seluruh pesanan "Siap", jadi tidak ada cara mencatat menu mana yang sudah jadi. Dengan checklist per menu, barista mencentang tiap menu begitu selesai dibuat, daftar "Perlu dibuat" berkurang setiap kali ada yang dicentang, dan pesanan otomatis jadi Siap setelah semua menunya dicentang.

## Bukan tujuan

- Centang per cup. Satu baris "2× Es Kopi Josjis" dicentang sebagai satu.
- Perubahan di halaman pemesanan publik.
- Perubahan skema database. Kolom `sales.ready_at` sudah tersimpan per baris.

## Pendekatan

| | Cara | Hasil |
|---|---|---|
| A | Per baris, tiap centang mengirim form dan memuat ulang halaman | Ditolak: tiap ketukan menunggu reload, posisi gulir berisiko melompat |
| **B** | **Per baris, centang langsung berubah, dikirim di belakang layar** | **Dipilih** |
| C | Per cup, dengan kolom jumlah siap baru | Ditolak: perlu migrasi dan menambah ketukan tanpa manfaat bagi barista |

## Yang terlihat

- Checklist hanya muncul di kartu pesanan dengan 2 baris menu atau lebih. Pesanan satu menu tetap memakai tombol Siap seperti sekarang.
- Seluruh baris bisa diketuk (tinggi minimal 44px). Kotak centangnya kontrol kustom, dengan checkbox asli tersembunyi untuk aksesibilitas.
- Menu yang sudah dicentang tampil dicoret dan redup.
- Centang tidak memakai dialog konfirmasi. Tombol Siap tetap ada untuk menandai semua sekaligus, tetap dengan konfirmasi.

## Perilaku

1. Ketukan langsung mengubah tampilan centang, lalu mengirim `intent=set_ready` dengan `ids=<id baris>` lewat `fetch`. Untuk permintaan bertanda `X-Requested-With: fetch`, server membalas 204 tanpa redirect.
2. Setelah semua permintaan yang tertunda selesai, halaman mengambil HTML terbaru di belakang layar lalu mengganti bagian yang bertanda `data-live`: kartu statistik, "Perlu dibuat" (status buka/tutupnya dipertahankan), tombol filter, lencana navigasi, dan kartu pesanan yang ada di kedua versi. Semua angka tetap dihitung server.
3. Kalau gagal tersimpan, centang dikembalikan dan muncul pesan "Koneksi bermasalah. Coba lagi."
4. "Perlu dibuat" dan "cup perlu dibuat" menghitung baris yang `ready_at`-nya masih kosong, bukan semua baris dari pesanan yang belum siap.
5. Kartu yang jadi Siap tidak langsung dibuang dari filter "Proses". Kartu itu baru hilang saat halaman dimuat ulang (otomatis setiap 30 detik).

## Diserahkan ke pembangun

Gaya coretan atau redup yang persis, dan animasi centang.
