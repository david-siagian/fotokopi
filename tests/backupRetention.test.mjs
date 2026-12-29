import assert from "node:assert/strict";
import test from "node:test";
import { applyBackupRetention, planBackupRetention } from "../scripts/backup-retention.mjs";

const date = "2026-12-29";
function archive(run, attempt = 1, createdAt) {
  return {
    name: `fotokopi-db-${date}-000000000001-${run}-${attempt}.sql.gz`,
    ...(createdAt ? { metadata: { createdAt: `${date}T${createdAt}Z` } } : {}),
  };
}

test("retensi mempertahankan 30 backup terbaru dari semua halaman KV", async () => {
  const archives = Array.from({ length: 35 }, (_, i) => archive(i + 1));
  const otherKey = { name: "fotokopi-db-setting" };
  const removed = [];
  const result = await applyBackupRetention({
    verifiedBackup: archives[34].name,
    listPage: async (cursor) => cursor
      ? { result: [...archives.slice(17), otherKey, archives[0]] }
      : { result: archives.slice(0, 17), result_info: { cursor: "page-2" } },
    deleteBackup: async (name) => removed.push(name),
  });
  assert.deepEqual(result, { kept: 30, removed: 5 });
  assert.deepEqual(removed, archives.slice(0, 5).reverse().map(({ name }) => name));
});

test("retensi membiarkan 10 arsip lama dan backup baru tetap utuh", async () => {
  const old = Array.from({ length: 10 }, (_, i) => archive(i + 1));
  const latest = archive(11, 1, "15:00:00.000");
  const result = await applyBackupRetention({
    verifiedBackup: latest.name,
    listPage: async () => ({ result: [...old, latest] }),
    deleteBackup: async () => assert.fail("Retensi tidak boleh menghapus arsip di bawah batas."),
  });
  assert.deepEqual(result, { kept: 11, removed: 0 });
});

test("retensi memakai waktu ekspor untuk rerun dan tetap membaca arsip lama", () => {
  const first = archive(10, 1, "08:00:00.000");
  const newerRun = archive(11, 1, "09:00:00.000");
  const laterRerun = archive(10, 2, "10:00:00.000");
  const olderDate = { name: "fotokopi-db-2026-12-28-000000000001-101-1.sql.gz" };
  const legacy = archive(3, 10);
  const legacyFirst = archive(3, 9);
  const plan = planBackupRetention([first, newerRun, laterRerun, legacyFirst, olderDate, legacy], laterRerun.name);
  assert.deepEqual(plan.keep, [laterRerun, newerRun, first, legacy, legacyFirst, olderDate].map(({ name }) => name));
});

test("retensi gagal aman jika backup terverifikasi tidak muncul di KV", async () => {
  const archived = Array.from({ length: 35 }, (_, i) => archive(i + 1));
  let attempts = 0;
  await assert.rejects(applyBackupRetention({
    verifiedBackup: archive(36).name,
    listPage: async () => {
      attempts++;
      return { result: archived };
    },
    deleteBackup: async () => assert.fail("Retensi tidak boleh menghapus sebelum backup baru muncul."),
    waitForListing: async () => {},
  }), /belum terlihat/);
  assert.equal(attempts, 4);
});

test("retensi tidak menghapus apa pun jika daftar KV belum lengkap", async () => {
  const archived = Array.from({ length: 35 }, (_, i) => archive(i + 1));
  await assert.rejects(applyBackupRetention({
    verifiedBackup: archived[34].name,
    listPage: async () => ({ result: archived, result_info: { cursor: "berulang" } }),
    deleteBackup: async () => assert.fail("Retensi tidak boleh menghapus dari daftar yang belum lengkap."),
  }), /Cursor/);
});

test("retensi menolak rencana yang menempatkan backup terverifikasi di luar batas", () => {
  const archived = Array.from({ length: 35 }, (_, i) => archive(i + 1));
  assert.throws(() => planBackupRetention(archived, archived[0].name), /tidak termasuk/);
});
