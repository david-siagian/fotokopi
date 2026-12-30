import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { setTimeout } from "node:timers/promises";

const {
  CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account, DATABASE_ID: id,
  STAGING_DB, STAGING_WORKER, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT,
} = process.env;
assert.match(account ?? "", /^[a-f0-9]{32}$/);
assert.match(id ?? "", /^[a-f0-9-]{36}$/);
assert.ok(token && STAGING_DB === "fotokopi-staging-db" && STAGING_WORKER === "kedai-staging");
const base = "https://kedai-staging.fotokopi.workers.dev";
const endpoint = `https://api.cloudflare.com/client/v4/accounts/${account}/d1/database/${id}`;
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

async function request(path = "", body) {
  const response = await fetch(endpoint + path, {
    headers,
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    const errors = (data.errors ?? []).map(({ code, message }) => `${code}: ${message}`).join("; ");
    throw new Error(`D1 staging gagal (HTTP ${response.status}). ${errors}`);
  }
  return data.result;
}
const db = await request();
assert.ok(db.uuid === id && db.name === STAGING_DB, "Target harus database staging.");

const statement = (sql, values = []) => ({ sql, params: values.map(String) });
async function query(sql, values) {
  const [result] = await request("/query", statement(sql, values));
  assert.ok(result?.success && Array.isArray(result.results));
  return result.results;
}
if (process.argv[2] === "check-migrations") {
  const applied = new Set((await query("SELECT name FROM d1_migrations")).map((row) => row.name));
  const pending = readdirSync("migrations").filter((file) => file.endsWith(".sql") && !applied.has(file));
  assert.ok(pending.every(file => file === "0023_menu_bean_surcharge.sql"), "Ada migrasi staging di luar rilis ini.");
  console.log(pending.length ? "Migrasi harga Beans siap diterapkan." : "Migrasi harga Beans sudah ada.");
  process.exit(0);
}

assert.match(GITHUB_RUN_ID ?? "", /^\d+$/);
assert.match(GITHUB_RUN_ATTEMPT ?? "", /^\d+$/);
const prefix = `Uji harga Beans staging ${GITHUB_RUN_ID}.${GITHUB_RUN_ATTEMPT}`;
const buyer = (label) => `${prefix} ${label}`;
const name = "Blueberry Waves";
const menus = await query("SELECT id,name,price FROM menu_items WHERE is_active=1 AND name IN (?,?) ORDER BY name", ["Dirty Latte", "Es Kopi Josjis"]);
assert.deepEqual(menus.map(menu => menu.name), ["Dirty Latte", "Es Kopi Josjis"]);
const [dirty, josjis] = menus;
const beans = await query("SELECT id,is_available FROM beans WHERE name=?", [name]);
assert.ok(beans.length === 1 && beans[0].is_available, "Satu Blueberry Waves yang tersedia diperlukan.");
const [bean] = beans;
const duplicates = await query(`
  SELECT a.id FROM menu_addons ma JOIN addons a ON a.id=ma.addon_id
  WHERE ma.menu_item_id IN (?,?) AND a.is_active=1 AND lower(trim(a.name))=lower(?)
`, [dirty.id, josjis.id, name]);
assert.equal(duplicates.length, 0, "Blueberry Waves tidak boleh ditawarkan dua kali.");
const [subscriptions] = await query("SELECT count(*) AS total FROM push_subscriptions");
assert.equal(subscriptions.total, 0, "Checkout staging memerlukan staging tanpa penerima notifikasi.");

const applied = await request("/query", { batch: [
  statement("DELETE FROM menu_beans WHERE menu_item_id=? AND bean_id<>?", [dirty.id, bean.id]),
  statement(`INSERT INTO menu_beans (menu_item_id,bean_id,surcharge) VALUES (?, ?, 0), (?, ?, 10000)
    ON CONFLICT(menu_item_id,bean_id) DO UPDATE SET surcharge=excluded.surcharge`, [dirty.id, bean.id, josjis.id, bean.id]),
  statement(`INSERT INTO settings (key,value) VALUES ('menu_catalog_revision','1')
    ON CONFLICT(key) DO UPDATE SET value=CAST(CAST(value AS integer)+1 AS text)`),
] });
assert.ok(applied.length === 3 && applied.every(row => row.success));
console.log("Katalog staging memakai satu Blueberry Waves untuk Dirty Latte dan upgrade Rp10.000 untuk Josjis.");

async function freshCatalog() {
  for (let attempt = 0; attempt < 10; attempt++) {
    if (attempt) await setTimeout(3000);
    const url = new URL(base);
    url.searchParams.set("uji-harga-beans", `${GITHUB_RUN_ID}.${GITHUB_RUN_ATTEMPT}.${attempt}`);
    const home = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15000) });
    if (home.status !== 200) continue;
    const html = await home.text();
    const tag = html.match(/<script\b[^>]*id="catalog"[^>]*>([\s\S]*?)<\/script>/);
    if (!tag) continue;
    const data = JSON.parse(tag[1]);
    const dirtyGroup = data.menu.find(menu => menu.id === dirty.id)?.options.find(group => group.name === "Beans");
    const josjisGroup = data.menu.find(menu => menu.id === josjis.id)?.options.find(group => group.name === "Beans");
    if (dirtyGroup?.choices.length === 1 && dirtyGroup.choices[0] === name && !dirtyGroup.extra[name]
      && josjisGroup?.extra[name] === 10000) return data;
  }
  throw new Error("Katalog pelanggan belum menampilkan harga Beans yang baru.");
}
const catalog = await freshCatalog();
const date = Object.entries(catalog.pickup).find(([, slot]) => !slot.closed && (slot.remaining === null || slot.remaining >= 2))?.[0];
assert.ok(date, "Perlu satu tanggal staging dengan kuota dua gelas.");

