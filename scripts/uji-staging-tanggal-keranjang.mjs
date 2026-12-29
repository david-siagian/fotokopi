import assert from "node:assert/strict";

const base = "https://kedai-staging.fotokopi.workers.dev";
const { CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, DATABASE_ID, STAGING_DB, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT } = process.env;
assert.equal(STAGING_DB, "fotokopi-staging-db");
assert.match(DATABASE_ID ?? "", /^[a-f0-9-]{36}$/);
assert.match(GITHUB_RUN_ID ?? "", /^\d+$/);
assert.match(GITHUB_RUN_ATTEMPT ?? "", /^\d+$/);
const dbUrl = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/d1/database/${DATABASE_ID}`;
const auth = { Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}` };
const metadata = await fetch(dbUrl, { headers: auth, signal: AbortSignal.timeout(20000) });
const db = (await metadata.json()).result;
assert.ok(metadata.ok && db?.uuid === DATABASE_ID && db?.name === STAGING_DB, "Database harus staging.");

async function query(sql, params = []) {
  const response = await fetch(`${dbUrl}/query`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ sql, params }),
    signal: AbortSignal.timeout(20000),
  });
  const payload = await response.json();
  if (!response.ok || !payload.success || !payload.result?.[0]?.success) {
    throw new Error(`Kueri staging gagal (HTTP ${response.status}).`);
  }
  return payload.result[0].results ?? [];
}

