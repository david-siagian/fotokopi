# QRIS bernominal di layar sukses

## Tujuan
Setelah pembeli mengirim pesanan, layar sukses langsung menampilkan QR yang saat di-scan nominalnya sudah terisi dan terkunci sesuai total pesanan itu. Pembeli tidak mengetik nominal sendiri, jadi tidak ada salah transfer, dan barista cukup mencocokkan nominal di notifikasi merchant.

Bukan tujuan: konfirmasi bayar otomatis (status Lunas tetap dicentang barista), payment gateway, QR untuk input staf di dashboard.

## Pendekatan (dipilih: A)
- **A. Ubah payload QRIS statis.** Payload EMV dari `public/qris.jpg` (Mandiri, NMID ID1026662661010) diubah: tag `01` jadi `12` (dinamis), tag `54` diisi nominal, CRC tag `63` dihitung ulang. Uang masuk ke rekening yang sama, tanpa biaya. Tidak ada callback pembayaran.
- B. Payment gateway: QRIS dinamis resmi dan lunas otomatis, tapi ada potongan sekitar 0,7%, verifikasi usaha, dana lewat gateway, dan kerja jauh lebih besar. Tidak dipilih.

## Perilaku
- Nominal = total yang dihitung server saat menyimpan pesanan (harga menu + tambahan beans + add-on, dikali jumlah), dikirim lewat flash sukses. Bukan hitungan browser.
- Layar sukses menampilkan kartu QR: "Scan untuk bayar", nominal, QR, catatan bahwa nominal sudah terisi, tombol "Simpan QR" (PNG, untuk bayar dari HP yang sama lewat galeri) dan "Selesai".
- Total Rp0 atau flash tanpa nominal: tidak ada QR bernominal; tombol "Lihat QRIS" statis tetap seperti sekarang.
- Tombol QRIS di header tetap membuka QRIS statis.
- Payload statis disimpan sebagai konstanta di `src/lib/qris.ts`. Kalau `qris.jpg` diganti, konstanta ini ikut diganti.

## Keputusan builder
- QR dibuat di server dengan `uqr` (MIT, tanpa dependensi) sebagai SVG inline; PNG untuk "Simpan QR" digambar di browser dari SVG itu.
- Tingkat koreksi galat M.
