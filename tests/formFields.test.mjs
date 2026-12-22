import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Izinkan file .ts di src/lib yang mengimpor modul relatif tanpa ekstensi (mis. "./format").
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

const variantForm = (groups) => {
  const form = new FormData();
  form.set("variant_editor_ready", "2");
  groups.forEach(([name, choices], key) => {
    form.append("variant_group", String(key));
    form.set(`variant_group_name_${key}`, name);
    for (const [choice, price] of choices) {
      form.append(`variant_choice_name_${key}`, choice);
      form.append(`variant_choice_price_${key}`, price);
    }
  });
  return form;
};

test("kesalahan varian menu menunjuk ke kolom grup atau pilihan yang salah", async () => {
  const { readMenuVariantFormAt } = await import("../src/lib/menuVariantForm.ts");
  assert.deepEqual(readMenuVariantFormAt(variantForm([["", [["Normal", ""]]]])), {
    message: "Isi nama setiap grup varian.",
    field: "variant_group_name_0",
  });
  assert.deepEqual(readMenuVariantFormAt(variantForm([["Gula", [["Normal", ""], ["", ""]]]])), {
    message: 'Isi nama pilihan untuk "Gula".',
    field: "variant_choice_name_0",
    index: 1,
  });
  assert.deepEqual(readMenuVariantFormAt(variantForm([["Gula", [["Normal", ""]]], ["Es", [["Less", "abc"]]]])), {
    message: 'Tambahan harga "Less" harus antara Rp0 dan Rp10.000.000.',
    field: "variant_choice_price_1",
    index: 0,
  });
  assert.deepEqual(readMenuVariantFormAt(variantForm([["Gula", [["Normal", "0"], ["Normal", "500"]]]])), {
    message: 'Pilihan "Normal" punya dua tambahan harga berbeda.',
    field: "variant_choice_price_0",
    index: 1,
  });
  assert.deepEqual(readMenuVariantFormAt(new FormData()), { message: "Muat ulang halaman Menu sebelum menyimpan pengaturan varian." });
  assert.ok(Array.isArray(readMenuVariantFormAt(variantForm([["Gula", [["Normal", "1000"]]]]))));
});

test("pilihan racikan yang kosong menunjuk ke select-nya", async () => {
  const { optionErrorAt, optionError } = await import("../src/lib/menuOptions.ts");
  const item = { name: "Latte", options: [{ name: "Gula", choices: ["Normal", "Less"] }, { name: "Es", choices: ["Normal"] }] };
  assert.deepEqual(optionErrorAt(item, ["Normal", ""]), { message: "Pilih es untuk Latte.", index: 1 });
  assert.equal(optionError(item, ["Normal", ""]), "Pilih es untuk Latte.");
  assert.equal(optionErrorAt(item, ["Less", "Normal"]), null);
});

test("isian penjualan yang salah menyebut nama kolom form", async () => {
  const { readSaleForm } = await import("../src/lib/saleForm.ts");
  const form = (over) => {
    const f = new FormData();
    const base = { buyer_name: "Rina", menu_item_id: "3", qty: "2", sale_date: "2026-12-21" };
    for (const [k, v] of Object.entries({ ...base, ...over })) f.set(k, v);
    return f;
  };
  const max = "2026-12-22";
  assert.deepEqual(readSaleForm(form({ buyer_name: " " }), max).error, { message: "Nama pembeli wajib diisi", field: "buyer_name" });
  assert.deepEqual(readSaleForm(form({ qty: "0" }), max).error, { message: "Jumlah minimal 1", field: "qty" });
  assert.deepEqual(readSaleForm(form({ sale_date: "2026-12-30" }), max).error, { message: "Tanggal tidak valid", field: "sale_date" });
  assert.equal(readSaleForm(form({}), max).data?.buyerName, "Rina");
});

test("validasi tanggal staf menerima H+7 dan menandai kolom tanggal untuk H+8", async () => {
  const { readSaleForm, checkOrderEditBasics } = await import("../src/lib/saleForm.ts");
  const { shiftDate, todayWIB } = await import("../src/lib/format.ts");
  const today = todayWIB();
  const lastDate = shiftDate(today, 7);
  const outside = shiftDate(today, 8);
  const form = new FormData();
  form.set("buyer_name", "Rina");
  form.set("menu_item_id", "3");
  form.set("sale_date", lastDate);
  assert.equal(readSaleForm(form).data?.saleDate, lastDate);
  form.set("sale_date", outside);
  assert.equal(readSaleForm(form).error?.field, "sale_date");
  assert.equal(checkOrderEditBasics({ buyerName: "Rina", notes: "", saleDate: lastDate }, lastDate), null);
  assert.equal(checkOrderEditBasics({ buyerName: "Rina", notes: "", saleDate: outside }, lastDate)?.field, "sale_date");
});

test("isian dasar Edit Pesanan menyebut nama kolom form", async () => {
  const { checkOrderEditBasics } = await import("../src/lib/saleForm.ts");
  const max = "2026-12-22";
  const ok = { buyerName: "Rina", notes: "", saleDate: "2026-12-21" };
  assert.equal(checkOrderEditBasics(ok, max), null);
  assert.deepEqual(checkOrderEditBasics({ ...ok, buyerName: "" }, max), { message: "Nama pemesan wajib diisi (maks. 80 huruf).", field: "buyer_name" });
  assert.deepEqual(checkOrderEditBasics({ ...ok, notes: "x".repeat(201) }, max), { message: "Keterangan maksimal 200 huruf.", field: "notes" });
  assert.deepEqual(checkOrderEditBasics({ ...ok, saleDate: "2026-12-23" }, max), { message: "Tanggal pesanan tidak valid.", field: "sale_date" });
});

