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
const labels = saleBeanLabels(["Blueberry Waves", "Machoffee"], [{ oldName: "Blueberry", name: "Blueberry Waves" }]);
const bean = (choice) => ({ groupId: "beans", group: "Beans", choice, price: 10000 });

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
