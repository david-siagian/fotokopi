import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { unstable_readConfig } from "wrangler";

const {
  CLOUDFLARE_ACCOUNT_ID: account,
  CLOUDFLARE_API_TOKEN: token,
  FOTOKOPI_BACKUP_BUCKET: bucket,
  GITHUB_RUN_ID: run,
  GITHUB_RUN_ATTEMPT: attempt,
  GITHUB_SHA,
  BACKUP_RELEASE_SHA = GITHUB_SHA,
  BACKUP_VERIFY_NO_PENDING_MIGRATIONS,
} = process.env;
const worker = "kedai";
const database = "fotokopi-db";
const wranglerBin = fileURLToPath(new URL("../node_modules/.bin/wrangler", import.meta.url));

async function cloudflare(path, purpose, { allowMissing = false } = {}) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (allowMissing && response.status === 404) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) {
    const codes = (data?.errors ?? []).map(({ code }) => code).filter(Number.isInteger);
    throw new Error(`${purpose} gagal (HTTP ${response.status}${codes.length ? `, kode ${codes.join(", ")}` : ""}).`);
  }
  return data.result;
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

async function verifyPrivate(bucketPath) {
  const [managed, custom] = await Promise.all([
    cloudflare(`${bucketPath}/domains/managed`, "Pemeriksaan akses r2.dev"),
    cloudflare(`${bucketPath}/domains/custom`, "Pemeriksaan domain backup"),
  ]);
  if (managed?.enabled !== false || !Array.isArray(custom?.domains) || custom.domains.length !== 0) {
    throw new Error("Privasi bucket backup tidak terverifikasi.");
  }
}

async function digest(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

async function backup() {
  if (!/^[a-f0-9]{32}$/i.test(account ?? "") || !token
      || !/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/.test(bucket ?? "")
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

    const metadata = await cloudflare(`d1/database/${databaseId}`, "Pemeriksaan metadata database");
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

    const bucketPath = `r2/buckets/${bucket}`;
    const remoteBucket = await cloudflare(bucketPath, "Pemeriksaan akses R2", { allowMissing: true });
    if (!remoteBucket) wrangler(config, "Pembuatan bucket backup privat", "r2", "bucket", "create", bucket, "--location", "apac");
    await verifyPrivate(bucketPath);

    const dump = join(directory, "backup.sql");
    const check = join(directory, "readback.sql");
    const key = `prod/${database}/${new Date().toISOString().slice(0, 10)}/${BACKUP_RELEASE_SHA.slice(0, 12)}-${run}-${attempt}.sql`;
    wrangler(config, "Ekspor D1 produksi", "d1", "export", database, "--remote", "--output", dump);
    if ((await stat(dump)).size === 0) throw new Error("Ekspor D1 kosong.");

    await verifyPrivate(bucketPath);
    wrangler(config, "Unggah backup ke R2 privat", "r2", "object", "put", `${bucket}/${key}`, "--remote", "--file", dump, "--content-type", "application/sql");
    wrangler(config, "Unduh kembali backup untuk verifikasi", "r2", "object", "get", `${bucket}/${key}`, "--remote", "--file", check);
    const [original, uploaded] = await Promise.all([digest(dump), digest(check)]);
    if (original !== uploaded) throw new Error("Checksum salinan R2 berbeda dari hasil ekspor.");
    await verifyPrivate(bucketPath);

    console.log(`Backup privat terverifikasi: ${bucket}/${key} (SHA-256 ${original}).`);
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}

backup().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
