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
const { ALL_DAYS, dateState, dayState, orderCapacityMessage, orderDateLabel, orderState, resolveOrderDate } = await import("../src/lib/orderHours.ts");
const { HOLIDAYS, HOLIDAYS_COVER_UNTIL, holidayOn } = await import("../src/lib/holidays.ts");
const { defaultChoice, editedSaleVariant, editedVariant, hasSubmittedOptionFields, optionError, repriceEdit, savedVariantChoices, startingPrice } = await import("../src/lib/menuOptions.ts");
const { readVariantsForMenu } = await import("../src/lib/menuVariantAssignments.ts");
const { seedSharedVariants } = await import("../src/lib/sharedVariants.ts");
const { matchesMenuName, menuListUrl, menuVariantUrl } = await import("../src/lib/menuSearch.ts");
const { servingModeFor } = await import("../src/lib/menuServing.ts");

test("Penyajian reads existing Hot and Iced choices while leaving ambiguous menus unassigned", () => {
  const old = (choices) => ({ options: [{ name: "Suhu", choices }] });
  assert.equal(servingModeFor(old(["Panas", "Iced"])), "both");
  assert.equal(servingModeFor(old(["Hot"])), "hot");
  assert.equal(servingModeFor(old(["Dingin"])), "cold");
  assert.equal(servingModeFor(old(["Iced", "Dingin"])), undefined);
  assert.equal(servingModeFor(old(["Hot bisa iced bisa"])), undefined);
  assert.equal(servingModeFor({ name: "Kopi Es", options: [] }), undefined);
  assert.equal(servingModeFor({ ...old(["Panas", "Iced"]), servingMode: "hot" }), "hot");
});

test("Ice Level follows Penyajian without changing stored Ice Level choices or legacy serving charges", async () => {
  const { sharedOptions, preserveSharedSources } = await import("../src/lib/sharedVariants.ts");
  const { optionError, startingPrice } = await import("../src/lib/menuOptions.ts");
  const oldServing = { groupId: "local:serving", name: "Suhu", choices: ["Hot", "Dingin"], extra: { Dingin: 2000 } };
  const menu = { id: 41, name: "Minuman Uji", options: [oldServing] };
  const config = seedSharedVariants([menu]);
  config.menus[41] = { ice: { enabled: true, choices: [0, 2], iceMode: "direct" } };

  const both = sharedOptions({ ...menu, servingMode: "both" }, config);
  assert.deepEqual(both[1].requires, { index: 0, choice: "Dingin" });
  assert.equal(optionError({ ...menu, options: both }, ["Hot", ""]), null);
  assert.match(optionError({ ...menu, options: both }, ["Dingin", ""]), /Pilih ice level/);
  const cold = sharedOptions({ ...menu, servingMode: "cold" }, config);
  assert.deepEqual(cold[0].choices, ["Dingin"]);
  assert.equal(cold[0].groupId, oldServing.groupId);
  assert.equal(cold[1].requires, undefined);
  assert.equal(startingPrice({ price: 15000, options: cold }), 17000);
  const hotMenu = { ...menu, servingMode: "hot" };
  const hot = sharedOptions(hotMenu, config);
  assert.deepEqual(hot[0].choices, ["Hot"]);
  assert.equal(hot[1], undefined);
  const form = new FormData();
  form.set("menu_id", "41");
  const result = readVariantsForMenu(form, hotMenu, config, config);
  assert.equal(result.changed, false);
  assert.deepEqual(result.config.menus[41].ice.choices, [0, 2]);
  assert.deepEqual(preserveSharedSources(menu, [], config), [oldServing]);

  const noLegacy = { ...menu, options: [] };
  assert.deepEqual(sharedOptions({ ...noLegacy, servingMode: "both" }, config)[1].choices, ["Hot", "Iced"]);
  assert.deepEqual(sharedOptions({ ...noLegacy, servingMode: "both" }, config)[0].requires, { index: 1, choice: "Iced" });
  assert.equal(sharedOptions({ ...noLegacy, servingMode: "cold" }, config)[0].requires, undefined);
  const legacyIce = { ...noLegacy, options: [{ name: "Ice Level", choices: ["No Ice"] }] };
  assert.deepEqual(sharedOptions({ ...legacyIce, servingMode: "hot" }), []);
  assert.deepEqual(sharedOptions({ ...legacyIce, servingMode: "both" })[0].requires, { index: 1, choice: "Iced" });
});

test("menu search finds multiple matches and carries the query through variant navigation", () => {
  const names = ["Es Kopi Josjis", "Dirty Latte", "Matcha Latte", "Filter (V60)"];
  assert.deepEqual(names.filter((name) => matchesMenuName(name, " LATTE ")), ["Dirty Latte", "Matcha Latte"]);
  assert.deepEqual(names.filter((name) => matchesMenuName(name, "V60")), ["Filter (V60)"]);
  assert.equal(names.some((name) => matchesMenuName(name, "mocha")), false);
  assert.equal(menuVariantUrl(3, "Iced & Hot"), "/dashboard/varian?menu=3&q=Iced+%26+Hot");
  assert.equal(menuListUrl("Iced & Hot"), "/dashboard/menu?q=Iced+%26+Hot");
});

