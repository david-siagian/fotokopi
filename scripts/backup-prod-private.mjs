import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { appendFile, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { createGzip } from "node:zlib";
import { unstable_readConfig } from "wrangler";
import { applyBackupRetention } from "./backup-retention.mjs";

const {
  CLOUDFLARE_ACCOUNT_ID: account,
  CLOUDFLARE_API_TOKEN: token,
  FOTOKOPI_BACKUP_NAMESPACE: namespaceTitle,
  FOTOKOPI_BACKUP_NAMESPACE_ID: namespaceId,
  BACKUP_CREATE_KV_NAMESPACE,
  GITHUB_RUN_ID: run,
  GITHUB_RUN_ATTEMPT: attempt,
  GITHUB_SHA,
  BACKUP_RELEASE_SHA = GITHUB_SHA,
  BACKUP_VERIFY_NO_PENDING_MIGRATIONS,
} = process.env;
const worker = "kedai";
const database = "fotokopi-db";
const wranglerBin = fileURLToPath(new URL("../node_modules/.bin/wrangler", import.meta.url));

function request(path, { method = "GET", body, contentType } = {}) {
  return fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/${path}`, {
    method,
    body,
    headers: { Authorization: `Bearer ${token}`, ...(contentType ? { "Content-Type": contentType } : {}) },
    signal: AbortSignal.timeout(30_000),
  });
}

async function cloudflare(path, purpose, options) {
  const response = await request(path, options);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) {
    const codes = (data?.errors ?? []).map(({ code }) => code).filter(Number.isInteger);
    throw new Error(`${purpose} gagal (HTTP ${response.status}${codes.length ? `, kode ${codes.join(", ")}` : ""}).`);
  }
  return data;
}

async function getBackupNamespace() {
  const path = "storage/kv/namespaces";
  if (BACKUP_CREATE_KV_NAMESPACE === "1") {
    const { result } = await cloudflare(path, "Pembuatan namespace backup privat", {
      method: "POST",
      body: JSON.stringify({ title: namespaceTitle }),
      contentType: "application/json",
    });
    if (result?.title !== namespaceTitle || !/^[a-f0-9]{32}$/i.test(result?.id ?? "")) {
      throw new Error("Namespace baru tidak terverifikasi.");
    }
    console.log(`Namespace KV khusus dibuat: ${result.title} (${result.id}).`);
    return result;
  }
  if (!/^[a-f0-9]{32}$/i.test(namespaceId ?? "")) {
    throw new Error("ID namespace backup yang sudah diverifikasi belum diatur.");
  }
  const { result } = await cloudflare(`${path}/${namespaceId}`, "Pemeriksaan namespace backup");
  if (result?.id !== namespaceId) throw new Error("ID namespace backup berbeda dari konfigurasi.");
  return result;
}

function wrangler(config, purpose, ...args) {
  const result = spawnSync(wranglerBin, [...args, "--config", config], {
    encoding: "utf8",
    timeout: 150_000,
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true", WRANGLER_SEND_METRICS: "false" },
  });
  if (result.status !== 0) {
    throw new Error(`${purpose} gagal${result.error?.code ? ` (${result.error.code})` : ""}.`);
  }
  return result.stdout;
}

function wranglerJson(config, purpose, ...args) {
  const output = wrangler(config, purpose, ...args);
  try {
    return JSON.parse(output);
  } catch {
    throw new Error(`${purpose} mengembalikan JSON yang tidak valid.`);
  }
}

async function confirmStored(path, expected) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt > 0) await setTimeout(2_000 * attempt);
    const response = await request(path);
    if (response.status === 404) continue;
    if (!response.ok) throw new Error(`Pembacaan ulang backup KV gagal (HTTP ${response.status}).`);
    const value = Buffer.from(await response.arrayBuffer());
    if (!value.equals(expected)) throw new Error("Isi salinan KV berbeda dari hasil ekspor.");
    return;
  }
  throw new Error("Salinan KV belum dapat dibaca kembali.");
}

async function backup() {
  if (!/^[a-f0-9]{32}$/i.test(account ?? "") || !token
      || !/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(namespaceTitle ?? "")
      || !/^[a-f0-9]{40}$/i.test(BACKUP_RELEASE_SHA ?? "")
      || !/^\d+$/.test(run ?? "") || !/^\d+$/.test(attempt ?? "")) {
    throw new Error("Konfigurasi backup privat di CI belum lengkap.");
  }

  const directory = await mkdtemp(join(tmpdir(), "fotokopi-private-backup-"));
  const config = join(directory, "wrangler.json");
  try {
    await writeFile(config, JSON.stringify({ name: worker, account_id: account }), { mode: 0o600 });
    const { versions } = wranglerJson(config, "Pemeriksaan deployment produksi", "deployments", "status", "--name", worker, "--json");
    if (versions?.length !== 1 || versions[0].percentage !== 100) {
      throw new Error("Versi produksi aktif tidak dapat ditentukan dengan pasti.");
    }
    const version = wranglerJson(config, "Pemeriksaan binding database produksi", "versions", "view", versions[0].version_id, "--name", worker, "--json");
    const bindings = (version.resources?.bindings ?? []).filter(binding => binding.type === "d1");
    const databaseId = bindings[0]?.database_id ?? bindings[0]?.id;
    if (bindings.length !== 1 || bindings[0].name !== "DB"
        || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(databaseId ?? "")) {
      throw new Error("Binding DB Worker produksi tidak terverifikasi.");
    }
    const production = unstable_readConfig({ config: fileURLToPath(new URL("../wrangler.jsonc", import.meta.url)) });
    const configured = production.d1_databases ?? [];
    if (production.name !== worker || configured.length !== 1 || configured[0].binding !== "DB"
        || configured[0].database_name !== database || configured[0].database_id !== databaseId) {
      throw new Error("Binding D1 pada konfigurasi deploy berbeda dari Worker produksi yang sedang aktif.");
    }

    const { result: metadata } = await cloudflare(`d1/database/${databaseId}`, "Pemeriksaan metadata database");
    if (metadata?.uuid !== databaseId || metadata.name !== database) {
      throw new Error("Database aktif berbeda dari fotokopi-db.");
    }
    await writeFile(config, JSON.stringify({
      name: worker,
      account_id: account,
      d1_databases: [{ binding: "DB", database_name: database, database_id: databaseId }],
    }), { mode: 0o600 });

    if (BACKUP_VERIFY_NO_PENDING_MIGRATIONS === "1") {
      const [migrationLog] = wranglerJson(config, "Pemeriksaan migrasi secara baca saja", "d1", "execute", database,
        "--remote", "--json", "--command", "SELECT name FROM d1_migrations");
      if (!migrationLog?.success || !Array.isArray(migrationLog.results)) {
        throw new Error("Daftar migrasi produksi belum terverifikasi.");
      }
      const applied = new Set(migrationLog.results.map(({ name }) => name));
      const migrations = await readdir(new URL("../migrations/", import.meta.url));
      if (migrations.some(name => name.endsWith(".sql") && !applied.has(name))) {
        throw new Error("Ada migrasi produksi yang belum diterapkan. Rilis kode saja dihentikan.");
      }
      console.log("Tidak ada migrasi D1 yang tertunda untuk rilis ini.");
    }

    const namespace = await getBackupNamespace();
    if (namespace?.title !== namespaceTitle || !/^[a-f0-9]{32}$/i.test(namespace?.id ?? "")
        || version.resources.bindings.some(binding => binding.type === "kv_namespace" && binding.namespace_id === namespace.id)
        || (production.kv_namespaces ?? []).some(binding => binding.id === namespace.id)) {
      throw new Error("Namespace backup harus khusus dan tanpa binding pada Worker produksi.");
    }

    const dump = join(directory, "backup.sql");
    const archive = join(directory, "backup.sql.gz");
    const createdAt = new Date().toISOString();
    const key = `fotokopi-db-${createdAt.slice(0, 10)}-${BACKUP_RELEASE_SHA.slice(0, 12)}-${run}-${attempt}.sql.gz`;
    const location = `storage/kv/namespaces/${namespace.id}/values/${encodeURIComponent(key)}`;
    wrangler(config, "Ekspor D1 produksi", "d1", "export", database, "--remote", "--output", dump);
    if ((await stat(dump)).size === 0) throw new Error("Ekspor D1 kosong.");
    await pipeline(createReadStream(dump), createGzip(), createWriteStream(archive, { mode: 0o600 }));
    if ((await stat(archive)).size > 25 * 1024 * 1024) throw new Error("Ukuran backup melebihi batas nilai Workers KV.");

    const data = await readFile(archive);
    const upload = new FormData();
    upload.set("value", new Blob([data], { type: "application/octet-stream" }), "backup.sql.gz");
    upload.set("metadata", JSON.stringify({ createdAt }));
    await cloudflare(location, "Simpan backup ke KV privat", { method: "PUT", body: upload });
    await confirmStored(location, data);
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `verified_key=${key}\n`);
    const checksum = createHash("sha256").update(data).digest("hex");
    console.log(`Backup privat terverifikasi: KV ${namespaceTitle}, kunci ${key} (SHA-256 ${checksum}).`);

  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}

async function retainBackups() {
  const verifiedBackup = process.env.BACKUP_VERIFIED_KEY ?? "";
  if (!/^[a-f0-9]{32}$/i.test(account ?? "") || !token
    || namespaceTitle !== "fotokopi-d1-backup-privat"
    || BACKUP_CREATE_KV_NAMESPACE === "1"
    || !/^[a-f0-9]{40}$/i.test(BACKUP_RELEASE_SHA ?? "")
    || !/^\d+$/.test(run ?? "") || !/^\d+$/.test(attempt ?? "")
    || !/^fotokopi-db-\d{4}-\d{2}-\d{2}-/.test(verifiedBackup)
    || !verifiedBackup.endsWith(`-${BACKUP_RELEASE_SHA.slice(0, 12)}-${run}-${attempt}.sql.gz`)) {
    throw new Error("Retensi memerlukan kunci backup privat yang baru diverifikasi oleh run ini.");
  }
  const namespace = await getBackupNamespace();
  if (namespace?.title !== namespaceTitle) throw new Error("Namespace retensi bukan KV backup privat.");
  const path = `storage/kv/namespaces/${namespace.id}`;
  const result = await applyBackupRetention({
    verifiedBackup,
    listPage(cursor) {
      const query = new URLSearchParams({ prefix: "fotokopi-db-", limit: "1000" });
      if (cursor) query.set("cursor", cursor);
      return cloudflare(`${path}/keys?${query}`, "Pembacaan daftar backup KV");
    },
    deleteBackup(name) {
      return cloudflare(`${path}/values/${encodeURIComponent(name)}`, "Penghapusan backup di luar retensi", { method: "DELETE" });
    },
    waitForListing: () => setTimeout(5_000),
  });
  console.log(`Retensi backup privat: ${result.kept} dipertahankan, ${result.removed} dihapus.`);
}

const task = process.argv[2] === "--retention" ? retainBackups : backup;
task().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
