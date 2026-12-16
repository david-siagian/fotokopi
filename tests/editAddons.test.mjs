import assert from "node:assert/strict";
import test from "node:test";
import { addonsToDrop } from "../src/lib/editAddons.ts";

const opts = (fields = {}) => ({
  activeIds: new Set([1]),
  allowed: new Set([1, 2]),
  wanted: new Set(),
  removeSaved: new Set(),
  swapped: false,
  ...fields,
});

test("active add on that applies to the menu follows its checkbox", () => {
  const have = [{ id: 10, addonId: 1 }];
  assert.deepEqual(addonsToDrop(have, opts()), [10]);
  assert.deepEqual(addonsToDrop(have, opts({ wanted: new Set([1]) })), []);
});

test("inactive add on stays unless Lepas is checked", () => {
  const have = [{ id: 11, addonId: 2 }];
  assert.deepEqual(addonsToDrop(have, opts()), []);
  assert.deepEqual(addonsToDrop(have, opts({ removeSaved: new Set([11]) })), [11]);
});

test("add on whose catalog entry was deleted can only be removed with Lepas", () => {
  const have = [{ id: 12, addonId: null }];
  assert.deepEqual(addonsToDrop(have, opts({ swapped: true })), []);
  assert.deepEqual(addonsToDrop(have, opts({ removeSaved: new Set([12]) })), [12]);
});

test("switching menu drops add ons that do not apply to the new menu", () => {
  const have = [{ id: 13, addonId: 3 }, { id: 14, addonId: 2 }];
  assert.deepEqual(addonsToDrop(have, opts({ swapped: true })), [13]);
  assert.deepEqual(addonsToDrop(have, opts()), []);
});

test("Lepas ids from another order row are ignored", () => {
  const have = [{ id: 15, addonId: 2 }];
  assert.deepEqual(addonsToDrop(have, opts({ removeSaved: new Set([99]) })), []);
});
