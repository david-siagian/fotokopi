import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

// Izinkan file .ts di src/lib yang mengimpor modul relatif tanpa ekstensi (mis. "./format").
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (specifier.startsWith(".") && !specifier.endsWith(".ts")) {
        return nextResolve(`${specifier}.ts`, context);
      }
      throw err;
    }
  },
});

const { isIsoDate, shiftDate } = await import("../src/lib/format.ts");
const { dayState, orderState } = await import("../src/lib/orderHours.ts");
const { isPickupDate, lastPickupDate, pickupDay, pickupUrl, submittedPickupDate } = await import("../src/lib/pickupDates.ts");
const { defaultChoice, optionError, repriceEdit, startingPrice } = await import("../src/lib/menuOptions.ts");
const { planNewOrderLines } = await import("../src/lib/staffOrderLines.ts");

test("isIsoDate and shiftDate handle calendar edges accurately", () => {
  assert.equal(isIsoDate("2026-12-16"), true);
  assert.equal(isIsoDate("2026-02-29"), false);
  assert.equal(isIsoDate("2024-02-29"), true);
  assert.equal(isIsoDate("not-a-date"), false);
  assert.equal(shiftDate("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftDate("2026-03-01", -1), "2026-02-28");
});

test("pickup dates include H+30 in WIB and reject past or invalid submitted dates", () => {
  const today = "2026-12-16";
  assert.equal(lastPickupDate(today), "2027-01-15");
  for (const date of ["2026-12-16", "2026-12-26", "2027-01-15"]) assert.equal(isPickupDate(date, today), true);
  for (const date of ["2026-12-15", "2027-01-16", "2026-12-32", ""]) assert.equal(isPickupDate(date, today), false);
  assert.equal(pickupDay("2026-12-16", today), "today");
  assert.equal(pickupDay("2026-12-17", today), "tomorrow");
  assert.equal(pickupDay("2027-01-15", today), "scheduled");
  assert.equal(pickupUrl("2027-01-15", today), "/?date=2027-01-15");

  const form = new FormData();
  form.set("order_day", "today");
  assert.equal(submittedPickupDate(form, today), today);
  form.set("order_day", "tomorrow");
  assert.equal(submittedPickupDate(form, today), "2026-12-17");
  form.set("order_day", "scheduled");
  assert.equal(submittedPickupDate(form, today), null);
  form.set("order_date", "2027-01-15");
  assert.equal(submittedPickupDate(form, today), "2027-01-15");
  form.set("order_date", "2026-12-15");
  assert.equal(submittedPickupDate(form, today), null);
  form.set("order_date", "2027-01-16");
  assert.equal(submittedPickupDate(form, today), null);
});

test("orderState and dayState handle normal, overnight, and cutoff windows in WIB", () => {
  // 2026-12-16T02:30:00Z == 09:30 WIB
  const morningWib = new Date("2026-12-16T02:30:00Z");
  // 2026-12-16T15:30:00Z == 22:30 WIB
  const nightWib = new Date("2026-12-16T15:30:00Z");
  // 2026-12-15T18:30:00Z == 01:30 WIB
  const earlyWib = new Date("2026-12-15T18:30:00Z");

  const normalHours = { enabled: true, open: "06:00", close: "21:00" };
  assert.deepEqual(orderState(normalHours, morningWib), { open: true });
  assert.deepEqual(orderState(normalHours, nightWib), { open: false, reopenDay: "besok", reopenAt: "06:00" });
  assert.deepEqual(orderState(normalHours, earlyWib), { open: false, reopenDay: "hari ini", reopenAt: "06:00" });

  // Jendela lewat tengah malam (20:00–02:00 WIB)
  const overnight = { enabled: true, open: "20:00", close: "02:00" };
  assert.deepEqual(orderState(overnight, nightWib), { open: true });
  assert.deepEqual(orderState(overnight, earlyWib), { open: true });
  assert.deepEqual(orderState(overnight, morningWib), { open: false, reopenDay: "hari ini", reopenAt: "20:00" });

  // Hari ini mengikuti cutoff (10:00 WIB), tidak mengikuti jam buka umum
  assert.deepEqual(dayState("today", normalHours, "10:00", earlyWib), { open: true });
  assert.deepEqual(dayState("today", normalHours, "10:00", morningWib), { open: true });
  assert.equal(dayState("today", normalHours, "10:00", nightWib).open, false);
  assert.deepEqual(dayState("scheduled", normalHours, "08:00", morningWib), { open: true });
  assert.equal(dayState("scheduled", normalHours, null, nightWib).open, false);
  assert.deepEqual(dayState("today", normalHours, null, nightWib), { open: true });
});

test("menuOptions picks cheapest default, validates sold-out choices, and preserves base price on edit", () => {
  const beansGroup = {
    name: "Beans",
    choices: ["Premium", "House Blend"],
    extra: { Premium: 5000 },
    soldOut: ["Ethiopia"],
  };
  assert.equal(defaultChoice(beansGroup), "House Blend");
  assert.equal(startingPrice({ price: 20000, options: [beansGroup] }), 20000);
  assert.match(optionError({ name: "Latte", options: [beansGroup] }, ["Ethiopia"]) ?? "", /sedang habis/);
  assert.equal(optionError({ name: "Latte", options: [beansGroup] }, ["Ethiopia"], ["Ethiopia"]), null);

  // Edit varian yang sama tidak mengubah harga lama meskipun harga katalog sudah naik
  const oldRow = { menuItemId: 1, variant: "House Blend", itemPrice: 17000, optionExtra: 0 };
  const catalogItem = { id: 1, price: 20000, options: [beansGroup] };
  assert.equal(repriceEdit(oldRow, catalogItem, ["House Blend"]), null);
  assert.deepEqual(repriceEdit(oldRow, catalogItem, ["Premium"]), { itemPrice: 22000, optionExtra: 5000 });
});

test("staff order lines keep quantities, variants, and add-ons separate for the same menu", () => {
  const coffee = { id: 1, name: "Kopi", isActive: true, price: 18000, options: [{ name: "Beans", choices: ["Standar", "Premium"], extra: { Premium: 7000 } }] };
  const addons = [{ id: 2, name: "Extra shot", price: 4000 }];
  const menu = new Map([[coffee.id, coffee]]);
  const addonMap = new Map([[coffee.id, new Set([2])]]);
  const form = new FormData();
  form.set("item_new_1", "1");
  form.set("qty_new_1", "2");
  form.set("opt_new_1_0", "Standar");
  form.set("item_new_2", "1");
  form.set("qty_new_2", "1");
  form.set("opt_new_2_0", "Premium");
  form.append("addon_new_2", "2");

  const plan = planNewOrderLines(form, menu, addons, addonMap);
  assert.ok("lines" in plan);
  assert.deepEqual(plan.lines.map(({ qty, variant, itemPrice, addons }) => ({ qty, variant, itemPrice, addons })), [
    { qty: 2, variant: "Standar", itemPrice: 18000, addons: [] },
    { qty: 1, variant: "Premium", itemPrice: 25000, addons },
  ]);

  form.set("item_new_2", "");
  assert.match(planNewOrderLines(form, menu, addons, addonMap).error ?? "", /menu yang masih aktif/);
  form.set("item_new_2", "1");
  form.append("addon_new_1", "999");
  assert.match(planNewOrderLines(form, menu, addons, addonMap).error ?? "", /add-on untuk Kopi/);
});

test("qrisWithAmount embeds dynamic tag 54 with valid CRC and qrisSvg escapes aria-label", async (t) => {
  let qris;
  try {
    qris = await import("../src/lib/qris.ts");
  } catch (err) {
    if (err?.code === "ERR_MODULE_NOT_FOUND") {
      t.skip("uqr dependency not installed locally");
      return;
    }
    throw err;
  }
  const payload = qris.qrisWithAmount(qris.QRIS_STATIC, 25000);
  assert.ok(payload.includes("010212"), "should switch point of initiation to dynamic (12)");
  assert.ok(payload.includes("540525000"), "should include tag 54 with exact amount");
  const body = payload.slice(0, -4);
  assert.equal(payload.slice(-4), qris.crc16(body), "CRC-16 must match payload body");

  const svg = qris.qrisSvg(25000, 'QRIS "Kedai" <Test>');
  assert.ok(svg.includes('aria-label="QRIS &quot;Kedai&quot; &lt;Test&gt;"'), "SVG aria-label must be escaped");
});
