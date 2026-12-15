# Checklist Siap per Menu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Di kartu pesanan yang berisi 2 baris menu atau lebih, tiap menu punya checklist "siap" yang tercentang langsung tanpa reload halaman.

**Architecture:** Status siap sudah tersimpan per baris (`sales.ready_at`). Endpoint `set_ready` yang ada dipakai untuk satu baris, dan membalas 204 bila dipanggil lewat `fetch`. Browser memperbarui centang secara optimistis. Setelah semua permintaan selesai, browser mengambil HTML halaman yang sama lalu mengganti bagian bertanda `data-live`, jadi semua angka tetap dihitung server.

**Tech Stack:** Astro 7 SSR, Cloudflare Workers + D1 (Drizzle), Tailwind v4, TypeScript di `<script>` Astro.

**Spec:** `docs/superpowers/specs/2026-12-15-checklist-menu-design.md`

## Global Constraints

- Tidak ada perubahan skema database atau migrasi.
- Kontrol kustom, bukan checkbox bawaan browser yang terlihat. Checkbox asli boleh ada tersembunyi (`sr-only`) (`CLAUDE.md`).
- Tidak memakai `confirm()`, `alert()`, atau `prompt()`.
- Target ketuk minimal 44px, mobile first.
- Jangan menjalankan `astro check` secara lokal. CI menjalankan type check dan build saat push.
- Teks UI dalam bahasa Indonesia. Pesan gagal persis: "Koneksi bermasalah. Coba lagi."
- Proyek tidak punya test runner. Verifikasi memakai dev server lokal (`npm run dev` + D1 lokal) dan browser, bukan unit test baru.

## Review Focus

1. Mengetuk beberapa menu dengan cepat: tiap ketukan terkirim, dan refresh data baru berjalan setelah semua selesai, jadi centang tidak berkedip kembali.
2. Koneksi gagal: centang dikembalikan, pesan muncul, baris bisa diketuk lagi.
3. Sesi kedaluwarsa: POST dialihkan ke `/login` (status bukan 204). Halaman harus dimuat ulang supaya pengguna melihat login, bukan diam saja.
4. Reload otomatis 30 detik tidak boleh berjalan saat ada permintaan centang yang belum selesai.
5. Filter "Proses": kartu yang jadi siap tetap terlihat sampai reload berikutnya.

---

### Task 1: Server — "Perlu dibuat" per baris dan balasan 204 untuk fetch

**Files:**
- Modify: `src/components/pesanan/PesananBody.astro`
- Modify: `src/pages/dashboard/pesanan.astro` (frontmatter POST)

**Interfaces:**
- Produces: POST `/dashboard/pesanan` dengan `intent=set_ready&ids=<id>&value=0|1` dan header `X-Requested-With: fetch` membalas `204` tanpa body. Tanpa header itu, perilakunya tetap redirect seperti sekarang.

- [ ] **Step 1:** Di `PesananBody.astro`, hitung `todo`, `todoAddons`, dan `todoCups` dari `rows.filter((r) => !r.readyAt)`, bukan dari `notReady.flatMap((o) => o.rows)`. Stat "Belum siap" tetap menghitung pesanan (`notReady.length`).
- [ ] **Step 2:** Di `pesanan.astro`, tepat setelah blok `set_paid`/`set_ready` mengubah database, kembalikan `new Response(null, { status: 204 })` bila `Astro.request.headers.get("x-requested-with") === "fetch"`.
- [ ] **Step 3: Verifikasi** dengan dev server dan D1 lokal yang berisi pesanan 2 menu: `curl -i -X POST` dengan cookie sesi dan header fetch menghasilkan `HTTP/1.1 204`. Tanpa header, hasilnya `302`.
- [ ] **Step 4: Commit** `Hitung "Perlu dibuat" per baris; balas 204 untuk ubah status lewat fetch`

### Task 2: Markup checklist dan penanda `data-live`

**Files:**
- Modify: `src/components/pesanan/PesananBody.astro`
- Modify: `src/layouts/Layout.astro`

