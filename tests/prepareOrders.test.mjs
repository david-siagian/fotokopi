import assert from "node:assert/strict";
import test from "node:test";
import { prepareOrders } from "../src/lib/prepareOrders.ts";

const sale = (fields = {}) => ({
  itemName: "Es Kopi Josjis",
  readyAt: null,
  variant: null,
  addons: [],
  qty: 1,
  total: 20_000,
  ...fields,
});

test("counts an ambiguous cup once and links it to the buyer's order card", () => {
  const reviewed = sale({
    variant: "Iced · Blueberry Waves",
    addons: [{ name: "blueberry  waves (untuk Americano & Es Kopi Josjis)" }],
    qty: 2,
  });
  const [menu] = prepareOrders([
    { buyerName: "Nadia", ids: [10, 11], rows: [sale({ readyAt: new Date() }), reviewed] },
    { buyerName: "Ayu", ids: [12], rows: [sale()] },
    { buyerName: "Bima", ids: [13], rows: [sale({ variant: "Iced · Blueberry Waves" })] },
  ]);

  assert.equal(menu.qty, 4);
  assert.equal(menu.reviewQty, 2);
  assert.deepEqual(menu.recipes, [
    { variant: null, addons: [], qty: 1 },
    { variant: "Iced · Blueberry Waves", addons: [], qty: 1 },
  ]);
  assert.deepEqual(menu.reviews, [{
    buyerName: "Nadia",
    orderId: 10,
    variant: reviewed.variant,
    addons: [reviewed.addons[0].name],
    qty: 2,
  }]);
});

test("keeps genuine add-ons with their recipe regardless of add-on order", () => {
  const addons = [{ name: "Blueberry Waves" }, { name: "Ekstra shot" }];
  const [menu] = prepareOrders([
    { buyerName: "Ayu", ids: [18], rows: [sale({ variant: "Iced", addons })] },
    { buyerName: "Bima", ids: [19], rows: [sale({ variant: "Iced", addons: [...addons].reverse() })] },
  ]);

  assert.equal(menu.reviewQty, 0);
  assert.deepEqual(menu.recipes, [{ variant: "Iced", addons: ["Blueberry Waves", "Ekstra shot"], qty: 2 }]);
});
