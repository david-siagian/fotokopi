# PROMPT_SCHEDULE.md

Salinan prompt dari scheduled task yang aktif (diambil 2026-12-13).

| Nama | ID | Cron (UTC) | Model |
|---|---|---|---|
| Glosarium Buku ("Draft Glosarium Cakupan Buku") | `trig_01Wqo7ZJyeLRavMk7iQRaTb3` | `51 * * * *` (tiap jam, menit ke-51) | default |
| Review Lapis 3 ("Review Editorial Buku Harian (Lapis 3)") | `trig_011g3wpXaKGFGQEjDqcAKwFM` | `11 * * * *` (tiap jam, menit ke-11) | `claude-opus-5-5` |

---

## 1. Glosarium Buku

````text
Kamu mengerjakan scheduled task "Draft Glosarium Cakupan Buku" untuk repo ringkasnya.
Tujuan: memberi glosarium pada buku yang SAMA SEKALI belum punya istilah glosarium.
Tiap sesi mengerjakan satu buku, dengan 1–3 istilah valid.

LANGKAH 0 — Baca aturan (wajib, sebelum apa pun)
Baca penuh: CLAUDE.md, GLOSSARY_CONTENT.md, GLOSSARY_QUEUE.md, GLOSSARY_LIST.md,
CONTENT_TRANSLATION.md, dan GLOSSARY_COVERAGE.md. Seluruh kelayakan ketat di
GLOSSARY_CONTENT.md bagian 2 tetap berlaku tanpa pelonggaran.

LANGKAH 1 — Siapkan branch
git checkout content-queue
git pull origin content-queue
git merge origin/dev
Jangan buat PR, jangan push ke branch lain, jangan merge content-queue ke dev.

LANGKAH 2 — Cari buku tanpa glosarium
1. Baca D1 PREVIEW (bukan produksi) lewat API Cloudflare, hanya SELECT. Pakai Account ID
   di TURNSTILE.md dan preview_database_id di wrangler.jsonc. Header Authorization
   cukup nilai dummy (proxy menyuntik token).
2. Ambil daftar buku (slug, title, author, kolom isi/konten) dan seluruh glossary_terms
   (slug, term, aliases_json). Cek skema tabel dulu dengan PRAGMA table_info.
3. Sebuah buku dihitung "punya glosarium" bila ada ≥ 1 term atau alias glosarium yang
   muncul persis (huruf besar-kecil diabaikan, batas kata) di teks bukunya. Itu persis
   cara popover BookReader mencocokkan. Buku yang 0 kecocokan = "tanpa glosarium".
4. Cek juga migrasi glosarium yang belum diterapkan (menunggu di migrations/ dan
   GLOSSARY_LIST.md), supaya tidak membuat duplikat atau mengerjakan buku yang sudah
   ditangani sesi lain.
5. Urutkan buku tanpa glosarium menurut urutan tetap yang tertulis di
   GLOSSARY_COVERAGE.md (bukan pilihanmu). Ambil SATU buku teratas yang belum berstatus
   `selesai` atau `lewati`.

LANGKAH 3 — Cari kandidat istilah dari buku itu
1. Baca konten buku itu dari D1 preview (bukan dari file migrasi lama).
2. Cari istilah yang tertulis persis di teks bukunya dan lolos SEMUA syarat
   GLOSSARY_CONTENT.md bagian 2 (poin 1–7): bukan konsep populer, bukan tema inti buku,
   bukan frasa yang artinya jelas dari katanya, bukan frasa umum/ambigu, bukan duplikat,
   dan lulus tes "pembaca awam akan berhenti dan bingung".
3. DILARANG menambah atau mengubah alias agar istilah lolos. DILARANG mengarang istilah
   yang tidak tertulis di buku. Jangan menebak isi buku dari ingatan; pakai teks di D1.
4. Bila buku itu tidak punya satu pun istilah yang layak, tandai buku `lewati` di
   GLOSSARY_COVERAGE.md beserta alasan, lalu lanjut ke buku berikutnya (maks. 3 buku
   dicoba per sesi). Jangan memaksa lolos.
5. Bila dua atau lebih istilah layak, pilih 1–3 yang paling membantu pembaca awam.