const prefix = `Uji staging keranjang ${GITHUB_RUN_ID}.${GITHUB_RUN_ATTEMPT}`;
const buyer = (label) => `${prefix} ${label}`;
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", dateStyle: "short" }).format(new Date());
assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
const date = (offset) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
const [origin, closed, full, low, available] = [2, 3, 4, 5, 6].map(date);
const dates = [origin, closed, full, low, available];
const pickupKey = (day) => `order_date_override:${day}`;
const checkRows = (label) => query(
  "SELECT sale_date, menu_item_id, qty, variant, item_price FROM sales WHERE buyer_name = ? ORDER BY id",
  [buyer(label)],
);
const getSetting = async (key) => (await query("SELECT value FROM settings WHERE key = ?", [key]))[0]?.value;
const touched = new Map();
async function setTemporary(key, value) {
  const previous = await getSetting(key);
  if (previous === value) return;
  const original = touched.has(key) ? touched.get(key).previous : previous;
  touched.set(key, { previous: original, value });
  await query("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, value]);
}

async function catalog(day, flash) {
  const response = await fetch(`${base}/?tanggal=${day}`, {
    headers: flash ? { cookie: flash } : undefined,
    redirect: "manual",
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, 200, "Halaman pelanggan staging bisa dibuka.");
  const html = await response.text();
  assert.ok(html.includes("cart-date-message") && html.includes("Tanggal pengambilan"), "Form ganti tanggal sudah aktif.");
  const segment = html.match(/<script\b[^>]*id="catalog"[^>]*>([\s\S]*?)<\/script>/);
  assert.ok(segment, "Katalog pelanggan tersedia.");
  return JSON.parse(segment[1]);
}

const original = await catalog(origin);
const item = original.menu.find((entry) => entry.name === "Es Kopi Josjis");
assert.ok(item?.options.some((group) => group.choices.includes("No Sugar") && group.choices.includes("Less Sugar")), "Josjis dengan dua pilihan gula tersedia.");
assert.ok(item.options.every((group) => group.choices.length > 0 && !group.requires), "Semua pilihan uji Josjis dapat dipesan.");
const recipes = [["No Sugar", 2], ["Less Sugar", 1]].map(([sugar, qty]) => {
  const options = item.options.map((group) => group.choices.includes(sugar) ? sugar : group.choices[0]);
  const price = item.options.reduce((total, group, i) => total + (group.extra?.[options[i]] ?? 0), item.price);
  return { options, qty, price };
});

async function submit(day, label) {
  const form = new URLSearchParams({
    order_date: day,
    buyer_name: buyer(label),
    quoted_total: String(recipes.reduce((sum, line) => sum + line.qty * line.price, 0)),
  });
  recipes.forEach((line, i) => {
    form.set(`item_${i}`, String(item.id));
    form.set(`qty_${i}`, String(line.qty));
    line.options.forEach((choice, j) => form.set(`opt_${i}_${j}`, choice));
  });
  const result = await fetch(`${base}/?tanggal=${origin}`, {
    method: "POST",
    headers: { origin: base },
    body: form,
    redirect: "manual",
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(result.status, 302, "Checkout mengarahkan kembali ke halaman pesan.");
  assert.equal(result.headers.get("location"), `/?tanggal=${day}`, "Checkout memakai tanggal baru.");
  const cookie = result.headers.getSetCookie().find((value) => value.startsWith("fk_flash="))?.split(";")[0];
  assert.ok(cookie, "Checkout memberi pesan hasil.");
  return { cookie, flash: JSON.parse(decodeURIComponent(cookie.slice("fk_flash=".length))) };
}

async function reject(day, label, message) {
  const { cookie, flash } = await submit(day, label);
  assert.equal(flash.type, "error");
  assert.equal(flash.pickupError, true);
  assert.match(flash.message, message);
  assert.deepEqual(await checkRows(label), [], "Checkout yang ditolak tidak membuat pesanan.");
  assert.equal((await catalog(day, cookie)).pickupError, flash.message, "Pesan checkout kembali ke keranjang.");
  console.log(`Checkout ${label} ditolak. Pesannya tampil di keranjang dan tidak ada transaksi tersimpan.`);
}

const [{ total }] = await query("SELECT count(*) AS total FROM push_subscriptions");
assert.equal(total, 0, "Uji checkout memerlukan staging tanpa penerima notifikasi.");
const counts = await query(
  "SELECT sale_date, sum(qty) AS cups FROM sales WHERE sale_date IN (?, ?, ?, ?, ?) AND cancelled_at IS NULL GROUP BY sale_date",
  dates,
);
const existing = Object.fromEntries(counts.map((row) => [row.sale_date, row.cups]));
const cap = Math.max(6, ...Object.values(existing).map((count) => count + 4));
assert.ok(cap <= 9999);
async function addFiller(day, remaining) {
  await query("INSERT INTO sales (buyer_name, item_name, item_price, qty, sale_date) VALUES (?, ?, ?, ?, ?)",
    [buyer(`fixture ${day}`), "Fixture kuota staging", 1000, cap - (existing[day] ?? 0) - remaining, day]);
}

try {
  await setTemporary("order_limit", String(cap));
  for (const day of dates) await setTemporary(pickupKey(day), "open");
  const before = await catalog(origin);
  for (const day of dates) {
    assert.equal(before.pickup[day].closed, null);
    assert.ok(before.pickup[day].remaining >= 3);
  }

  await setTemporary(pickupKey(closed), "closed");
  await addFiller(full, 0);
  await addFiller(low, 1);
  const updated = await catalog(origin);
  assert.match(updated.pickup[closed].closed, /Toko tutup/);
  assert.equal(updated.pickup[full].remaining, 0);
  assert.equal(updated.pickup[low].remaining, 1);
  console.log("Katalog staging membedakan tanggal tutup, penuh, dan sisa satu gelas.");

  await reject(closed, "tutup", /Toko tutup/);
  await reject(full, "penuh", /sudah penuh/);
  await reject(low, "kuota kurang", /Tersisa 1 gelas/);

  const { flash } = await submit(available, "pindah");
  assert.equal(flash.type, "success", flash.type === "error" ? flash.message : undefined);
  assert.deepEqual(await checkRows("pindah"), recipes.map((line) => ({
    sale_date: available,
    menu_item_id: item.id,
    qty: line.qty,
    variant: line.options.filter(Boolean).join(" · "),
    item_price: line.price,
  })));
  console.log("Checkout pada tanggal baru menyimpan kedua racikan, jumlah masing-masing, dan harga yang tepat.");
} finally {
  const cleanup = await Promise.allSettled([
    (async () => {
      await query("DELETE FROM sales WHERE buyer_name LIKE ?", [`${prefix} %`]);
      const [remaining] = await query("SELECT count(*) AS total FROM sales WHERE buyer_name LIKE ?", [`${prefix} %`]);
      assert.equal(remaining.total, 0);
    })(),
    ...[...touched].map(async ([key, { previous, value }]) => {
      if (previous === undefined) await query("DELETE FROM settings WHERE key = ? AND value = ?", [key, value]);
      else await query("UPDATE settings SET value = ? WHERE key = ? AND value = ?", [previous, key, value]);
      assert.equal(await getSetting(key), previous, `Pengaturan perlu diperiksa: ${key}`);
    }),
  ]);
  cleanup.forEach((result) => { if (result.status === "rejected") console.error(result.reason); });
  assert.ok(cleanup.every((result) => result.status === "fulfilled"), "Pembersihan perlu diperiksa.");
  console.log("Semua pesanan uji dibersihkan dan pengaturan semula diverifikasi.");
}
