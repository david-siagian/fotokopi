import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { registerHooks } from "node:module";
import { drizzle } from "drizzle-orm/d1";

// Izinkan file .ts yang mengimpor modul relatif tanpa ekstensi (mis. "./schema").
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (specifier.startsWith(".") && !specifier.endsWith(".ts")) return nextResolve(`${specifier}.ts`, context);
      throw err;
    }
  },
});

/** D1 tiruan di atas SQLite: batch berjalan sebagai satu transaksi, maksimal 100 parameter per perintah. */
function fakeD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE menu_items (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, recipe_notes TEXT);
    CREATE TABLE recipe_items (id INTEGER PRIMARY KEY AUTOINCREMENT, menu_item_id INTEGER NOT NULL, name TEXT NOT NULL, qty REAL NOT NULL, unit TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE trial_recipes (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT, notes TEXT, result TEXT, created_at INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE trial_items (id INTEGER PRIMARY KEY AUTOINCREMENT, trial_id INTEGER NOT NULL, name TEXT NOT NULL, qty REAL NOT NULL, unit TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0);
    CREATE TRIGGER gagal_resep BEFORE INSERT ON recipe_items WHEN NEW.name = 'GAGAL' BEGIN SELECT RAISE(ABORT, 'gagal'); END;
    CREATE TRIGGER gagal_coba BEFORE INSERT ON trial_items WHEN NEW.name = 'GAGAL' BEGIN SELECT RAISE(ABORT, 'gagal'); END;
    INSERT INTO menu_items (id, name, recipe_notes) VALUES (1, 'Latte', 'catatan lama'), (2, 'Mocha', NULL);
    INSERT INTO recipe_items (menu_item_id, name, qty, unit) VALUES (1, 'Susu', 150, 'ml'), (2, 'Cokelat', 20, 'gram');
    INSERT INTO trial_recipes (id, name) VALUES (7, 'Pandan');
    INSERT INTO trial_items (trial_id, name, qty, unit) VALUES (7, 'Sirup', 10, 'ml');
  `);
  const statement = (sql, params = []) => {
    const all = async () => {
      if (params.length > 100) throw new Error("too many SQL variables");
      return { success: true, results: sqlite.prepare(sql).all(...params), meta: {} };
    };
    return { bind: (...values) => statement(sql, values), all, run: all, raw: async () => (await all()).results.map(Object.values) };
  };
  const client = {
    prepare: (sql) => statement(sql),
    async batch(list) {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const item of list) results.push(await item.all());
        sqlite.exec("COMMIT");
        return results;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    },
  };
  const rows = (sql) => sqlite.prepare(sql).all().map((row) => ({ ...row }));
  return { db: drizzle(client), rows };
}

const bahan = (name, qty = 1, unit = "gram") => ({ name, qty, unit });

test("resep: bahan lama tetap ada bila bahan baru gagal disimpan", async () => {
  const { saveRecipe } = await import("../src/db/recipes.ts");
  const { db, rows } = fakeD1();
  await assert.rejects(saveRecipe(db, 1, "catatan baru", [bahan("Espresso"), bahan("GAGAL")]));
  assert.deepEqual(rows("SELECT name FROM recipe_items WHERE menu_item_id = 1"), [{ name: "Susu" }]);
  assert.deepEqual(rows("SELECT recipe_notes FROM menu_items WHERE id = 1"), [{ recipe_notes: "catatan lama" }]);
});

test("resep: bahan diganti sesuai urutan, menu lain tidak tersentuh, dan bisa dikosongkan", async () => {
  const { saveRecipe } = await import("../src/db/recipes.ts");
  const { db, rows } = fakeD1();
  const banyak = Array.from({ length: 45 }, (_, i) => bahan(`Bahan ${i}`, i + 1));
  await saveRecipe(db, 1, "catatan baru", banyak);
  assert.deepEqual(rows("SELECT name, qty, unit, sort_order FROM recipe_items WHERE menu_item_id = 1 ORDER BY sort_order"),
    banyak.map((b, i) => ({ ...b, sort_order: i })));
  assert.deepEqual(rows("SELECT recipe_notes FROM menu_items WHERE id = 1"), [{ recipe_notes: "catatan baru" }]);
  await saveRecipe(db, 1, null, []);
  assert.deepEqual(rows("SELECT name FROM recipe_items"), [{ name: "Cokelat" }]);
});

test("coba-coba: ubah yang gagal tidak menghapus bahan, dan baru yang gagal tidak meninggalkan sisa", async () => {
  const { saveTrial } = await import("../src/db/recipes.ts");
  const { db, rows } = fakeD1();
  const values = { name: "Pandan baru", description: null, notes: null, result: null };
  await assert.rejects(saveTrial(db, 7, values, [bahan("GAGAL")]));
  await assert.rejects(saveTrial(db, 0, values, [bahan("GAGAL")]));
  assert.deepEqual(rows("SELECT id, name FROM trial_recipes"), [{ id: 7, name: "Pandan" }]);
  assert.deepEqual(rows("SELECT trial_id, name FROM trial_items"), [{ trial_id: 7, name: "Sirup" }]);
});

test("coba-coba: baru dan ubah menyimpan bahan ke coba-coba yang benar", async () => {
  const { saveTrial } = await import("../src/db/recipes.ts");
  const { db, rows } = fakeD1();
  const values = { name: "Kelapa", description: "segar", notes: null, result: null };
  await saveTrial(db, 0, values, Array.from({ length: 25 }, (_, i) => bahan(`B${i}`)));
  assert.deepEqual(rows("SELECT id, name, description FROM trial_recipes WHERE id <> 7"), [{ id: 8, name: "Kelapa", description: "segar" }]);
  assert.deepEqual(rows("SELECT count(*) AS n FROM trial_items WHERE trial_id = 8"), [{ n: 25 }]);
  await saveTrial(db, 7, { ...values, name: "Pandan 2" }, [bahan("Santan")]);
  assert.deepEqual(rows("SELECT name FROM trial_recipes WHERE id = 7"), [{ name: "Pandan 2" }]);
  assert.deepEqual(rows("SELECT name FROM trial_items WHERE trial_id = 7"), [{ name: "Santan" }]);
  assert.deepEqual(rows("SELECT count(*) AS n FROM trial_items WHERE trial_id = 8"), [{ n: 25 }]);
});