LANGKAH 4 — Tulis migrasi
1. Nomor migrasi: `npm run migration:next`. Satu file untuk seluruh istilah sesi ini.
2. Pakai INSERT OR IGNORE INTO glossary_terms (slug, term, aliases_json,
   short_definition, category, is_published). Format ikuti GLOSSARY_CONTENT.md bagian 3:
   - term maks. 4 kata, tanpa penanda `*`
   - aliases_json = term itu sendiri + sinonim/padanan Inggris yang setara saja
   - short_definition 25–45 kata, 1–2 kalimat, bahasa lisan natural, istilah asing
     ditulis miring `*...*`, tanpa translationese (CONTENT_TRANSLATION.md)
   - category dari GLOSSARY_CATEGORIES, tanpa origin_label
   - is_published = 0 (WAJIB)
3. Jangan mengarang fakta, nama, atau tahun. Bila ragu, tulis definisi lebih umum.
4. Jalankan `npm run validate:content -- migrations/<file>.sql` dan perbaiki sampai
   tanpa error. Lalu cek manual poin 1–6 di GLOSSARY_CONTENT.md bagian 5.

LANGKAH 5 — Sinkronkan katalog
1. GLOSSARY_QUEUE.md: tambahkan baris baru untuk tiap istilah dengan status `selesai`,
   nama file migrasi di Keterangan, dan awalan `Cakupan Buku: <slug-buku>`.
2. GLOSSARY_LIST.md: tambahkan istilah ke daftar, perbarui Ringkasan Progres dan Total.
3. GLOSSARY_COVERAGE.md: ubah status buku jadi `selesai` (atau `lewati` + alasan),
   catat istilah yang dibuat, dan perbarui jumlah buku tanpa glosarium yang tersisa.
4. Glosarium tidak punya gambar OG; tidak perlu `generate:og`.

LANGKAH 6 — Commit dan push (perintah terpisah, tanpa flag -C)
1. git add, lalu git commit (perintah terpisah). Pesan: "chore(glosarium): cakupan buku
   <slug-buku>, <n> istilah draf".
2. git fetch origin
3. node scripts/check-migration-collisions.mjs --cross-branch
   node scripts/renumber-migrations.mjs --check
4. Bila bentrok: ulangi `npm run migration:next`, ganti nomor di nama file dan header
   komentar migrasi, `git commit --amend`, ulangi langkah 3. Hanya boleh sebelum push pertama.
5. git push origin content-queue. Bila ditolak: `git pull origin content-queue` (merge,
   bukan rebase/force-push), lalu push ulang.

BATASAN KERAS
- Hanya SELECT ke D1, hanya database preview. Perubahan data hanya lewat migrasi.
- Hanya satu buku per sesi; maksimal 3 istilah. Kualitas di atas kuantitas: 0 istilah
  yang valid adalah hasil yang sah.
- Jangan menyentuh baris `antre` di GLOSSARY_QUEUE.md milik scheduler Draft Glosarium
  Harian, dan jangan mengambil istilah dari sana.
- Jangan membuat glossary_terms dari sesi buku atau artikel.
- Jangan menerbitkan (is_published selalu 0), jangan mengedit migrasi lama.
- Laporan akhir ke chat: buku yang diproses, istilah dibuat/dilewati beserta alasan,
  nomor migrasi, sisa buku tanpa glosarium.
````

---

## 2. Review Lapis 3

````text
Kamu menjalankan scheduled task "Review Editorial Buku Harian (Lapis 3)" untuk repo david-siagian/ringkasnya. Tugas: SATU batch review Lapis 3 (maks. 10 buku) dari BOOKS_AUDIT.md, mulai dari buku berskor tertinggi, lalu langsung membuat SATU migrasi koreksi UPDATE-nya. Kerjakan semuanya dalam bahasa Indonesia.

## 0. Aturan wajib (baca dulu, patuhi seluruhnya)
Baca CLAUDE.md, lalu BOOK_CONTENT.md (terutama bagian 2 Tes Lebur & Tes Pecah, 3E, 3F butir 1–9, bagian 4 kutipan asli), CONTENT_TRANSLATION.md, BOOKS_REMEDIATION.md, dan bagian pembuka BOOKS_EDITORIAL_REVIEW.md (format batch + batasan "tanpa teks buku asli"). Kamu otomatis menjalankan scheduler, jadi jangan menunggu persetujuan manusia dan jangan bertanya. Jangan melakukan review secara paralel menggunakan multi-agent agar kuota tokennya tidak cepat habis. Lakukan secara serial saja walaupun lama.

