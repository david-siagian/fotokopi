import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const stagingArchive = /^fotokopi-staging-db-(\d{4}-\d{2}-\d{2})-[0-9a-f]{12}-(\d+)-(\d+)\.sql\.gz$/;

export function planStagingBackupRetention(keys, keep) {
  if (!Number.isSafeInteger(keep) || keep < 1) throw new RangeError("Jumlah backup yang disimpan harus positif.");

  const archives = [];
  for (const name of new Set(keys.map(key => key.name))) {
    const match = stagingArchive.exec(name);
    if (!match) continue;
    const [, date, run, attempt] = match;
    archives.push({ name, date, run: BigInt(run), attempt: BigInt(attempt) });
  }
  archives.sort((a, b) => b.date.localeCompare(a.date)
    || (a.run === b.run
      ? Number(b.attempt > a.attempt) - Number(b.attempt < a.attempt)
      : Number(b.run > a.run) - Number(b.run < a.run)));

  return {
    keep: archives.slice(0, keep).map(archive => archive.name),
    outsideRetention: archives.slice(keep).map(archive => archive.name),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const keys = JSON.parse(readFileSync(0, "utf8"));
  const plan = planStagingBackupRetention(keys, Number(process.argv[2]));
  console.log(JSON.stringify(plan));
}
