import assert from "node:assert/strict";
import test from "node:test";
import { planStagingBackupRetention } from "../scripts/staging-backup-retention.mjs";

const key = (run, attempt = 1, date = "2026-12-27") => ({
  name: `fotokopi-staging-db-${date}-000000000001-${run}-${attempt}.sql.gz`,
});

test("retensi staging hanya menghitung 30 backup terbaru dari arsip staging", () => {
  const fixtures = Array.from({ length: 35 }, (_, i) => key(i + 1));
  const plan = planStagingBackupRetention([
    ...fixtures,
    { name: "fotokopi-db-2026-12-27-000000000001-100-1.sql.gz" },
    { name: "fotokopi-staging-db-setting" },
    fixtures[0],
  ], 30);
  assert.deepEqual(plan.keep, fixtures.slice(5).reverse().map(({ name }) => name));
  assert.deepEqual(plan.outsideRetention, fixtures.slice(0, 5).reverse().map(({ name }) => name));
});

test("retensi staging mengurutkan tanggal, run, dan percobaan secara numerik", () => {
  const olderDay = key(100, 1, "2026-12-26");
  const firstAttempt = key(10, 9);
  const laterAttempt = key(10, 10);
  const earlierRun = key(9, 20);
  const plan = planStagingBackupRetention([olderDay, firstAttempt, laterAttempt, earlierRun], 3);
  assert.deepEqual(plan.keep, [laterAttempt.name, firstAttempt.name, earlierRun.name]);
  assert.deepEqual(plan.outsideRetention, [olderDay.name]);
  assert.deepEqual(planStagingBackupRetention([olderDay], 30).outsideRetention, []);
  assert.throws(() => planStagingBackupRetention([], 0), RangeError);
});