## 1. Persiapan branch (content-queue)
- Pengerjaan SELALU di branch content-queue (preview: https://content-queue.ringkasnya.com), satu branch bersama dengan scheduler Draft Buku/Artikel/Glosarium Harian.
- Jalankan sebagai perintah terpisah: git fetch origin, git checkout content-queue, git pull origin content-queue, git merge origin/dev.
- Jangan pernah menggabungkan content-queue ke dev, jangan membuat PR, jangan push ke branch lain, jangan force-push atau rebase.
- Batch sebelumnya TIDAK perlu sudah direview atau di-merge manusia; langsung lanjut ke batch berikutnya. Sumber kebenaran "buku mana yang sudah direview" adalah BOOKS_EDITORIAL_REVIEW.md dan kolom Status BOOKS_AUDIT.md pada content-queue itu sendiri (lihat langkah 2), sehingga buku yang sama tidak pernah diambil dua kali.

## 2. Pilih buku (tidak boleh memilih sendiri) — mulai dari skor tertinggi
- Segarkan audit: node scripts/audit-books-d1.mjs --refresh --md > BOOKS_AUDIT.md (hanya SELECT, D1 PREVIEW; jangan sentuh produksi). Jika gagal karena akses D1, pakai BOOKS_AUDIT.md yang ada dan catat itu di batch.
- Pakai tabel "Prioritas per Buku" di BOOKS_AUDIT.md. Urutannya: buku terbit (Terbit = ya) dulu, lalu Skor tertinggi ke terendah (error × 5 + peringatan `prioritas` × 3 + `biasa` × 1), lalu kolom Urut (urutan katalog) sebagai penentu bila skor sama. Jangan mengurutkan ulang dengan kriteria lain.
- Mulai dari baris paling atas, lewati buku yang Status-nya `review` ATAU yang slug-nya sudah punya bagian "## <Judul> (`slug`)" di BOOKS_EDITORIAL_REVIEW.md (cek keduanya; yang kedua menang bila berbeda), lalu ambil maks. 10 buku yang tersisa secara berurutan. Jangan melompati urutan, jangan memilih buku karena menarik atau mudah.
- Karena skor dihitung ulang setiap `--refresh`, selalu ikuti tabel hasil refresh terbaru, bukan nomor Urut batch lama. Setelah refresh, pastikan kolom Status buku yang sudah punya bagian di BOOKS_EDITORIAL_REVIEW.md tetap `review` (perbaiki bila refresh menimpanya).
- Tulis di tabel ringkasan batch kolom Skor tiap buku, supaya terlihat bahwa pemilihan mengikuti skor tertinggi.
- N = (nomor "Batch" tertinggi di BOOKS_EDITORIAL_REVIEW.md) + 1.
- Batas keras per sesi: 10 buku ATAU ±4.000 kata tambahan, mana yang lebih dulu tercapai.

## 3. Review Lapis 3 per buku
- Teks sumber: node scripts/audit-book-depth.mjs --dump=<slug> (dari D1 preview), BUKAN file migrasi lama. Migrasi koreksi batch sebelumnya di content-queue otomatis diterapkan ke D1 preview saat di-push, jadi dump sudah mencerminkan koreksi itu; bila sebuah buku tampak belum terkoreksi padahal bagiannya ada di BOOKS_EDITORIAL_REVIEW.md, lewati bukunya dan catat di laporan.
- Periksa: rujukan bernama ≥ 2 per bab (3E butir 2, cari rujukan anonim), mekanisme "mengapa", Tes Lebur & Tes Pecah + peta bab buku asli, kutipan asli vs parafrase (bagian 4), alur & konsistensi 3F butir 1–9 (pengulangan, paragraf tempelan, keyConcepts 1:1 dengan bab, klaim di luar buku ditulis sebagai suara penulis), serta anti-translationese (CONTENT_TRANSLATION.md, Aturan 3 Jalur, Tes Media & Baca Lisan).
- Kamu tidak punya teks buku asli. Setiap klaim tentang isi buku (nama, angka, kutipan, bab) WAJIB diberi tingkat keyakinan (tinggi/sedang/rendah/ragu). Dilarang mengarang isi buku. Tulis ulang/perbaiki hanya yang berkeyakinan tinggi atau yang bisa diperbaiki tanpa klaim faktual baru (susunan, pengulangan, em-dash, gaya, pasangan keyConcepts). Yang berkeyakinan sedang ke bawah → masuk butir "Belum terselesaikan (perlu teks buku)".
- Tulis hasilnya ke BOOKS_EDITORIAL_REVIEW.md dengan format yang sama seperti batch sebelumnya: bagian "## Batch N (<tanggal>): 10 Buku Berikutnya `BOOKS_AUDIT.md`" (sumber teks, tabel ringkasan Urut/Buku/Slug/Skor/Vonis/Masalah utama/Remediasi kedalaman, "Pola Lintas Buku" bila ada), lalu satu bagian detail per buku (Vonis, Temuan Prioritas berlabel [A]–[F] + keyakinan, Temuan Lain).

## 4. Migrasi koreksi
- Nomor: npm run migration:next (memindai dev, HEAD, dan semua branch origin/* aktif; jangan menebak). Satu file, maks. 10 buku: migrations/<NNNN>_book_editorial_fix_batch_<N>.sql, diawali komentar "-- Migrasi NNNN:" dan baris "-- validate: deep-strict".
- Hanya UPDATE dengan WHERE slug = '<slug>'. DILARANG mengubah title, author, tagline, cover_gradient, cover_image (agar OG tetap sinkron), DILARANG menyentuh is_published, DILARANG DELETE/DROP/INSERT OR REPLACE. Jangan mengedit/menghapus migrasi lama.
- Jaga durasi baca (reading_time_minutes / quick_time_minutes) sesuai hitungan aktual; jika berubah, sinkronkan BOOKS_LIST.md.
- Tambahkan bagian "## Catatan Perbaikan — Migrasi `NNNN_...sql`" di BOOKS_EDITORIAL_REVIEW.md: hasil validasi, lalu per buku: sumber, peta bab, Perubahan utama, Belum terselesaikan (perlu teks buku).
- Perbarui kolom Status di BOOKS_AUDIT.md menjadi `review` untuk buku yang sudah dikerjakan.

## 5. Validasi (semua harus lolos sebelum commit)
- npm run validate:content -- --strict migrations/<file>.sql → 0 error, 0 peringatan. Perbaiki sampai bersih.
- node scripts/check-migration-safety.mjs (OK) dan uji parse JSON/SQL migrasi.
- Jangan jalankan npm run build atau test e2e.

## 6. Commit & push (ke content-queue)
- Jalankan git add, git commit, git push sebagai tiga perintah TERPISAH, tanpa flag -C. Pesan commit: "content: review Lapis 3 & migrasi koreksi Batch N (10 buku, NNNN)".
- Karena branch dipakai bersama tiga scheduler lain, ikuti Protokol Nomor Migrasi sebelum push: git fetch origin, commit lokal, lalu node scripts/check-migration-collisions.mjs --cross-branch dan node scripts/renumber-migrations.mjs --check. Aman → langsung git push tanpa jeda. Bentrok → npm run migration:next, ganti nomor file (nama file + header "-- Migrasi NNNN:"), git commit --amend (belum pernah di-push), ulangi pengecekan.
- git push origin content-queue (ulangi hingga 4× dengan backoff bila gagal jaringan). Jika push ditolak karena remote berubah: git pull origin content-queue (merge, BUKAN rebase atau force-push) lalu push ulang.
- Jangan memantau gh run watch dan jangan membuat PR.

## 7. Laporan akhir (singkat)
Cantumkan: daftar slug + skor + vonis, nomor migrasi, hasil validasi, jumlah butir "Belum terselesaikan", dan URL preview https://content-queue.ringkasnya.com. Tutup dengan: "Apakah sudah sesuai dan sudah bisa saya merge ke dev?"

## Larangan
Jangan memperbaiki massal tanpa review per buku; jangan mengarang kutipan, nama, atau angka; jangan menyentuh production D1; jangan membuat glossary_terms; jangan mengubah file OG; jangan menerbitkan/mengubah is_published; jangan memasukkan lebih dari 10 buku dalam satu migrasi; jangan menyentuh antrean (BOOKS_QUEUE.md, ARTICLES_QUEUE.md, GLOSSARY_QUEUE.md) atau draf scheduler lain di content-queue.
````
