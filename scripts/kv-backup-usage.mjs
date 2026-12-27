import { constants, publicEncrypt } from "node:crypto";

const {
  CLOUDFLARE_ACCOUNT_ID: account,
  CLOUDFLARE_API_TOKEN: token,
  FOTOKOPI_BACKUP_NAMESPACE: namespace,
  FOTOKOPI_BACKUP_NAMESPACE_ID: namespaceId,
  REPORT_PUBLIC_KEY: reportPublicKey,
} = process.env;
const api = "https://api.cloudflare.com/client/v4";

function cloudflare(path, options = {}) {
  return fetch(api + path, {
    ...options,
    headers: { Authorization: "Bearer " + token, "Accept-Encoding": "identity", ...options.headers },
    signal: AbortSignal.timeout(30_000),
  });
}

async function result(path, purpose) {
  const response = await cloudflare(path);
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    throw new Error(purpose + " gagal (HTTP " + response.status + ").");
  }
  return payload;
}

async function archiveSize(path) {
  const response = await cloudflare(path);
  if (!response.ok) throw new Error("Pembacaan ukuran backup gagal (HTTP " + response.status + ").");
  const length = response.headers.get("content-length");
  if (length && /^[0-9]+$/.test(length) && !response.headers.has("content-encoding")) {
    await response.body?.cancel();
    return Number(length);
  }
  let size = 0;
  for await (const chunk of response.body) size += chunk.byteLength;
  return size;
}

async function privateBackupUsage(path) {
  const { result: actual } = await result(path, "Pemeriksaan namespace backup");
  if (actual?.id !== namespaceId || actual?.title !== namespace) {
    throw new Error("Namespace KV privat berbeda dari konfigurasi.");
  }

  const archiveNames = new Set();
  const cursors = new Set();
  let cursor = "";
  do {
    const query = new URLSearchParams({ prefix: "fotokopi-db-", limit: "1000" });
    if (cursor) query.set("cursor", cursor);
    const page = await result(path + "/keys?" + query, "Daftar backup");
    for (const { name } of page.result) {
      if (/^fotokopi-db-\d{4}-\d{2}-\d{2}-[0-9a-f]{12}-\d+-\d+\.sql\.gz$/.test(name)) archiveNames.add(name);
    }
    cursor = page.result_info?.cursor ?? "";
    if (cursor && cursors.has(cursor)) throw new Error("Cursor daftar backup berulang.");
    cursors.add(cursor);
  } while (cursor);

  let totalBytes = 0;
  let largestBytes = 0;
  for (const name of archiveNames) {
    const size = await archiveSize(path + "/values/" + encodeURIComponent(name));
    totalBytes += size;
    largestBytes = Math.max(largestBytes, size);
  }
  return { count: archiveNames.size, totalBytes, largestBytes };
}

async function accountStorage() {
  const now = new Date();
  const start = new Date(now.getTime() - 3 * 86_400_000).toISOString().slice(0, 10);
  const end = now.toISOString().slice(0, 10);
  const query = `
    query KvStorage($accountTag: string!, $start: Date, $end: Date) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          kvStorageAdaptiveGroups(
            filter: { date_geq: $start, date_leq: $end }
            limit: 10000
            orderBy: [date_DESC]
          ) {
            max { keyCount byteCount }
            dimensions { date namespaceId }
          }
        }
      }
    }
  `;
  const response = await cloudflare("/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { accountTag: account, start, end } }),
  });
  const data = await response.json().catch(() => null);
  const points = data?.data?.viewer?.accounts?.[0]?.kvStorageAdaptiveGroups;
  if (!response.ok || data?.errors?.length || !Array.isArray(points) || points.length === 0) {
    const reason = data?.errors?.[0]?.message ?? "Analytics tidak mengembalikan metrik.";
    return { unavailable: response.ok ? reason.slice(0, 100) : "HTTP " + response.status };
  }
  const date = points[0].dimensions.date;
  const latest = points.filter(point => point.dimensions.date === date);
  return {
    date,
    bytes: latest.reduce((total, point) => total + point.max.byteCount, 0),
    namespaces: latest.length,
  };
}

if (!/^[a-f0-9]{32}$/.test(account ?? "") || !/^[a-f0-9]{32}$/.test(namespaceId ?? "") || !token || !reportPublicKey) {
  throw new Error("Konfigurasi pembacaan KV belum lengkap.");
}
const backupPath = "/accounts/" + account + "/storage/kv/namespaces/" + namespaceId;
const [backup, storage] = await Promise.all([
  privateBackupUsage(backupPath),
  accountStorage().catch(() => ({ unavailable: "Koneksi ke Analytics gagal." })),
]);
const publicKey = Buffer.from(reportPublicKey, "base64").toString("utf8");
const bytes = Buffer.from(JSON.stringify({ backup, storage }));
const encrypted = publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, bytes);
console.log("Laporan KV terenkripsi " + encrypted.toString("base64"));