function choose(menu, beanName) {
  const beansIndex = menu.options.findIndex(group => group.name === "Beans");
  assert.ok(beansIndex >= 0);
  const choices = menu.options.map((group, index) => {
    if (index === beansIndex) return beanName;
    return [...group.choices].sort((a,b) => (group.extra?.[a] ?? 0) - (group.extra?.[b] ?? 0))[0] ?? "";
  });
  return choices.map((choice,index) => {
    const requires = menu.options[index].requires;
    return !requires || choices[requires.index] === requires.choice ? choice : "";
  });
}

async function checkout(item, expectedExtra, menuLabel, label) {
  const menu = catalog.menu.find(entry => entry.id === item.id);
  assert.ok(menu, `${menuLabel} tersedia di halaman pelanggan.`);
  const group = menu.options.find(g => g.name === "Beans");
  assert.equal(group?.beanIds[name], bean.id);
  assert.equal(group.extra[name] ?? 0, expectedExtra);
  if (expectedExtra === 0) assert.deepEqual(group.choices, [name]);
  else {
    assert.ok(group.choices.includes(name));
    assert.ok(group.choices.some(choice => choice !== name && !group.extra[choice]));
  }
  const choices = choose(menu,name);
  const otherExtras = menu.options.reduce((sum, current, index) => sum + (current.name === "Beans" ? 0 : current.extra?.[choices[index]] ?? 0), 0);
  const total = item.price + expectedExtra + otherExtras;
  const form = new URLSearchParams({
    buyer_name: buyer(label), order_date: date, item_0: String(menu.id),
    qty_0: "1", quoted_total: String(total),
  });
  choices.forEach((choice,i) => form.set(`opt_0_${i}`, choice));
  const response = await fetch(`${base}/?tanggal=${date}`, {
    method: "POST", headers: { origin: base }, body: form, redirect: "manual", signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, 302);
  const flashCookie = response.headers.getSetCookie().find(value => value.startsWith("fk_flash="));
  assert.ok(flashCookie);
  const flash = JSON.parse(decodeURIComponent(flashCookie.split(";")[0].slice("fk_flash=".length)));
  assert.equal(flash.type, "success", flash.message);
  assert.equal(flash.amount, total);
  const entries = await query(`
    SELECT menu_item_id,item_price,option_extra,option_price_details FROM sales WHERE buyer_name=?
  `, [buyer(label)]);
  assert.equal(entries.length, 1);
  const [saved] = entries;
  assert.equal(saved.menu_item_id, menu.id);
  assert.equal(saved.item_price,total);
  assert.equal(saved.option_extra, expectedExtra + otherExtras);
  const selected = JSON.parse(saved.option_price_details).find(entry => entry.group === "Beans");
  assert.deepEqual([selected.choice,selected.beanId,selected.price],[name,bean.id,expectedExtra]);
  console.log(`Checkout ${menuLabel}: Blueberry Waves, tambahan beans Rp${expectedExtra}, total Rp${total}.`);
}

try {
  await checkout(dirty, 0, "Dirty Latte", "dirty");
  await checkout(josjis, 10000, "Es Kopi Josjis", "josjis");
} finally {
  const names = [buyer("dirty"),buyer("josjis")];
  await query("DELETE FROM sales WHERE buyer_name IN (?,?)", names);
  const [remaining] = await query("SELECT count(*) AS total FROM sales WHERE buyer_name IN (?,?)", names);
  assert.equal(remaining.total, 0);
  console.log("Kedua pesanan uji staging sudah dibersihkan.");
}