test("editing all variants for one of four menus preserves the other menu assignments and shared prices", () => {
  const menus = [
    { id: 2, options: [] },
    { id: 7, options: [{ name: "Penyajian", choices: ["Hot", "Iced"] }] },
    { id: 11, options: [] },
    { id: 30, options: [] },
  ];
  const catalog = seedSharedVariants(menus);
  catalog.menus = {
    2: { milk: { enabled: true, choices: [0, 1] } },
    11: { sugar: { enabled: true, choices: [1] } },
    30: { espresso: { enabled: true, choices: [0, 1] } },
  };
  const form = new FormData();
  form.set("menu_id", "7");
  form.set("enabled-espresso", "on");
  form.append("choices-espresso", "0");
  form.append("choices-espresso", "2");
  form.set("enabled-ice", "on");
  form.set("choices-ice", "1");
  form.set("ice-mode", "iced");
  form.set("choice_price", "0");
  const result = readVariantsForMenu(form, menus[1], catalog, catalog);
  assert.equal(result.changed, true);
  assert.deepEqual(result.config.menus, {
    ...catalog.menus,
    7: { espresso: { enabled: true, choices: [0, 2] }, ice: { enabled: true, choices: [1], iceMode: "iced" } },
  });
  assert.equal(result.config.groups.espresso[2].price, 14000);
  assert.equal(readVariantsForMenu(form, menus[0], catalog, catalog).stale, true);
  form.append("menu_id", "11");
  assert.equal(readVariantsForMenu(form, menus[1], catalog, catalog).stale, true);
});

test("staff edit detects submitted options when Ice Level at index zero is omitted", () => {
  const groups = [
    { name: "Ice Level", choices: ["Normal Ice"], requires: { index: 1, choice: "Iced" } },
    { name: "Penyajian", choices: ["Hot", "Iced"] },
    { name: "Espresso", choices: ["Normal Shot", "+1 Shot"] },
  ];
  const form = new FormData();
  form.set("opt_42_1", "Hot");
  form.set("opt_42_2", "+1 Shot");
  form.set("opt_43_3", "Bukan opsi yang berlaku");
  assert.equal(hasSubmittedOptionFields(form, 42, groups), true);
  assert.equal(hasSubmittedOptionFields(form, 43, groups), false);
  assert.equal(hasSubmittedOptionFields(form, 42, []), false);
});

