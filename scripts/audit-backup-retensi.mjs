import { constants, createHash, publicEncrypt } from "node:crypto";

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, REPORT_PUBLIC_KEY, EXCLUDE_RUN } = process.env;
const namespaceId = "6ef555a9c5d64bae81bdb0167668c17d";
const path = `https://api.cloudflare.com/client/v4/accounts/${account}/storage/kv/namespaces/${namespaceId}`;
const archive = /^fotokopi-db-\d{4}-\d{2}-\d{2}-[0-9a-f]{12}-(\d+)-\d+\.sql\.gz$/;

if (!/^[0-9a-f]{32}$/.test(account ?? "") || !token || !REPORT_PUBLIC_KEY || (EXCLUDE_RUN && !/^\d+$/.test(EXCLUDE_RUN))) {
  throw new Error("Konfigurasi audit tidak valid.");
}

async function read(relative = "") {
  const response = await fetch(path + relative, {
    headers: { Authorization: `Bearer ${token}`, "Accept-Encoding": "identity" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Gagal membaca KV privat (HTTP ${response.status}).`);
  return response;
}

const { success, result: namespace } = await (await read()).json();
if (!success || namespace.id !== namespaceId || namespace.title !== "fotokopi-d1-backup-privat") {
  throw new Error("Namespace backup privat tidak cocok.");
}

const keys = new Set();
const cursors = new Set();
let cursor = "";
do {
  const params = new URLSearchParams({ prefix: "fotokopi-db-", limit: "1000" });
  if (cursor) params.set("cursor", cursor);
  const page = await (await read(`/keys?${params}`)).json();
  if (!page.success || !Array.isArray(page.result)) throw new Error("Daftar backup privat tidak valid.");
  for (const entry of page.result) if (archive.test(entry.name)) keys.add(entry.name);
  cursor = page.result_info?.cursor ?? "";
  if (cursor && cursors.has(cursor)) throw new Error("Cursor backup berulang.");
  cursors.add(cursor);
} while (cursor);

const prior = [...keys].filter((key) => archive.exec(key)[1] !== EXCLUDE_RUN).sort();
const digest = createHash("sha256");
let bytes = 0;
for (const name of prior) {
  const value = Buffer.from(await (await read("/values/" + encodeURIComponent(name))).arrayBuffer());
  if (!value.length) throw new Error("Salah satu arsip kosong.");
  bytes += value.length;
  digest.update(JSON.stringify([name, createHash("sha256").update(value).digest("hex")]) + "\n");
}
const report = Buffer.from(JSON.stringify({ count: prior.length, excluded: keys.size - prior.length, bytes, fingerprint: digest.digest("hex") }));
const key = Buffer.from(REPORT_PUBLIC_KEY, "base64").toString("utf8");
const encrypted = publicEncrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, report);
console.log("Laporan integritas terenkripsi " + encrypted.toString("base64"));
