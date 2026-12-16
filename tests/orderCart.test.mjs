import assert from "node:assert/strict";
import test from "node:test";
import { MAX_CART_LINES, MAX_RECIPE_QTY, saveCartRecipe } from "../src/lib/orderCart.ts";

const josjis = (qty = 1, addons = []) => ({ id: 1, qty, opts: ["No sugar"], addons });

test("changing a recipe moves one cup and leaves the other cups as ordered", () => {
  const original = [josjis(3)];
  const changed = josjis(1, [7]);
  assert.deepEqual(saveCartRecipe(original, changed, 0), {
    lines: [josjis(2), changed],
  });
  assert.deepEqual(original, [josjis(3)]);
  assert.deepEqual(saveCartRecipe(original, josjis(), 0), { lines: original });
});

test("changing a cup to an existing recipe joins it regardless of add-on order", () => {
  const original = [josjis(), josjis(2, [7, 9])];
  assert.deepEqual(saveCartRecipe(original, josjis(1, [9, 7]), 0), {
    lines: [josjis(3, [7, 9])],
  });
});

test("a recipe at its quantity limit keeps the original cup if the move fails", () => {
  const original = [josjis(2), josjis(MAX_RECIPE_QTY, [7])];
  const before = structuredClone(original);
  assert.match(saveCartRecipe(original, josjis(1, [7]), 0).error, /Maksimal 50 gelas/);
  assert.deepEqual(original, before);
});

test("a full cart can replace a single cup but cannot split into one more recipe", () => {
  const other = Array.from({ length: MAX_CART_LINES - 1 }, (_, id) => ({ ...josjis(), id: id + 2 }));
  const change = josjis(1, [7]);
  assert.match(saveCartRecipe([josjis(2), ...other], change, 0).error, /Maksimal 20 racikan/);
  assert.deepEqual(saveCartRecipe([josjis(), ...other], change, 0), { lines: [change, ...other] });
});
