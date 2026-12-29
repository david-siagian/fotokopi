export const BACKUPS_TO_KEEP = 30;

const archiveName = /^fotokopi-db-(\d{4}-\d{2}-\d{2})-[0-9a-f]{12}-(\d+)-(\d+)\.sql\.gz$/;
const compareNumber = (a, b) => a === b ? 0 : a > b ? -1 : 1;

function compareNewest(a, b) {
  return b.date.localeCompare(a.date)
    || b.createdAt.localeCompare(a.createdAt)
    || compareNumber(a.run, b.run)
    || compareNumber(a.attempt, b.attempt);
}

export function planBackupRetention(keys, verifiedBackup) {
  const backups = new Map();
  for (const { name, metadata } of keys) {
    const match = archiveName.exec(name);
    if (!match) continue;
    const [, date, run, attempt] = match;
    // Arsip yang terbit sebelum metadata tersedia mengikuti tanggal dan urutan run pada nama.
    const createdAt = metadata?.createdAt ?? "";
    if (createdAt && (typeof createdAt !== "string"
      || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(createdAt)
      || !createdAt.startsWith(date))) {
      throw new Error("Waktu pembuatan arsip KV tidak valid.");
    }
    backups.set(name, { name, date, createdAt, run: BigInt(run), attempt: BigInt(attempt) });
  }

  if (!backups.has(verifiedBackup)) return null;
  const names = [...backups.values()].sort(compareNewest).map(({ name }) => name);
  const keep = names.slice(0, BACKUPS_TO_KEEP);
  if (!keep.includes(verifiedBackup)) throw new Error("Backup rilis ini tidak termasuk arsip yang akan dipertahankan.");
  return { keep, remove: names.slice(BACKUPS_TO_KEEP) };
}

export async function applyBackupRetention({ listPage, deleteBackup, verifiedBackup, waitForListing }) {
  let plan = null;
  for (let attempt = 0; attempt < 4 && !plan; attempt++) {
    if (attempt) await waitForListing();
    const keys = [];
    const cursors = new Set();
    let cursor = "";
    do {
      const page = await listPage(cursor);
      if (!Array.isArray(page.result)) throw new Error("Daftar arsip KV tidak valid.");
      keys.push(...page.result);
      cursor = page.result_info?.cursor ?? "";
      if (typeof cursor !== "string" || (cursor && cursors.has(cursor))) {
        throw new Error("Cursor daftar arsip KV tidak valid atau berulang.");
      }
      cursors.add(cursor);
    } while (cursor);
    plan = planBackupRetention(keys, verifiedBackup);
  }
  if (!plan) throw new Error("Backup rilis ini belum terlihat di daftar KV. Retensi ditunda.");

  for (const name of plan.remove) await deleteBackup(name);
  return { kept: plan.keep.length, removed: plan.remove.length };
}
