// Mencetak nama tabel dari file skema ekspor D1, induk sebelum anak (mengikuti REFERENCES),
// supaya isi tiap tabel bisa diimpor tanpa melanggar foreign key. Dipakai workflow Staging.
import { readFileSync } from "node:fs";

const sql = readFileSync(process.argv[2], "utf8");
const deps = new Map();
for (const m of sql.matchAll(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?[`"]?(\w+)[`"]?\s*\(([\s\S]*?)\);/gi)) {
  const [, name, body] = m;
  if (name.startsWith("_cf_") || name.startsWith("sqlite_")) continue;
  deps.set(name, new Set([...body.matchAll(/REFERENCES\s+[`"]?(\w+)[`"]?/gi)].map((r) => r[1]).filter((t) => t !== name)));
}

const done = new Set();
const visit = (name, path = new Set()) => {
  if (done.has(name) || !deps.has(name)) return;
  if (path.has(name)) throw new Error(`Foreign key melingkar di tabel ${name}`);
  path.add(name);
  for (const parent of deps.get(name)) visit(parent, path);
  path.delete(name);
  done.add(name);
  console.log(name);
};
for (const name of deps.keys()) visit(name);
