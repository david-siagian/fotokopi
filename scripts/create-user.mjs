#!/usr/bin/env node
// Membuat akun dashboard, atau mengganti password akun yang sudah ada.
// Pemakaian:
//   npm run user:create -- <username>            (database lokal)
//   npm run user:create -- <username> --remote   (fotokopi-db, produksi)
//   npm run user:create -- <username> --preview   (fotokopi-preview-db)
// Password ditanyakan secara interaktif agar tidak tersimpan di riwayat shell.
import { execFileSync } from "node:child_process";
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { createInterface } from "node:readline";

const args = process.argv.slice(2);
const preview = args.includes("--preview");
const remote = args.includes("--remote") || preview;
const username = args.find((a) => !a.startsWith("--"));

if (!username || !/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
  console.error("Pemakaian: npm run user:create -- <username> [--remote]");
  console.error("Username 3-32 karakter: huruf, angka, titik, minus, underscore.");
  process.exit(1);
}

async function askPassword() {
  if (process.env.DASHBOARD_PASSWORD) return process.env.DASHBOARD_PASSWORD;
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  let muted = false;
  rl._writeToOutput = (s) => {
    if (!muted) rl.output.write(s);
  };
  const ask = (q) =>
    new Promise((resolve) => {
      muted = false;
      rl.question(q, resolve);
      muted = true;
    });
  const p1 = await ask("Password: ");
  process.stdout.write("\n");
  const p2 = await ask("Ulangi password: ");
  process.stdout.write("\n");
  rl.close();
  if (p1 !== p2) {
    console.error("Password tidak sama.");
    process.exit(1);
  }
  return p1;
}

const password = await askPassword();
if (password.length < 8) {
  console.error("Password minimal 8 karakter.");
  process.exit(1);
}

// Format harus sama dengan src/lib/auth.ts
const ITERATIONS = 100_000;
const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, ITERATIONS, 32, "sha256");
const stored = `pbkdf2$${ITERATIONS}$${salt.toString("base64")}$${hash.toString("base64")}`;

// Username sudah divalidasi dengan regex di atas, jadi aman disisipkan ke SQL.
// Ganti password juga mengakhiri semua sesi login lama milik user tersebut.
const sql = [
  `INSERT INTO users (username, password_hash) VALUES ('${username}', '${stored}')`,
  `ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash;`,
  `DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = '${username}');`,
].join(" ");

const dbName = preview ? "fotokopi-preview-db" : "fotokopi-db";
const target = [dbName, "--config", "wrangler.jsonc", ...(preview ? ["--env", "preview"] : []), remote ? "--remote" : "--local"];
execFileSync("npx", ["wrangler", "d1", "execute", ...target, "--command", sql], { stdio: "inherit" });
console.log(`\nUser "${username}" siap dipakai di ${dbName} (${remote ? "remote" : "lokal"}).`);
