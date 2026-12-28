import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (specifier.startsWith(".") && !specifier.endsWith(".ts")) return nextResolve(`${specifier}.ts`, context);
      throw error;
    }
  },
});

const { saleBeanLabels } = await import("../src/lib/saleBeanLabels.ts");
const labels = saleBeanLabels([{ id: 7, name: "Blueberry Waves" }, { id: 8, name: "Machoffee" }],
  [{ oldName: "Blueberry", name: "Blueberry Waves" }]);
const bean = (choice, beanId) => ({ groupId: "beans", group: "Beans", choice, price: 10000, ...(beanId ? { beanId } : {}) });

test("Penjualan changes the bean label without rewriting the recorded name or price", () => {
  const sale = { variant: "No Sugar · Blueberry", optionPriceDetails: [bean("Blueberry")], itemPrice: 30000 };
  const original = structuredClone(sale);
  assert.equal(labels.variant(sale), "No Sugar · Blueberry Waves");
  assert.deepEqual(sale, original);
  const syrup = { groupId: "local:syrup", group: "Syrup", choice: "Blueberry", price: 0 };
  assert.equal(labels.variant({ variant: "Blueberry", optionPriceDetails: [syrup] }), "Blueberry");
  assert.equal(labels.variant({ variant: "Blueberry · Blueberry", optionPriceDetails: [syrup, bean("Blueberry")] }), "Blueberry · Blueberry Waves");
  assert.equal(labels.variant({ variant: "Blueberry Cupcakes", optionPriceDetails: null }), "Blueberry Cupcakes");
  assert.equal(labels.variant({ variant: "Machoffee · Blueberry", optionPriceDetails: null }), "Machoffee · Blueberry");
});

test("Rekap totals cups for former and current bean names across different recipes", () => {
  const rows = [
    { variant: "Blueberry", optionPriceDetails: null, qty: 2 },
    { variant: "Less Sugar · Blueberry waves", optionPriceDetails: [bean("Blueberry waves")], qty: 3 },
    { variant: "Machoffee", optionPriceDetails: [bean("Machoffee")], qty: 1 },
    { variant: "No Sugar", optionPriceDetails: null, qty: 4 },
  ];
  assert.deepEqual(labels.count(rows), [{ name: "Blueberry Waves", qty: 5 }, { name: "Machoffee", qty: 1 }]);
});

test("Rekap groups stable IDs across successive renames and keeps distinct beans apart", () => {
  const report = saleBeanLabels([{ id: 7, name: "Waves" }, { id: 8, name: "Blueberry Cupcakes" }],
    [{ oldName: "Blueberry", name: "Blueberry Waves", beanId: 7 }]);
  const old = { variant: "Blueberry", optionPriceDetails: null, qty: 2 };
  const waves = { variant: "Blueberry Waves", optionPriceDetails: [bean("Blueberry Waves", 7)], qty: 3 };
  const cupcake = { variant: "Blueberry Cupcakes", optionPriceDetails: [bean("Blueberry Cupcakes", 8)], qty: 1 };
  assert.equal(report.variant(old), "Waves");
  assert.equal(report.variant(waves), "Waves");
  assert.equal(report.variant(cupcake), "Blueberry Cupcakes");
  assert.deepEqual(report.count([old, waves, cupcake]), [{ name: "Waves", qty: 5 }, { name: "Blueberry Cupcakes", qty: 1 }]);
  const deleted = { variant: "Blueberry Cupcakes", optionPriceDetails: [bean("Blueberry Cupcakes", 9)], qty: 4 };
  assert.deepEqual(report.count([cupcake, deleted]), [{ name: "Blueberry Cupcakes", qty: 4 }, { name: "Blueberry Cupcakes", qty: 1 }]);
});

test("confirmed Cupcakes merge groups named and ID-based histories without changing their snapshots", () => {
  const aliases = [
    { oldName: "Blueberry", name: "Blueberry Waves", beanId: 7 },
    { oldName: "Blueberry Cupcakes", name: "Blueberry Waves", mergeSourceId: 8 },
  ];
  const report = saleBeanLabels([{ id: 7, name: "Blueberry Waves" }, { id: 8, name: "Cupcakes edisi lama" }], aliases);
  const rows = [
    { variant: "Blueberry", optionPriceDetails: null, qty: 2 },
    { variant: "Blueberry Cupcakes", optionPriceDetails: null, qty: 1 },
    { variant: "Blueberry Waves", optionPriceDetails: [bean("Blueberry Waves", 7)], qty: 3 },
    { variant: "Cupcakes edisi lama", optionPriceDetails: [bean("Cupcakes edisi lama", 8)], qty: 4, itemPrice: 26000 },
  ];
  const original = structuredClone(rows);
  assert.deepEqual(report.count(rows), [{ name: "Blueberry Waves", qty: 10 }]);
  assert.equal(report.variant(rows[3]), "Blueberry Waves");
  assert.deepEqual(rows, original);

  const withOnlyCupcakes = saleBeanLabels([{ id: 8, name: "Blueberry Cupcakes" }], [
    { oldName: "Blueberry", name: "Blueberry Waves" },
    { oldName: "Blueberry Cupcakes", name: "Blueberry Waves", mergeSourceId: null },
  ]);
  assert.deepEqual(withOnlyCupcakes.count([rows[0], rows[1], rows[3]]), [{ name: "Blueberry Waves", qty: 7 }]);
});

test("new sales snapshot the beans ID and editing another option preserves the old bean name and price", async () => {
  const { newSalePrice, repriceEdit } = await import("../src/lib/menuOptions.ts");
  const options = [
    { groupId: "beans", name: "Beans", choices: ["Blueberry"], extra: { Blueberry: 10000 }, beanIds: { Blueberry: 7 } },
    { groupId: "shot", name: "Espresso", choices: ["Normal Shot", "+1 Shot"], extra: { "+1 Shot": 7000 } },
  ];
  const before = { id: 1, price: 20000, options };
  const recorded = newSalePrice(before, ["Blueberry", "Normal Shot"]);
  assert.deepEqual(recorded.optionPriceDetails[0], bean("Blueberry", 7));
  const item = { ...before, options: [
    { ...options[0], choices: ["Blueberry Waves"], extra: { "Blueberry Waves": 12000 }, beanIds: { "Blueberry Waves": 7 } },
    options[1],
  ] };
  const sale = { ...recorded, menuItemId: 1, variant: "Blueberry · Normal Shot" };
  for (const choice of ["Blueberry", "Blueberry Waves"]) {
    const edited = repriceEdit(sale, item, [choice, "+1 Shot"]);
    assert.equal(edited.itemPrice, 37000);
    assert.deepEqual(edited.optionPriceDetails[0], bean("Blueberry", 7));
  }
  assert.equal(repriceEdit(sale, item, ["Blueberry", "Normal Shot"]), null);
});
