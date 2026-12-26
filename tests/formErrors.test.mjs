import assert from "node:assert/strict";
import test from "node:test";
import { checkRecipeRows, inlineFormError, validityMessage, wantsInlineError } from "../src/lib/formErrors.ts";

const rows = (...r) => ({ names: r.map((x) => x[0]), qtys: r.map((x) => x[1]), units: r.map((x) => x[2] ?? "gram") });

test("blank ingredient rows are skipped and decimals are kept", () => {
  const r = checkRecipeRows(rows(["Espresso", "2"], ["", ""], ["Susu", "0.5", "ml"]));
  assert.deepEqual(r, { rows: [{ name: "Espresso", qty: 2, unit: "gram" }, { name: "Susu", qty: 0.5, unit: "ml" }] });
});

test("an ingredient without its quantity points at that row's quantity", () => {
  assert.deepEqual(checkRecipeRows(rows(["Espresso", "2"], ["Gula", ""])), { error: { message: "Takaran wajib diisi", field: "qty", index: 1 } });
});

test("a quantity without an ingredient name points at the name", () => {
  assert.deepEqual(checkRecipeRows(rows(["", "5"])), { error: { message: "Nama bahan wajib diisi", field: "name", index: 0 } });
});

test("zero or non-numeric quantities are rejected", () => {
  assert.equal(checkRecipeRows(rows(["Gula", "0"])).error.message, "Takaran harus lebih dari 0");
  assert.equal(checkRecipeRows(rows(["Gula", "abc"])).error.message, "Takaran harus berupa angka");
  assert.equal(checkRecipeRows(rows(["Gula", "100001"])).error.message, "Takaran maksimal 100.000");
});

test("only forms sent from a dialog get the error back inside the form", () => {
  const fromDialog = new Request("https://x/", { method: "POST", headers: { "x-form-dialog": "1" } });
  assert.equal(wantsInlineError(fromDialog), true);
  assert.equal(wantsInlineError(new Request("https://x/", { method: "POST" })), false);
});

test("the inline error response carries the message and the field", async () => {
  const res = inlineFormError("Takaran wajib diisi", { field: "qty", index: 1 });
  assert.equal(res.status, 422);
  assert.deepEqual(await res.json(), { error: "Takaran wajib diisi", field: "qty", index: 1 });
});

test("browser validation problems get Indonesian messages", () => {
  const ok = { valueMissing: false, badInput: false, rangeUnderflow: false, rangeOverflow: false, tooLong: false, typeMismatch: false, stepMismatch: false };
  assert.equal(validityMessage({ ...ok, valueMissing: true }, {}), "Wajib diisi");
  assert.equal(validityMessage({ ...ok, badInput: true }, {}), "Isi dengan angka");
  assert.equal(validityMessage({ ...ok, rangeUnderflow: true }, { min: "1" }), "Minimal 1");
  assert.equal(validityMessage({ ...ok, rangeOverflow: true }, { max: "9999" }), "Maksimal 9999");
});

test("the inline error response sends only the field position along with the message", async () => {
  const { error } = checkRecipeRows(rows(["Gula", ""]));
  assert.deepEqual(await inlineFormError(error.message, error).json(), { error: "Takaran wajib diisi", field: "qty", index: 0 });
});

test("an inline error can point to a menu row and clear when its conflicting choice is changed", async () => {
  const clearOn = { field: "pilihan-862", index: 1 };
  const res = inlineFormError("Pilihan Oat Milk sudah ada.", { field: "enabled", index: 0, clearOn });
  assert.deepEqual(await res.json(), {
    error: "Pilihan Oat Milk sudah ada.",
    field: "enabled",
    index: 0,
    clearOn,
  });
});