test("Nama & harga varian: kesalahan menunjuk ke baris pilihan yang salah", async () => {
  const { readSharedChoices } = await import("../src/lib/sharedVariants.ts");
  const ok = readSharedChoices(["Normal", "Double"], ["0", "5000"], 2);
  assert.deepEqual(ok.choices, [{ name: "Normal", price: 0 }, { name: "Double", price: 5000 }]);
  assert.deepEqual(readSharedChoices(["Normal", "Double"], ["0", "abc"], 2).error, {
    message: "Isi tambahan harga dalam rupiah. Gunakan 0 jika sudah termasuk.", field: "choice_price", index: 1,
  });
  assert.deepEqual(readSharedChoices(["Normal", " "], ["0", "0"], 2).error, {
    message: "Gunakan nama pilihan yang singkat dan harga antara Rp0 dan Rp10.000.000.", field: "choice_name", index: 1,
  });
  assert.deepEqual(readSharedChoices(["Normal", "normal"], ["0", "0"], 2).error, {
    message: "Setiap pilihan dalam grup perlu nama yang berbeda.", field: "choice_name", index: 1,
  });
  assert.deepEqual(readSharedChoices(["Normal"], ["0"], 2).error, { message: "Lengkapi nama dan harga setiap pilihan." });
});

const settingsForm = (fields) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return form;
};

test("Limit pemesanan: angka di luar 1–9999 menunjuk ke kolom limit", async () => {
  const { readLimitForm } = await import("../src/lib/orderSettingsForm.ts");
  const error = { message: "Limit harus bilangan bulat 1–9999 cup.", field: "limit" };
  for (const limit of ["", "0", "10000", "2.5", "abc"]) assert.deepEqual(readLimitForm(settingsForm({ limit })), { error });
  assert.deepEqual(readLimitForm(settingsForm({})), { error });
  assert.deepEqual(readLimitForm(settingsForm({ limit: "9999" })), { limit: 9999 });
  // "Tanpa limit": kolom angka nonaktif dan tidak ikut terkirim.
  assert.deepEqual(readLimitForm(settingsForm({ unlimited: "on" })), { limit: null });
});

test("Hari buka: tanpa centang menunjuk ke kotak hari pertama", async () => {
  const { readOpenDaysForm } = await import("../src/lib/orderSettingsForm.ts");
  assert.deepEqual(readOpenDaysForm(settingsForm({})), { error: { message: "Pilih minimal satu hari buka.", field: "day_1" } });
  assert.deepEqual(readOpenDaysForm(settingsForm({ day_0: "on", day_3: "on" })), { days: [3, 0] });
});

test("Jam pemesanan: jam yang tidak valid menunjuk ke kolom jamnya", async () => {
  const { readHoursForm } = await import("../src/lib/orderSettingsForm.ts");
  assert.deepEqual(readHoursForm(settingsForm({ cutoff: "25:00", close: "21:00" })), {
    error: { message: "Batas jam pesan hari ini tidak valid", field: "cutoff" },
  });
  assert.deepEqual(readHoursForm(settingsForm({ cutoff: "10:00", close: "" })), {
    error: { message: "Batas jam pesan besok tidak valid", field: "close" },
  });
  assert.deepEqual(readHoursForm(settingsForm({ cutoff: "10:00", close: "21:00", no_cutoff: "on" })), {
    hours: { close: "21:00", enabled: true },
    cutoff: { time: "10:00", enabled: false },
  });
});

test("batas isian tanpa pesan sendiri dijelaskan dalam Bahasa Indonesia", async () => {
  const { firstIssue } = await import("../src/lib/flash.ts");
  const { z } = await import("zod");
  const message = (schema, value) => firstIssue(schema.safeParse(value).error);
  const price = z.coerce.number().int("Harga harus bilangan bulat").min(0, "Harga tidak boleh negatif").max(10_000_000);
  assert.equal(message(price, "99999999"), "Maksimal 10.000.000");
  // Pesan yang ditulis di skema tetap dipakai.
  assert.equal(message(price, "-1"), "Harga tidak boleh negatif");
  assert.equal(message(price, "1.5"), "Harga harus bilangan bulat");
  assert.equal(message(price, "abc"), "Isi dengan angka");
  const sort = z.coerce.number().int().min(0).max(999);
  assert.equal(message(sort, "1000"), "Maksimal 999");
  assert.equal(message(sort, "-1"), "Minimal 0");
  assert.equal(message(sort, "1.5"), "Isi dengan bilangan bulat");
  assert.equal(message(z.string().max(80), "x".repeat(81)), "Maksimal 80 huruf");
  assert.equal(message(z.string().min(1), ""), "Wajib diisi");
  assert.equal(message(z.string(), undefined), "Wajib diisi");
  assert.equal(message(z.array(z.number()).max(1), [1, 2]), "Maksimal 1 pilihan");
  assert.equal(message(z.enum(["a"]), "b"), "Isian belum sesuai");
});