**Interfaces:**
- Produces (dipakai Task 3):
  - Tiap baris checklist: `<label data-item-check>` berisi `<input type="checkbox" class="sr-only" data-ready-id="<sales.id>">`, dengan `checked` bila `readyAt` terisi.
  - Region yang bisa diganti: `data-live="stats"` (section StatCard), `data-live="todo"` (pembungkus `<details>` "Perlu dibuat", tetap ada walau kosong), `data-live="filters"` (baris filter), dan `data-live="nav-badge"` pada kedua `<a href="/dashboard/pesanan">` di Layout.
  - Kartu pesanan tetap `<li id="o-<id pertama>">`.

- [ ] **Step 1:** Untuk `o.rows.length >= 2`, ganti `<ul>` item menjadi daftar label checklist. Untuk satu baris, markup tetap seperti sekarang. Isi baris sama dengan sekarang (qty, nama, varian, add on). Kotak kustom memakai `peer`/`has-[:checked]`. Baris yang tercentang dicoret dan redup (`line-through text-stone-400`). Ring fokus terlihat lewat `has-[:focus-visible]`. Tinggi minimal `min-h-11`.
- [ ] **Step 2:** Tambahkan atribut `data-live` di empat region di atas. Region `todo` harus selalu dirender (pembungkus kosong bila `todo.length === 0`), supaya region itu bisa muncul atau hilang setelah diganti.
- [ ] **Step 3: Verifikasi** di browser (dev lokal, viewport 375px dan desktop): checklist hanya tampil di pesanan 2 menu atau lebih, area ketuk ≥ 44px, fokus keyboard terlihat, dan baris tercentang tampil dicoret.
- [ ] **Step 4: Commit** `Tampilkan checklist siap per menu di kartu pesanan`

### Task 3: Script — centang optimistis, kirim, segarkan region

**Files:**
- Modify: `src/pages/dashboard/pesanan.astro` (`<script>`)

**Interfaces:**
- Consumes: markup dan endpoint 204 dari Task 1 dan 2.

- [ ] **Step 1:** Tangkap event `change` pada `[data-ready-id]`. Langsung kirim `fetch(location.pathname + location.search, { method: "POST", headers: { "X-Requested-With": "fetch" }, body: URLSearchParams({ intent: "set_ready", ids, value }) })`. Simpan jumlah permintaan yang sedang berjalan di `inflight`.
- [ ] **Step 2:** Status selain 204 (termasuk redirect ke `/login`) membuat halaman dimuat ulang dengan `location.reload()`. Kegagalan jaringan mengembalikan `checked` ke nilai semula dan menampilkan pesan `role="alert"` "Koneksi bermasalah. Coba lagi." di kartu selama 5 detik.
- [ ] **Step 3:** Saat `inflight` kembali 0, jalankan `refreshLive()`: `fetch(location.href)`, parse dengan `DOMParser`, lalu ganti setiap `[data-live]` dengan pasangannya di dokumen baru. Atribut `open` pada `<details>` "Perlu dibuat" dipertahankan. Kartu `li[id^="o-"]` yang ada di kedua dokumen diganti; kartu yang tidak ada di dokumen baru dibiarkan (Review Focus 5). Fokus dipulihkan ke `[data-ready-id]` yang sama. Kalau ada centang baru saat refresh berjalan, hasil refresh itu dibuang.
- [ ] **Step 4:** Reload otomatis 30 detik dilewati bila `inflight > 0` (Review Focus 4).
- [ ] **Step 5: Verifikasi** di browser, satu per satu sesuai Review Focus 1–5. Untuk koneksi gagal: matikan server sebentar. Untuk sesi kedaluwarsa: hapus cookie `fk_session`. Pastikan juga mencentang semua menu mengubah tombol Siap menjadi "✓ Siap", "Perlu dibuat" berkurang, dan lencana navigasi turun.
- [ ] **Step 6: Commit** `Centang siap per menu tanpa reload, segarkan ringkasan dari server`

### Task 4: Review, push, preview

- [ ] **Step 1:** Review diff dengan antislop-code (komentar), antislop-ui, dan antislop-layoutmobile. Perbaiki temuan yang nyata.
- [ ] **Step 2:** `git push -u origin checklist-menu-siap`, lalu pastikan workflow Build & Deploy sukses (type check dan build di CI).
- [ ] **Step 3:** Kirim URL preview `https://checklist-menu-siap-kedai.fotokopi.workers.dev` dan tanyakan "Apakah sudah sesuai dan bisa dimerge ke dev?"
