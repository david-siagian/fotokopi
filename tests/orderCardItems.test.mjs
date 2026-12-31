import assert from "node:assert/strict";
import test from "node:test";
import { groupOrderCardItems, orderCardCupLabels } from "../src/lib/orderCardItems.ts";

const sale = (id, fields = {}) => ({
  id,
  itemName: "Es Kopi Josjis",
  variant: null,
  addons: [],
  qty: 1,
  readyAt: null,
  ...fields,
});

test("sums identical items and keeps each original row for the ready checklist", () => {
  const addons = [{ name: "Almond milk" }, { name: "Extra shot" }];
  const rows = [
    sale(1, { variant: " No sugar ", addons, qty: 2, readyAt: new Date() }),
    sale(2, { itemName: "Dirty Latte", qty: 2 }),
    sale(3, { variant: "No sugar", addons: [...addons].reverse() }),
  ];

  const [first, second] = groupOrderCardItems(rows);
  assert.equal(first.qty, 3);
  assert.equal(first.readyQty, 2);
  assert.deepEqual(first.rows.map((row) => row.id), [1, 3]);
  assert.equal(second.name, "Dirty Latte");
  assert.equal(second.qty, 2);
});

test("keeps menu, variant and add-on differences, including explicit standard variants", () => {
  const rows = [
    sale(1),
    sale(2, { variant: "Standar" }),
    sale(3, { variant: "No sugar" }),
    sale(4, { variant: "No sugar", addons: [{ name: "Almond milk" }] }),
    sale(5, { variant: " " }),
    sale(6, { itemName: "Americano" }),
  ];

  assert.deepEqual(
    groupOrderCardItems(rows).map((item) => [item.name, item.variant, item.addons, item.qty]),
    [
      ["Es Kopi Josjis", null, [], 2],
      ["Es Kopi Josjis", "Standar", [], 1],
      ["Es Kopi Josjis", "No sugar", [], 1],
      ["Es Kopi Josjis", "No sugar", ["Almond milk"], 1],
      ["Americano", null, [], 1],
    ],
  );
});

test("numbers individual cups and consecutive ranges within the same checklist", () => {
  assert.deepEqual(orderCardCupLabels([sale(1), sale(2)]), ["Gelas 1", "Gelas 2"]);
  assert.deepEqual(
    orderCardCupLabels([sale(1, { qty: 2 }), sale(2), sale(3, { qty: 3 })]),
    ["Gelas 1–2", "Gelas 3", "Gelas 4–6"],
  );
});
