import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { drizzle } from "drizzle-orm/d1";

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

const { getActiveMenu, getOrderSubmitContext } = await import("../src/db/queries.ts");
const { newSalePrice, repriceEdit, startingPrice } = await import("../src/lib/menuOptions.ts");
const migration = readFileSync(new URL("../migrations/0023_menu_bean_surcharge.sql", import.meta.url), "utf8");

test("harga Beans per menu berlaku untuk katalog pelanggan, staf, dan checkout dengan satu ID beans", async () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    sqlite.exec(`
      CREATE TABLE menu_items (
        id integer primary key, name text, description text, price integer, options text,
        serving_mode text, is_active integer, sort_order integer, recipe_notes text
      );
      CREATE TABLE beans (id integer primary key, name text, surcharge integer, is_available integer, sort_order integer);
      CREATE TABLE menu_beans (menu_item_id integer, bean_id integer, PRIMARY KEY (menu_item_id, bean_id));
      CREATE TABLE menu_addons (menu_item_id integer, addon_id integer);
      CREATE TABLE addons (id integer, name text, price integer, is_active integer);
      CREATE TABLE settings (key text, value text);
      CREATE TABLE sales (sale_date text, qty integer, cancelled_at integer);
      INSERT INTO menu_items VALUES
        (1, 'Dirty Latte', NULL, 25000, '[]', NULL, 1, 1, NULL),
        (2, 'Es Kopi Josjis', NULL, 20000, '[]', NULL, 1, 2, NULL),
        (3, 'Menu lama', NULL, 15000, '[]', NULL, 1, 3, NULL);
      INSERT INTO beans VALUES (10, 'Blueberry Waves', 5000, 1, 2), (11, 'Beans standar', 0, 1, 1);
      INSERT INTO menu_beans VALUES (1, 10), (2, 10), (2, 11), (3, 10);
    `);
    sqlite.exec(migration);
    sqlite.exec("UPDATE menu_beans SET surcharge = 0 WHERE menu_item_id = 1 AND bean_id = 10");
    sqlite.exec("UPDATE menu_beans SET surcharge = 10000 WHERE menu_item_id = 2 AND bean_id = 10");

    const statement = (sql, values = []) => ({
      bind: (...params) => statement(sql, params),
      async all() {
        return { success: true, results: sqlite.prepare(sql).all(...values), meta: {} };
      },
    });
    const db = drizzle({
      prepare: (sql) => statement(sql),
      batch: (statements) => Promise.all(statements.map((stmt) => stmt.all())),
    });
    const choice = ["Blueberry Waves"];
    for (const menu of [await getActiveMenu(db, "public"), await getActiveMenu(db, "staff"), (await getOrderSubmitContext(db, "2026-12-30")).menu]) {
      assert.deepEqual(menu.map((item) => startingPrice(item)), [25000, 20000, 20000]);
      const prices = menu.map((item) => newSalePrice(item, choice));
      assert.deepEqual(prices.map((price) => price.optionExtra), [0, 10000, 5000]);
      assert.deepEqual(prices.map((price) => price.optionPriceDetails[0].beanId), [10, 10, 10]);
      const historical = {
        ...prices[1],
        menuItemId: 2,
        variant: "Blueberry Waves",
        itemPrice: 27000,
        optionExtra: 7000,
        optionPriceDetails: prices[1].optionPriceDetails.map((option) => ({ ...option, price: 7000 })),
      };
      assert.equal(repriceEdit(historical, menu[1], choice), null);
    }
    sqlite.exec("UPDATE beans SET is_available = 0 WHERE id=10");
    assert.deepEqual((await getActiveMenu(db, "public"))[0].options[0].choices, []);
    assert.deepEqual((await getActiveMenu(db, "staff"))[0].options[0].choices, choice);
  } finally {
    sqlite.close();
  }
});
