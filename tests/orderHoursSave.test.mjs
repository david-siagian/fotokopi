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

/** D1 tiruan di atas SQLite: batch berjalan sebagai satu transaksi. Menyimpan batas hari ini "23:59" selalu gagal. */
function fakeD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO settings VALUES ('order_hours_enabled', '1'), ('order_close', '21:00'), ('order_today_cutoff', '10:00'), ('order_today_cutoff_enabled', '1');
    CREATE TRIGGER gagal BEFORE INSERT ON settings WHEN NEW.key = 'order_today_cutoff' AND NEW.value = '23:59' BEGIN SELECT RAISE(ABORT, 'gagal'); END;
  `);
  const statement = (sql, params = []) => {
    const all = async () => ({ success: true, results: sqlite.prepare(sql).all(...params), meta: {} });
    return { bind: (...values) => statement(sql, values), all, run: all };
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
  const saved = () => Object.fromEntries(sqlite.prepare("SELECT key, value FROM settings").all().map((row) => [row.key, row.value]));
  return { db: drizzle(client), saved };
}

test("jam pemesanan: gagal menyimpan batas hari ini tidak mengubah batas besok", async () => {
  const { saveOrderHours } = await import("../src/db/queries.ts");
  const { db, saved } = fakeD1();
  const before = saved();
  await assert.rejects(saveOrderHours(db, { close: "18:00", enabled: false }, { time: "23:59", enabled: false }));
  assert.deepEqual(saved(), before);
});

test("jam pemesanan: batas besok dan hari ini tersimpan bersama", async () => {
  const { saveOrderHours } = await import("../src/db/queries.ts");
  const { db, saved } = fakeD1();
  await saveOrderHours(db, { close: "18:00", enabled: true }, { time: "09:30", enabled: false });
  assert.deepEqual(saved(), { order_hours_enabled: "1", order_close: "18:00", order_today_cutoff: "09:30", order_today_cutoff_enabled: "0" });
});
