import assert from "node:assert/strict";
import test from "node:test";
import { matchesBuyerName, pesananUrl } from "../src/lib/pesananFilters.ts";

test("matches part of a name regardless of case and extra spaces", () => {
  assert.equal(matchesBuyerName("Ricks  Saputra", "rICKS s"), true);
  assert.equal(matchesBuyerName("Budi", "rick"), false);
});

test("empty search matches every name", () => {
  assert.equal(matchesBuyerName("Budi", ""), true);
});

test("search keyword is kept in the URL with the filter", () => {
  assert.equal(pesananUrl("2026-12-16", "proses", "ricks"), "/dashboard/pesanan?date=2026-12-16&f=proses&q=ricks");
  assert.equal(pesananUrl("2026-12-16"), "/dashboard/pesanan?date=2026-12-16");
});
