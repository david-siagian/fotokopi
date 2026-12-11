#!/usr/bin/env node
// Build command untuk Cloudflare Workers Builds: `npm run build:ci`
//
// 1. Build Astro.
// 2. Terapkan migrasi D1 sesuai branch (nama branch dari WORKERS_CI_BRANCH):
//      main → fotokopi-db          (produksi)
//      dev  → fotokopi-preview-db  (dipakai bersama semua preview)
//      lain → tidak ada migrasi
//
// Opsi lewat environment variable:
//   SKIP_MIGRATIONS=1   lewati migrasi (hanya build)
//   DRY_RUN=1           tampilkan perintah migrasi tanpa menjalankannya
import { execFileSync } from "node:child_process";

const branch = process.env.WORKERS_CI_BRANCH || process.env.GITHUB_REF_NAME || "";
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit" });

run("npx", ["astro", "build"]);

const targets = {
  main: ["fotokopi-db"],
  dev: ["fotokopi-preview-db", "--env", "preview"],
};
const target = targets[branch];

if (process.env.SKIP_MIGRATIONS) {
  console.log("\n[migrate] SKIP_MIGRATIONS diset, migrasi dilewati.");
} else if (!branch) {
  console.log("\n[migrate] Nama branch tidak diketahui (bukan di CI), migrasi dilewati.");
} else if (!target) {
  console.log(`\n[migrate] Branch "${branch}" tidak memigrasi database, dilewati.`);
} else {
  // --config wrangler.jsonc: pakai konfigurasi sumber, bukan hasil build (dist/server/wrangler.json).
  const args = ["wrangler", "d1", "migrations", "apply", ...target.slice(0, 1), "--config", "wrangler.jsonc", ...target.slice(1), "--remote"];
  console.log(`\n[migrate] Branch "${branch}" → npx ${args.join(" ")}`);
  if (process.env.DRY_RUN) console.log("[migrate] DRY_RUN, tidak dijalankan.");
  else run("npx", args);
}
