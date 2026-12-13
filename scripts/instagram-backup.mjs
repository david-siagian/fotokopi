#!/usr/bin/env node
// Backup semua konten Instagram (feed, reels, carousel, story aktif) ke bucket R2 via Facebook Graph API.
//
// Env wajib:
//   IG_ACCESS_TOKEN        Token Graph API (user/page token dengan instagram_basic, pages_show_list)
//   CLOUDFLARE_API_TOKEN   Token Cloudflare dengan izin R2 Edit (dipakai wrangler)
//   CLOUDFLARE_ACCOUNT_ID  ID akun Cloudflare
// Env opsional:
//   IG_USER_ID             ID akun IG Business. Jika kosong, dicari otomatis dari /me/accounts
//   R2_BUCKET              default: brief-history-of-time
//   R2_PREFIX              default: instagram
//   GRAPH_VERSION          default: v23.0
//
// Pakai:  node scripts/instagram-backup.mjs [--dry-run]
// Aman dijalankan ulang: item yang sudah ada di manifest dilewati.

import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const TOKEN = process.env.IG_ACCESS_TOKEN;
const BUCKET = process.env.R2_BUCKET || "brief-history-of-time";
const PREFIX = (process.env.R2_PREFIX || "instagram").replace(/^\/+|\/+$/g, "");
const V = process.env.GRAPH_VERSION || "v23.0";
const DRY = process.argv.includes("--dry-run");
const GRAPH = `https://graph.facebook.com/${V}`;

if (!TOKEN) die("IG_ACCESS_TOKEN belum diisi.");
if (!DRY && (!process.env.CLOUDFLARE_API_TOKEN || !process.env.CLOUDFLARE_ACCOUNT_ID))
  die("CLOUDFLARE_API_TOKEN dan CLOUDFLARE_ACCOUNT_ID wajib diisi (atau pakai --dry-run).");

function die(m) { console.error("Error: " + m); process.exit(1); }

async function graph(path, params = {}) {
  const u = new URL(path.startsWith("http") ? path : `${GRAPH}/${path}`);
  if (!path.startsWith("http")) {
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  }
  u.searchParams.delete("access_token"); // token dikirim lewat header, bukan query
  const r = await fetch(u, { headers: { Authorization: `Bearer ${TOKEN}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`Graph ${r.status}: ${j.error?.message || r.statusText}`);
  return j;
}

async function* paged(path, params) {
  let page = await graph(path, params);
  while (true) {
    for (const it of page.data || []) yield it;
    if (!page.paging?.next) return;
    page = await graph(page.paging.next);
  }
}

async function resolveAccount() {
  if (process.env.IG_USER_ID) {
    const a = await graph(process.env.IG_USER_ID, { fields: "id,username" });
    return a;
  }
  for await (const p of paged("me/accounts", { fields: "name,instagram_business_account{id,username}", limit: 100 })) {
    if (p.instagram_business_account) return p.instagram_business_account;
  }
  die("Akun IG Business tidak ditemukan di /me/accounts. Isi IG_USER_ID.");
}

const tmp = mkdtempSync(join(tmpdir(), "igbackup-"));
process.on("exit", () => rmSync(tmp, { recursive: true, force: true }));

function wrangler(args) {
  return spawnSync("npx", ["wrangler", ...args], { encoding: "utf8" });
}
function put(key, file, contentType) {
  if (DRY) return console.log(`[dry-run] put ${key}`);
  const r = wrangler(["r2", "object", "put", `${BUCKET}/${key}`, "--file", file, "--content-type", contentType, "--remote"]);
  if (r.status !== 0) throw new Error(`Upload gagal ${key}: ${r.stderr || r.stdout}`);
}
function getManifest(key) {
  if (DRY) return {};
  const f = join(tmp, "manifest.in.json");
  const r = wrangler(["r2", "object", "get", `${BUCKET}/${key}`, "--file", f, "--remote"]);
  return r.status === 0 && existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
}

const EXT = { IMAGE: "jpg", VIDEO: "mp4" };
async function download(url, name) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Download ${r.status}`);
  const f = join(tmp, name);
  writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  return { file: f, type: r.headers.get("content-type") || "application/octet-stream" };
}

async function backupItem(base, m) {
  const files = [];
  const parts = m.media_type === "CAROUSEL_ALBUM" ? m.children?.data || [] : [m];
  let i = 0;
  for (const p of parts) {
    i++;
    const url = p.media_url || p.thumbnail_url;
    if (!url) continue; // mis. konten tersengketa hak cipta
    const ext = EXT[p.media_type] || "bin";
    const name = `${String(i).padStart(2, "0")}.${ext}`;
    const d = await download(url, `${m.id}-${name}`);
    put(`${base}/${name}`, d.file, d.type);
    files.push(name);
    if (p.media_type === "VIDEO" && p.thumbnail_url) {
      const t = await download(p.thumbnail_url, `${m.id}-${i}-thumb.jpg`);
      put(`${base}/${String(i).padStart(2, "0")}-thumb.jpg`, t.file, t.type);
    }
  }
  const meta = { ...m, backed_up_files: files, backed_up_at: new Date().toISOString() };
  const mf = join(tmp, `${m.id}.json`);
  writeFileSync(mf, JSON.stringify(meta, null, 2));
  put(`${base}/metadata.json`, mf, "application/json");
  return files.length;
}

const FIELDS =
  "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count," +
  "children{id,media_type,media_url,thumbnail_url}";

const acct = await resolveAccount();
console.log(`Akun: @${acct.username} (${acct.id}) -> r2://${BUCKET}/${PREFIX}/${acct.username}/`);
const root = `${PREFIX}/${acct.username}`;
const manifestKey = `${root}/manifest.json`;
const manifest = getManifest(manifestKey);

let done = 0, skipped = 0, failed = 0;
for (const edge of ["media", "stories"]) {
  const kind = edge === "stories" ? "stories" : "posts";
  try {
    for await (const m of paged(`${acct.id}/${edge}`, { fields: FIELDS, limit: 50 })) {
      if (manifest[m.id]) { skipped++; continue; }
      const day = (m.timestamp || "unknown").slice(0, 10);
      const base = `${root}/${kind}/${day}_${m.id}`;
      try {
        const n = await backupItem(base, m);
        manifest[m.id] = { path: base, type: m.media_type, timestamp: m.timestamp, files: n };
        done++;
        console.log(`✓ ${kind} ${m.id} (${n} file)`);
        if (!DRY && done % 10 === 0) {
          const f = join(tmp, "manifest.out.json");
          writeFileSync(f, JSON.stringify(manifest, null, 2));
          put(manifestKey, f, "application/json");
        }
      } catch (e) { failed++; console.error(`✗ ${m.id}: ${e.message}`); }
    }
  } catch (e) { console.error(`Lewati ${edge}: ${e.message}`); }
}

const f = join(tmp, "manifest.out.json");
writeFileSync(f, JSON.stringify(manifest, null, 2));
put(manifestKey, f, "application/json");
console.log(`Selesai. Baru: ${done}, dilewati: ${skipped}, gagal: ${failed}`);
if (failed) process.exit(2);