test("isIsoDate and shiftDate handle calendar edges accurately", () => {
  assert.equal(isIsoDate("2026-12-16"), true);
  assert.equal(isIsoDate("2026-02-29"), false);
  assert.equal(isIsoDate("2024-02-29"), true);
  assert.equal(isIsoDate("not-a-date"), false);
  assert.equal(shiftDate("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftDate("2026-03-01", -1), "2026-02-28");
});

test("order capacity distinguishes a full date from a cart that exceeds the remaining cups", () => {
  assert.equal(orderCapacityMessage(0, 1), "Tanggal ini sudah penuh. Pilih tanggal lain.");
  assert.equal(orderCapacityMessage(-1, 1), "Tanggal ini sudah penuh. Pilih tanggal lain.");
  assert.equal(orderCapacityMessage(2, 3), "Tersisa 2 gelas. Kurangi jumlah atau pilih tanggal lain.");
  assert.equal(orderCapacityMessage(2, 2), null);
  assert.equal(orderCapacityMessage(null, 3), null);
});

test("orderState and dayState handle tomorrow and today cutoff windows in WIB", () => {
  // 2026-12-16T02:30:00Z == 09:30 WIB
  const morningWib = new Date("2026-12-16T02:30:00Z");
  // 2026-12-16T15:30:00Z == 22:30 WIB
  const nightWib = new Date("2026-12-16T15:30:00Z");
  // 2026-12-15T18:30:00Z == 01:30 WIB
  const earlyWib = new Date("2026-12-15T18:30:00Z");

  // Besok buka sejak 00.00 sampai batas jam akhir (21:00 WIB)
  const tomorrowLimit = { enabled: true, close: "21:00" };
  assert.deepEqual(orderState(tomorrowLimit, earlyWib), { open: true });
  assert.deepEqual(orderState(tomorrowLimit, morningWib), { open: true });
  assert.deepEqual(orderState(tomorrowLimit, nightWib), { open: false, reopenDay: "besok", reopenAt: "00:00" });
  assert.deepEqual(dayState("tomorrow", tomorrowLimit, "10:00", earlyWib), { open: true });
  assert.deepEqual(dayState("tomorrow", tomorrowLimit, "10:00", morningWib), { open: true });
  assert.equal(dayState("tomorrow", tomorrowLimit, "10:00", nightWib).open, false);
  assert.deepEqual(dayState("tomorrow", { enabled: false, close: "21:00" }, "10:00", nightWib), { open: true });

  // Hari ini buka sejak 00.00 sampai batas jam pesan hari ini (10:00 WIB)
  assert.deepEqual(dayState("today", tomorrowLimit, "10:00", earlyWib), { open: true });
  assert.deepEqual(dayState("today", tomorrowLimit, "10:00", morningWib), { open: true });
  assert.equal(dayState("today", tomorrowLimit, "10:00", nightWib).open, false);
  assert.deepEqual(dayState("today", tomorrowLimit, null, nightWib), { open: true });
  const noToday = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== new Date(morningWib.getTime() + 7 * 3600e3).getUTCDay());
  assert.equal(dayState("today", tomorrowLimit, null, morningWib, noToday).open, false);
  assert.equal(dayState("tomorrow", tomorrowLimit, null, morningWib, noToday).open, true);
});

test("holiday calendar includes all national and collective days off for 2026 and 2027", () => {
  const count = (year, kind) => Object.entries(HOLIDAYS)
    .filter(([date, holiday]) => date.startsWith(year) && holiday.kind === kind).length;
  assert.equal(count("2026", "libur"), 17);
  assert.equal(count("2026", "cuti"), 8);
  assert.equal(count("2027", "libur"), 18);
  assert.equal(count("2027", "cuti"), 8);
  assert.equal(HOLIDAYS_COVER_UNTIL, "2027-12-31");
  assert.deepEqual(holidayOn("2026-12-24"), { name: "Kelahiran Yesus Kristus", kind: "cuti" });
  assert.deepEqual(holidayOn("2026-12-25"), { name: "Kelahiran Yesus Kristus", kind: "libur" });
  assert.deepEqual(holidayOn("2027-12-26"), { name: "Isra Mikraj Nabi Muhammad SAW", kind: "libur" });
  assert.equal(holidayOn("2026-12-23"), undefined);
});

const dateSettings = {
  hours: { enabled: true, close: "21:00" },
  todayCutoff: { enabled: true, time: "10:00" },
  openDays: ALL_DAYS,
  closeOnHolidays: true,
  dateOverrides: new Map(),
};

test("dateState applies weekly closures before national holidays and honors the holiday switch", () => {
  const now = new Date("2026-12-21T01:00:00Z");
  for (const [date, weekday] of [["2026-12-24", "Kamis"], ["2026-12-25", "Jumat"]]) {
    const closed = dateState(date, dateSettings, now);
    assert.equal(closed.open, false);
    assert.equal(closed.holiday, true);
    assert.equal(closed.title, `Kedai libur ${weekday}, ${Number(date.slice(-2))} Des 2026 (Kelahiran Yesus Kristus)`);
    assert.deepEqual(dateState(date, { ...dateSettings, closeOnHolidays: false }, now), { open: true });
  }
  const weekdays = { ...dateSettings, openDays: [1, 2, 3, 6] };
  assert.equal(dateState("2026-12-24", weekdays, now).title, "Toko tutup Kamis, 24 Des 2026");
  assert.equal(dateState("2026-12-21", { ...weekdays, openDays: [2] }, now).title, "Toko tutup hari ini (Senin)");
});

test("a date override opens a single holiday or closes today without changing other dates", () => {
  const now = new Date("2026-12-22T02:00:00Z");
  const settings = {
    ...dateSettings,
    openDays: [2, 3, 5, 6, 0, 1],
    dateOverrides: new Map([
      ["2026-12-22", "closed"],
      ["2026-12-24", "open"],
    ]),
  };
  assert.equal(dateState("2026-12-22", settings, now).title, "Toko tutup hari ini");
  assert.deepEqual(dateState("2026-12-23", settings, now), { open: true });
  assert.deepEqual(dateState("2026-12-24", settings, now), { open: true });
  assert.equal(dateState("2026-12-25", settings, now).holiday, true);
  assert.equal(dateState("2026-12-24", { ...settings, dateOverrides: new Map() }, now).open, false);
});

test("an open override still follows booking lead time and today's cutoff", () => {
  const now = new Date("2026-12-25T04:00:00Z");
  const settings = {
    ...dateSettings,
    dateOverrides: new Map([
      ["2026-12-25", "open"],
      ["2027-01-02", "open"],
    ]),
  };
  assert.equal(dateState("2026-12-25", settings, now).title, "Pesanan untuk hari ini sudah ditutup");
  assert.equal(dateState("2027-01-02", settings, now).title, "Tanggal pesanan tidak valid");
});

test("dateState uses WIB cutoffs for today and tomorrow, with no cutoff for H+2 through H+7", () => {
  const today = "2026-12-21";
  const settings = { ...dateSettings, closeOnHolidays: false };
  const beforeToday = new Date("2026-12-21T02:59:00Z");
  const atToday = new Date("2026-12-21T03:00:00Z");
  const atTomorrow = new Date("2026-12-21T14:00:00Z");
  assert.equal(dateState(today, settings, beforeToday).open, true);
  assert.equal(dateState(today, settings, atToday).open, false);
  assert.equal(dateState(shiftDate(today, 1), settings, atToday).open, true);
  assert.equal(dateState(shiftDate(today, 1), settings, atTomorrow).open, false);
  for (let offset = 2; offset <= 7; offset++) {
    assert.deepEqual(dateState(shiftDate(today, offset), settings, atTomorrow), { open: true });
  }
  for (const date of [shiftDate(today, -1), shiftDate(today, 8), "2026-12-32", "besok"]) {
    assert.equal(dateState(date, settings, atTomorrow).title, "Tanggal pesanan tidak valid");
  }
});

test("resolveOrderDate maps legacy order_day only when order_date is absent", () => {
  const today = "2026-12-31";
  assert.equal(resolveOrderDate(null, "today", today), today);
  assert.equal(resolveOrderDate(null, "tomorrow", today), "2027-01-01");
  assert.equal(resolveOrderDate(null, "other", today), null);
  assert.equal(resolveOrderDate("2027-01-07", "today", today), "2027-01-07");
  assert.equal(resolveOrderDate("2027-01-08", "tomorrow", today), null);
  assert.equal(resolveOrderDate("2027-02-30", "tomorrow", today), null);
  assert.equal(resolveOrderDate("", "tomorrow", today), null);
  assert.equal(orderDateLabel(today, today), "hari ini");
  assert.equal(orderDateLabel("2027-01-01", today), "besok");
  assert.equal(orderDateLabel("2027-01-02", today), "Sabtu, 2 Jan 2027");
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
  assert.deepEqual(repriceEdit(oldRow, catalogItem, ["Premium"]), {
    itemPrice: 22000, optionExtra: 5000, optionPriceDetails: [{ groupId: "local:0:Beans", group: "Beans", choice: "Premium", price: 5000 }],
  });
});

test("menu variant fields preserve group order and optional surcharges", async () => {
  const { readMenuVariantForm } = await import("../src/lib/menuVariantForm.ts");
  const form = new FormData();
  form.set("variant_editor_ready", "2");
  form.append("variant_group", "4");
  form.append("variant_group", "1");
  form.set("variant_group_name_4", " Espresso ");
  form.set("variant_group_name_1", "Gula");
  for (const [name, price] of [["Normal Shot", ""], ["+1 Shot", "7000"], ["+2 Shot", "14000"]]) {
    form.append("variant_choice_name_4", name);
    form.append("variant_choice_price_4", price);
  }
  form.append("variant_choice_name_1", "Kurang gula");
  form.append("variant_choice_price_1", "0");

  assert.deepEqual(readMenuVariantForm(form), [
    { name: "Espresso", choices: ["Normal Shot", "+1 Shot", "+2 Shot"], extra: { "+1 Shot": 7000, "+2 Shot": 14000 } },
    { name: "Gula", choices: ["Kurang gula"] },
  ]);
  form.set("variant_group_name_1", "Beans");
  assert.match(readMenuVariantForm(form), /bagian Beans/);
  form.set("variant_group_name_1", "Gula");
  form.set("variant_choice_price_1", "-1");
  assert.match(readMenuVariantForm(form), /Rp0/);
  form.delete("variant_group");
  assert.deepEqual(readMenuVariantForm(form), []);
  form.delete("variant_editor_ready");
  assert.match(readMenuVariantForm(form), /Muat ulang/);
});

test("adding recipe groups preserves missing historical selections and prices", () => {
  const options = [
    { name: "Sugars", choices: ["Normal Sugar", "No Sugar"] },
    { name: "Espresso", choices: ["Normal Shot", "+1 Shot"], extra: { "+1 Shot": 7000 } },
    { name: "Beans", choices: ["Standar", "Blueberry Waves"], extra: { "Blueberry Waves": 12000 } },
  ];
  const item = { id: 2, name: "Es Kopi Josjis", price: 20000, options };
  const old = { menuItemId: 2, variant: "Blueberry Waves", itemPrice: 30000, optionExtra: 10000 };
  const saved = savedVariantChoices(old.variant, options);
  assert.deepEqual(saved, ["", "", "Blueberry Waves"]);
  assert.match(optionError(item, saved), /Pilih/);
  assert.equal(optionError(item, saved, saved), null);
  assert.equal(editedVariant(old.variant, saved, saved), old.variant);
  assert.equal(repriceEdit(old, item, saved), null);
  assert.equal(repriceEdit(old, item, ["No Sugar", "Normal Shot", "Blueberry Waves"]).itemPrice, 30000);
});

test("an edit only adopts catalog prices for changed options", () => {
  const beans = { groupId: "beans", group: "Beans", choice: "Blueberry Waves", price: 10000 };
  const milk = { groupId: "milk", group: "Dairy choice", choice: "Oat Milk", price: 4000 };
  const row = {
    menuItemId: 1, variant: "Blueberry Waves · Oat Milk", itemPrice: 34000, optionExtra: 14000, optionPriceDetails: [beans, milk],
  };
  const groups = [
    { groupId: "milk", name: "Cream choice", choices: ["Oat Milk", "Almond Milk"], extra: { "Oat Milk": 5000, "Almond Milk": 7000 } },
    { groupId: "beans", name: "Beans", choices: ["Standar", "Blueberry Waves"], extra: { "Blueberry Waves": 12000 } },
  ];
  const item = { id: 1, price: 25000, options: groups };
  const current = savedVariantChoices(row.variant, groups, row.optionPriceDetails);
  assert.deepEqual(current, ["Oat Milk", "Blueberry Waves"]);
  assert.equal(repriceEdit(row, item, current), null);
  const changed = { groupId: "milk", group: "Cream choice", choice: "Almond Milk", price: 7000 };
  assert.deepEqual(repriceEdit(row, item, ["Almond Milk", "Blueberry Waves"]), {
    itemPrice: 37000, optionExtra: 17000, optionPriceDetails: [changed, beans],
  });
  assert.deepEqual(repriceEdit(row, { ...item, options: groups.slice(0, 1) }, ["Almond Milk"]), {
    itemPrice: 37000, optionExtra: 17000, optionPriceDetails: [changed, beans],
  });
  assert.equal(editedVariant(row.variant, ["Almond Milk"], ["Oat Milk"]), "Almond Milk · Blueberry Waves");

  const legacy = { ...row, optionPriceDetails: null };
  assert.deepEqual(savedVariantChoices(legacy.variant, groups), current);
  assert.equal(repriceEdit(legacy, item, current), null);
  assert.deepEqual(repriceEdit(legacy, item, ["Almond Milk", "Blueberry Waves"]), { needsConfirmation: true });
  assert.deepEqual(repriceEdit(legacy, item, ["Almond Milk", "Blueberry Waves"], "19999"), { needsConfirmation: true });
  assert.deepEqual(repriceEdit(legacy, item, ["Almond Milk", "Blueberry Waves"], "37000"), {
    itemPrice: 37000, optionExtra: 17000, optionPriceDetails: null,
  });
  const legacyMilkOnly = { ...legacy, variant: "Oat Milk", itemPrice: 24000, optionExtra: 4000 };
  const beansOnly = { ...item, options: groups.slice(1) };
  assert.deepEqual(savedVariantChoices(legacyMilkOnly.variant, beansOnly.options), [""]);
  assert.deepEqual(repriceEdit(legacyMilkOnly, beansOnly, ["Blueberry Waves"]), { needsConfirmation: true });
  const sameLabels = groups.map((group) => ({ ...group, name: "Pilihan" }));
  assert.deepEqual(savedVariantChoices(row.variant, sameLabels, row.optionPriceDetails), current);
  assert.equal(editedVariant("A · B · Oat Milk", ["A · B", "Almond Milk"], ["A · B", "Oat Milk"], [
    { ...beans, choice: "A · B" }, milk,
  ]), "A · B · Almond Milk");
});

test("legacy orders keep their price when only free options change", () => {
  const serving = { name: "Penyajian", choices: ["Hot", "Iced"] };
  const beans = { name: "Beans", choices: ["Standar", "Blueberry Waves"], extra: { "Blueberry Waves": 12000 } };
  const item = { id: 3, price: 20000, options: [serving, beans] };
  const legacy = { menuItemId: 3, variant: "Hot · Blueberry Waves", itemPrice: 30000, optionExtra: 10000, optionPriceDetails: null };
  assert.equal(repriceEdit(legacy, item, ["Iced", "Blueberry Waves"]), null);
  assert.deepEqual(repriceEdit(legacy, item, ["Hot", "Standar"]), { needsConfirmation: true });

  const samePrices = { ...item, options: [serving, { ...beans, extra: { "Blueberry Waves": 10000 } }] };
  assert.deepEqual(repriceEdit(legacy, samePrices, ["Iced", "Standar"]), {
    itemPrice: 20000, optionExtra: 0, optionPriceDetails: [
      { groupId: "local:0:Penyajian", group: "Penyajian", choice: "Iced", price: 0 },
      { groupId: "local:1:Beans", group: "Beans", choice: "Standar", price: 0 },
    ],
  });
});

const americanoWithConditionalIce = {
  id: 1,
  price: 15000,
  options: [
    { name: "Penyajian", choices: ["Hot", "Iced"] },
    { name: "Espresso", choices: ["Normal Shot", "+1 Shot"], extra: { "+1 Shot": 7000 } },
    { name: "Ice Level", choices: ["Normal Ice", "Less Ice"], extra: { "Less Ice": 1500 }, requires: { index: 0, choice: "Iced" } },
  ],
};

test("legacy Hot orders keep their hidden Ice Level when repricing Espresso", () => {
  const item = americanoWithConditionalIce;
  const chosen = ["Hot", "+1 Shot", ""];
  const row = { menuItemId: item.id, variant: "Hot · Normal Shot · Normal Ice", itemPrice: 15000, optionExtra: 0, optionPriceDetails: null };
  const result = repriceEdit(row, item, chosen);
  assert.equal(result?.itemPrice, 22000);
  assert.equal(result.optionExtra, 7000);
  assert.equal(result.optionPriceDetails.find((detail) => detail.choice === "Normal Ice")?.price, 0);
  const saved = savedVariantChoices(row.variant, item.options);
  assert.equal(editedVariant(row.variant, chosen, saved), "Hot · +1 Shot · Normal Ice");
  assert.equal(editedSaleVariant(row, item, chosen, saved, result), "Hot · +1 Shot · Normal Ice");
});

test("legacy paid hidden Ice Level retains its label when the historic subtotal needs confirmation", () => {
  const item = {
    ...americanoWithConditionalIce,
    options: americanoWithConditionalIce.options.map((group) => group.name === "Ice Level" ? { ...group, extra: { "Less Ice": 500 } }
      : group.name === "Espresso" ? { ...group, extra: { "Normal Shot": 1000, "+1 Shot": 7000 } } : group),
  };
  const row = { menuItemId: item.id, variant: "Hot · Normal Shot · Less Ice", itemPrice: 16500, optionExtra: 1500, optionPriceDetails: null };
  const chosen = ["Hot", "+1 Shot", ""];
  const saved = savedVariantChoices(row.variant, item.options);
  assert.deepEqual(repriceEdit(row, item, chosen), { needsConfirmation: true });
  const confirmed = repriceEdit(row, item, chosen, "23500");
  assert.deepEqual(confirmed, { itemPrice: 23500, optionExtra: 8500, optionPriceDetails: null });
  const hotVariant = editedSaleVariant(row, item, chosen, saved, confirmed);
  assert.equal(hotVariant, "Hot · +1 Shot · Less Ice");

  const hot = { ...row, ...confirmed, variant: hotVariant };
  const iced = ["Iced", "+1 Shot", "Normal Ice"];
  assert.deepEqual(repriceEdit(hot, item, iced), { needsConfirmation: true });
  const confirmedIced = repriceEdit(hot, item, iced, "22000");
  assert.equal(confirmedIced.itemPrice, 22000);
  const hotChoices = savedVariantChoices(hot.variant, item.options);
  assert.equal(editedSaleVariant(hot, item, iced, hotChoices, confirmedIced), "Iced · +1 Shot · Normal Ice");
});

test("changing a repriced Hot order to Iced saves only the new Ice Level choice", () => {
  const item = americanoWithConditionalIce;
  const legacy = { menuItemId: item.id, variant: "Hot · Normal Shot · Normal Ice", itemPrice: 15000, optionExtra: 0, optionPriceDetails: null };
  const hotChoice = ["Hot", "+1 Shot", ""];
  const hotPrice = repriceEdit(legacy, item, hotChoice);
  const hotVariant = editedSaleVariant(legacy, item, hotChoice, savedVariantChoices(legacy.variant, item.options), hotPrice);
  const hot = { menuItemId: item.id, variant: hotVariant, ...hotPrice };
  const icedChoice = ["Iced", "+1 Shot", "Less Ice"];
  const icedPrice = repriceEdit(hot, item, icedChoice);
  assert.equal(icedPrice.itemPrice, 23500);
  const old = savedVariantChoices(hot.variant, item.options, hot.optionPriceDetails);
  assert.equal(editedSaleVariant(hot, item, icedChoice, old, icedPrice), "Iced · +1 Shot · Less Ice");
});

test("legacy options unknown to the catalog still require price confirmation with conditional Ice Level", () => {
  const item = {
    ...americanoWithConditionalIce,
    options: [...americanoWithConditionalIce.options, { name: "Beans", choices: ["Standar"] }],
  };
  const row = {
    menuItemId: item.id, variant: "Hot · Normal Shot · Normal Ice · Former Beans", itemPrice: 25000,
    optionExtra: 10000, optionPriceDetails: null,
  };
  assert.deepEqual(repriceEdit(row, item, ["Hot", "+1 Shot", "", "Standar"]), { needsConfirmation: true });
  assert.deepEqual(repriceEdit({ ...row, variant: "Hot · Normal Shot · Former Ice · Standar" }, item, ["Hot", "+1 Shot", "", "Standar"]),
    { needsConfirmation: true });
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

test("shared recipes inherit prices and keep menu options and legacy recipes distinct", async () => {
  const { getSharedAssignment, parseSharedVariants, preserveSharedSources, seedSharedVariants, serializeSharedVariants, sharedOptions } =
    await import("../src/lib/sharedVariants.ts");
  const { withLocalOptionIds } = await import("../src/lib/menuOptions.ts");
  const espresso = {
    name: "Espresso",
    choices: ["Normal Shot", "+1 Shot", "+2 Shot"],
    extra: { "+1 Shot": 7000, "+2 Shot": 14000 },
  };
  const ice = { name: "Ice Level", choices: ["Normal Ice", "No Ice"] };
  const legacyMilk = { name: "Susu", choices: ["Regular Milk", "Oat Milk"], extra: { "Oat Milk": 9000 } };
  const milk = { name: "Milk Option", choices: ["Regular Milk", "Oat Milk"], extra: { "Oat Milk": 5000 } };
  const josjis = { id: 2, name: "Es Kopi Josjis", options: [ice, espresso, milk] };
  const shortEspresso = { name: "Espresso", choices: ["Normal Shot", "+1 Shot"], extra: { "+1 Shot": 7000 } };
  const americano = { id: 3, name: "Americano", options: [shortEspresso, legacyMilk] };
  const dirtyLatte = { id: 1, name: "Dirty Latte", options: [] };
  const config = seedSharedVariants([dirtyLatte, josjis, americano]);

  assert.deepEqual(parseSharedVariants(serializeSharedVariants(config)), config);
  assert.deepEqual(sharedOptions(josjis, config), withLocalOptionIds(josjis.options));
  assert.deepEqual(sharedOptions(americano, config)[0].choices, ["Normal Shot", "+1 Shot"]);

  config.groups.espresso[1].price = 8000;
  config.groups.espresso[2].name = "Double Shot";
  assert.deepEqual(getSharedAssignment(config, dirtyLatte, "espresso"), { enabled: false, choices: [0, 1] });
  assert.equal(sharedOptions(americano, config)[0].extra["+1 Shot"], 8000);
  assert.equal(sharedOptions(josjis, config)[1].extra["Double Shot"], 14000);
  assert.deepEqual(sharedOptions(americano, config)[1], withLocalOptionIds(americano.options)[1]);

  config.menus[josjis.id].espresso.enabled = false;
  assert.deepEqual(sharedOptions(josjis, config), withLocalOptionIds(josjis.options).filter((group) => group.name !== "Espresso"));
  assert.deepEqual(preserveSharedSources(josjis, [], config), [ice, espresso, milk]);
  assert.deepEqual(sharedOptions(josjis), withLocalOptionIds(josjis.options));
});

test("Ice Level mode belongs to the menu and preserves existing shared settings", async () => {
  const { parseSharedVariants, serializeSharedVariants, sharedOptions, sharedVariantsForAdmin, getSharedAssignment } =
    await import("../src/lib/sharedVariants.ts");
  const { applicableChoices, newSalePrice, optionExtra, withLocalOptionIds } = await import("../src/lib/menuOptions.ts");
  const serving = { name: "Penyajian", choices: ["Hot", "Iced"] };
  const espresso = { name: "Espresso", choices: ["Normal Shot", "+1 Shot"], extra: { "+1 Shot": 7000 } };
  const coldCoffee = { id: 2, name: "Kopi Dingin Uji", options: [{ name: "Ice Level", choices: ["Normal Ice", "No Ice"] }] };
  const americano = { id: 3, name: "Americano", options: [serving, espresso] };
  const latte = { id: 1, name: "Dirty Latte", options: [espresso] };
  const legacy = {
    revision: 5,
    groups: {
      espresso: [{ name: "Normal Shot", price: 0 }, { name: "Extra Shot", price: 8500 }],
      milk: [{ name: "Oat Milk", price: 5500 }],
      sugar: [{ name: "No Sugar", price: 0 }],
    },
    menus: { 3: { espresso: { enabled: true, choices: [0, 1], source: "Espresso" } } },
  };
  const stored = parseSharedVariants(JSON.stringify(legacy));
  assert.deepEqual(sharedOptions(coldCoffee, stored), withLocalOptionIds(coldCoffee.options));

  const config = sharedVariantsForAdmin([latte, coldCoffee, americano], stored);
  assert.equal(config.revision, 5);
  assert.deepEqual(config.groups.espresso, legacy.groups.espresso);
  assert.deepEqual(config.menus[3].espresso, legacy.menus[3].espresso);
  assert.equal(getSharedAssignment(config, coldCoffee, "ice").enabled, true);
  assert.equal(getSharedAssignment(config, coldCoffee, "ice").iceMode, "direct");
  assert.equal(getSharedAssignment(config, americano, "ice").enabled, false);
  assert.equal(getSharedAssignment(config, americano, "ice").iceMode, "iced");
  assert.equal(getSharedAssignment(config, latte, "ice").iceMode, "direct");
  assert.deepEqual(sharedOptions(coldCoffee, config), withLocalOptionIds(coldCoffee.options));
  assert.deepEqual(sharedOptions({ ...coldCoffee, name: "Menu Dingin Baru" }, config), withLocalOptionIds(coldCoffee.options));

  config.groups.ice[2].price = 1500;
  config.menus[3].ice = { enabled: true, choices: [2], iceMode: "iced" };
  const preMode = JSON.parse(serializeSharedVariants(config));
  delete preMode.iceMenus[2].iceMode;
  delete preMode.iceMenus[3].iceMode;
  const imported = sharedVariantsForAdmin([latte, coldCoffee, americano], parseSharedVariants(JSON.stringify(preMode)));
  assert.equal(getSharedAssignment(imported, coldCoffee, "ice").iceMode, "direct");
  assert.equal(getSharedAssignment(imported, americano, "ice").iceMode, "iced");
  const saved = serializeSharedVariants(config);
  assert.deepEqual(JSON.parse(saved).menus, legacy.menus);
  assert.deepEqual(parseSharedVariants(saved), config);
  const options = sharedOptions(americano, parseSharedVariants(saved));
  const item = { name: americano.name, price: 15000, options };
  assert.deepEqual(options[2].requires, { index: 0, choice: "Iced" });
  config.menus[3].ice.iceMode = "direct";
  assert.deepEqual(sharedOptions(americano, config)[2].requires, { index: 0, choice: "Iced" });
  config.menus[1] = { ice: { enabled: true, choices: [0], iceMode: "direct" } };
  assert.deepEqual(sharedOptions(latte, config)[1], { groupId: "shared:ice", name: "Ice Level", choices: ["Normal Ice"] });

  assert.equal(optionError(item, ["Hot", "Normal Shot", ""]), null);
  assert.match(optionError(item, ["Iced", "Normal Shot", ""]), /ice level/);
  assert.match(optionError(item, ["Iced", "Normal Shot", ""], ["Hot", "Normal Shot", ""]), /ice level/);
  assert.equal(optionError(item, ["Iced", "Normal Shot", ""], ["Iced", "Normal Shot", ""]), null);
  assert.equal(optionError(item, ["Iced", "Normal Shot", "No Ice"]), null);
  assert.equal(optionExtra(options, ["Hot", "Normal Shot", "No Ice"]), 0);
  assert.equal(optionExtra(options, ["Iced", "Normal Shot", "No Ice"]), 1500);
  assert.equal(startingPrice(item), 15000);
  assert.equal(startingPrice({ ...item, options: [{ ...serving, choices: ["Iced"] }, ...options.slice(1)] }), 16500);
  assert.deepEqual(applicableChoices(options, ["Hot", "Normal Shot", "No Ice"]), ["Hot", "Normal Shot", ""]);
  assert.deepEqual(savedVariantChoices("Hot · Normal Shot", options), ["Hot", "Normal Shot", ""]);
  const withBeans = [...options, { name: "Beans", choices: ["New Beans"] }];
  assert.deepEqual(savedVariantChoices("Iced · Normal Shot · Former Beans", withBeans), ["Iced", "Normal Shot", "", "Former Beans"]);
  const iced = newSalePrice(item, ["Iced", "Normal Shot", "No Ice"]);
  const hot = newSalePrice(item, ["Hot", "Normal Shot", "No Ice"]);
  assert.equal(iced.optionPriceDetails.at(-1).groupId, "shared:ice");
  assert.equal(hot.itemPrice, 15000);
  assert.equal(hot.optionPriceDetails.some((option) => option.groupId === "shared:ice"), false);
  assert.deepEqual(repriceEdit({ menuItemId: 3, variant: "Iced · Normal Shot · No Ice", ...iced },
    { ...item, id: 3, price: 20000 }, ["Hot", "Normal Shot", ""]), hot);
  assert.deepEqual(repriceEdit({ menuItemId: 3, variant: "Iced · Normal Shot · No Ice", itemPrice: 16500, optionExtra: 1500 },
    { ...item, id: 3 }, ["Hot", "Normal Shot", ""]), hot);
});

test("rejects Oat Milk duplicated across local and shared variants in either direction", async () => {
  const { newVariantConflict, seedSharedVariants } = await import("../src/lib/sharedVariants.ts");
  const menu = { id: 1, isActive: true, options: [{ name: "Penyajian", choices: ["Hot", "Iced"] }] };
  const config = seedSharedVariants([menu]);
  config.menus[menu.id] = { espresso: { enabled: true, choices: [0, 1] }, milk: { enabled: true, choices: [0, 1] } };
  const withOat = {
    ...menu,
    options: [...menu.options, { groupId: "local:milk", name: "Susu alternatif", choices: ["oat  MILK"], extra: { "oat  MILK": 6000 } }],
  };
  const expected = { localId: "local:milk", localName: "Susu alternatif", choice: "oat  MILK", sharedKey: "milk", sharedIndex: 1 };
  assert.equal(newVariantConflict(undefined, { menu, config }), undefined);
  assert.deepEqual(newVariantConflict({ menu, config }, { menu: withOat, config }), expected);

  const withoutOat = structuredClone(config);
  withoutOat.menus[menu.id].milk.choices = [0];
  assert.deepEqual(newVariantConflict({ menu: withOat, config: withoutOat }, { menu: withOat, config }), expected);
  assert.equal(newVariantConflict({ menu: withOat, config }, { menu: withOat, config: withoutOat }), undefined);
  assert.equal(newVariantConflict({ menu: withOat, config }, { menu: withOat, config }), undefined);
  assert.equal(newVariantConflict(undefined, { menu: { ...withOat, isActive: false }, config }), undefined);
  assert.deepEqual(newVariantConflict({ menu: { ...withOat, isActive: false }, config }, { menu: withOat, config }), expected);

  const renamed = structuredClone(withoutOat);
  renamed.groups.milk[0].name = "Oat Milk";
  assert.equal(newVariantConflict({ menu: withOat, config: withoutOat }, { menu: withOat, config: renamed })?.sharedIndex, 0);
});

test("a migrated source is one variant and hidden Ice Level becomes a conflict only when it can appear", async () => {
  const { newVariantConflict, seedSharedVariants } = await import("../src/lib/sharedVariants.ts");
  const menu = { id: 1, isActive: true, options: [
    { name: "Milk Option", choices: ["Regular Milk", "Oat Milk"], extra: { "Oat Milk": 5000 } },
    { groupId: "local:ice", name: "Jumlah es", choices: ["No Ice"] },
  ] };
  const config = seedSharedVariants([menu]);
  config.menus[menu.id].ice = { enabled: true, choices: [2], iceMode: "iced" };
  assert.equal(newVariantConflict(undefined, { menu, config }), undefined);
  const iced = { ...menu, options: [...menu.options, { name: "Penyajian", choices: ["Hot", "Iced"] }] };
  assert.equal(newVariantConflict({ menu, config }, { menu: iced, config })?.sharedKey, "ice");
});

test("legacy source adoption keeps existing overlaps but rejects additional equivalent choices", async () => {
  const { newVariantConflict, seedSharedVariants } = await import("../src/lib/sharedVariants.ts");
  const menu = { id: 1, isActive: true, options: [
    { groupId: "local:milk-original", name: "Milk Option", choices: ["Regular Milk", "Oat Milk"], extra: { "Oat Milk": 5000 } },
    { groupId: "local:milk-alternative", name: "Susu alternatif", choices: ["Oat Milk"] },
  ] };
  const config = seedSharedVariants([menu]);
  assert.equal(newVariantConflict({ menu }, { menu, config }), undefined);

  const moreLocal = { ...menu, options: [menu.options[0], { ...menu.options[1], choices: ["Oat Milk", "oat  milk"] }] };
  assert.equal(newVariantConflict({ menu }, { menu: moreLocal, config })?.choice, "oat  milk");

  const moreShared = structuredClone(config);
  moreShared.groups.milk.push({ name: "oat  milk", price: 5000 });
  const index = moreShared.groups.milk.length - 1;
  moreShared.menus[1].milk.choices.push(index);
  assert.equal(newVariantConflict({ menu, config }, { menu, config: moreShared })?.sharedIndex, index);
  const renamed = structuredClone(config);
  renamed.groups.milk[0].name = "Oat  Milk";
  assert.equal(newVariantConflict({ menu, config }, { menu, config: renamed })?.sharedIndex, 0);
});

test("staff order keeps different recipes and prices for each line even when both use the same menu", async () => {
  const { planNewOrderLines } = await import("../src/lib/staffOrderLines.ts");
  const menu = new Map([[1, {
    id: 1, name: "Americano", price: 15000, isActive: true,
    options: [
      { groupId: "ice", name: "Ice Level", choices: ["Normal Ice"], extra: { "Normal Ice": 1000 }, requires: { index: 1, choice: "Iced" } },
      { groupId: "serving", name: "Penyajian", choices: ["Hot", "Iced"] },
      { groupId: "shot", name: "Espresso", choices: ["Normal Shot", "+1 Shot"], extra: { "+1 Shot": 7000 } },
    ],
  }]]);
  const addons = [{ id: 2, name: "Vanilla", price: 3000 }];
  const allowed = new Map([[1, new Set([2])]]);
  const form = new FormData();
  for (const [key, qty, serving, shot] of [["new_1", "2", "Hot", "+1 Shot"], ["new_3", "1", "Iced", "Normal Shot"]]) {
    form.set(`item_${key}`, "1");
    form.set(`qty_${key}`, qty);
    form.set(`opt_${key}_1`, serving);
    form.set(`opt_${key}_2`, shot);
  }
  form.set("opt_new_1_0", "Normal Ice");
  form.set("opt_new_3_0", "Normal Ice");
  form.append("addon_new_3", "2");

  const result = planNewOrderLines(form, menu, addons, allowed);
  assert.equal(result.error, undefined);
  assert.deepEqual(result.lines.map(({ qty, variant, itemPrice, addons: picked, optionPriceDetails }) =>
    ({ qty, variant, itemPrice, picked, groups: optionPriceDetails.map(({ groupId }) => groupId) })), [
    { qty: 2, variant: "Hot · +1 Shot", itemPrice: 22000, picked: [], groups: ["serving", "shot"] },
    { qty: 1, variant: "Normal Ice · Iced · Normal Shot", itemPrice: 16000, picked: addons, groups: ["ice", "serving", "shot"] },
  ]);

  form.set("opt_new_3_0", "");
  assert.match(planNewOrderLines(form, menu, addons, allowed).error.message, /ice level/);
  assert.equal(planNewOrderLines(form, menu, addons, allowed).error.field, "opt_new_3_0");
  form.set("opt_new_3_0", "Normal Ice");
  form.append("addon_new_1", "99");
  assert.equal(planNewOrderLines(form, menu, addons, allowed).error.field, "addon_new_1");
});

test("staff order limits new rows and rejects an invalid quantity on its own line", async () => {
  const { MAX_NEW_ORDER_LINES, planNewOrderLines } = await import("../src/lib/staffOrderLines.ts");
  const menu = new Map([[1, { id: 1, name: "Dirty Latte", price: 25000, options: [], isActive: true }]]);
  const form = new FormData();
  form.set("item_new_2", "1");
  form.set("qty_new_2", "0");
  assert.equal(planNewOrderLines(form, menu, [], new Map()).error.field, "qty_new_2");
  for (let index = 1; index <= MAX_NEW_ORDER_LINES + 1; index += 1) form.set(`item_new_${index}`, "1");
  assert.match(planNewOrderLines(form, menu, [], new Map()).error.message, /20 menu baru/);
});
