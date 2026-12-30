import assert from "node:assert/strict";

const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, TASK: task } = process.env;
assert.match(account ?? "", /^[a-f0-9]{32}$/);
assert.ok(token && ["inspect", "configure"].includes(task));
const id = "9c448dea-63dd-4fbf-87c3-590630eabfd7";
const endpoint = `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${id}`;
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
async function request(path = "", body) {
  const response = await fetch(endpoint + path, {
    headers,
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(20000),
  });
  const payload = await response.json();
  if (!response.ok || !payload.success) {
    const failures = (payload.errors ?? []).map(({ code, message }) => `${code}: ${message}`);
    throw new Error(`Permintaan D1 preview gagal (HTTP ${response.status}). ${failures.join("; ")}`);
  }
  return payload.result;
}
const db = await request();
assert.ok(db.uuid === id && db.name === "fotokopi-preview-db", "Target harus database preview.");

async function select(sql, values = []) {
  const [result] = await request("/query", { sql, params: values.map(String) });
  assert.ok(result?.success && Array.isArray(result.results));
  return result.results;
}

const expected = new Map([["dirty latte", 0], ["es kopi josjis", 10000]]);
const menus = await select("SELECT id,name,is_active,price FROM menu_items WHERE lower(trim(name)) IN (?,?) ORDER BY id", [...expected.keys()]);
assert.ok(menus.length === 2 && new Set(menus.map(menu => menu.name.trim().toLowerCase())).size === 2, "Kedua menu preview harus unik.");
const beans = await select("SELECT id,name,surcharge,is_available FROM beans WHERE lower(trim(name)) = ?", ["blueberry waves"]);
assert.ok(beans.length < 2, "Blueberry Waves harus unik.");
const bean = beans[0];
const existing = await select(`
  SELECT m.name AS menu, b.name AS beans, b.is_available AS tersedia
  FROM menu_beans mb JOIN menu_items m ON m.id=mb.menu_item_id JOIN beans b ON b.id=mb.bean_id
  WHERE m.id IN (?,?) ORDER BY m.name,b.name`, menus.map(menu => menu.id));
console.log(JSON.stringify({ menus, beans, existing }));
if (task === "inspect") process.exit(0);

assert.ok(menus.every(menu => menu.is_active), "Kedua menu harus aktif di preview.");
assert.ok(!bean || bean.is_available, "Blueberry Waves harus tersedia di preview.");
const duplicates = await select(`
  SELECT a.name FROM menu_addons ma JOIN addons a ON a.id=ma.addon_id
  WHERE ma.menu_item_id IN (?,?) AND a.is_active=1 AND lower(trim(a.name)) = ?
`, [...menus.map(menu => menu.id), "blueberry waves"]);
assert.equal(duplicates.length, 0, "Blueberry Waves masih dipakai sebagai add-on aktif.");

const applied = await request("/query", { batch: [
  {
    sql: `INSERT INTO beans (name,surcharge,is_available,sort_order)
      SELECT 'Blueberry Waves', 0, 1, COALESCE((SELECT max(sort_order) FROM beans),0)+1
      WHERE NOT EXISTS (SELECT 1 FROM beans WHERE lower(trim(name)) = 'blueberry waves')`,
  },
  {
    sql: `INSERT INTO menu_beans (menu_item_id, bean_id, surcharge)
      SELECT m.id, b.id, CASE WHEN m.id=CAST(? AS integer) THEN CAST(? AS integer) ELSE CAST(? AS integer) END
      FROM menu_items m CROSS JOIN beans b
      WHERE m.id IN (?,?) AND lower(trim(b.name))='blueberry waves' AND b.is_available=1
      ON CONFLICT (menu_item_id, bean_id) DO UPDATE SET surcharge=excluded.surcharge`,
    params: [menus[0].id, ...menus.map(menu => expected.get(menu.name.trim().toLowerCase())), ...menus.map(menu => menu.id)].map(String),
  },
  {
    sql: `INSERT INTO settings (key,value) VALUES ('menu_catalog_revision','1')
      ON CONFLICT(key) DO UPDATE SET value=CAST(CAST(value AS integer)+1 AS text)`,
  },
] });
assert.ok(applied.length === 3 && applied.every(row => row.success));
const saved = await select(`
  SELECT m.name AS menu, m.price AS harga_dasar, b.name AS beans, mb.surcharge AS tambahan
  FROM menu_beans mb JOIN menu_items m ON m.id=mb.menu_item_id JOIN beans b ON b.id=mb.bean_id
  WHERE m.id IN (?,?) AND lower(trim(b.name))='blueberry waves' ORDER BY m.name`, menus.map(menu => menu.id));
assert.equal(saved.length, 2);
for (const row of saved) assert.equal(row.tambahan, expected.get(row.menu.trim().toLowerCase()));
console.log("Harga Blueberry Waves pada dua menu preview terverifikasi " + JSON.stringify(saved));
