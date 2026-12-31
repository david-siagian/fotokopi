import assert from "node:assert/strict";
import test from "node:test";
import { issueField, rejectForm, takeFlash } from "../src/lib/flash.ts";

function fakeCookies() {
  const jar = new Map();
  return {
    jar,
    set: (name, value) => jar.set(name, value),
    get: (name) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    delete: (name) => jar.delete(name),
  };
}

// Sama dengan isi cookie yang ditulis setFlash.
const setFlash = (cookies, flash) => cookies.set("fk_flash", JSON.stringify(flash));

const page = (mode, dest) =>
  new Request("https://fotokopi.party/dashboard/resep", { headers: { ...(mode && { "sec-fetch-mode": mode }), ...(dest && { "sec-fetch-dest": dest }) } });

test("the GET a submit fetch follows leaves the message for the page load after it", () => {
  const cookies = fakeCookies();
  setFlash(cookies, { type: "error", message: "Takaran harus lebih dari 0" });

  assert.equal(takeFlash(cookies, page("cors", "empty")), null);
  assert.deepEqual(takeFlash(cookies, page("navigate", "document")), { type: "error", message: "Takaran harus lebih dari 0" });
  assert.equal(takeFlash(cookies, page("navigate", "document")), null);
});

test("a browser that sends no Sec-Fetch headers still shows the message once", () => {
  const cookies = fakeCookies();
  setFlash(cookies, { type: "success", message: "Tersimpan." });

  assert.deepEqual(takeFlash(cookies, page(null)), { type: "success", message: "Tersimpan." });
  assert.equal(takeFlash(cookies, page(null)), null);
});

test("a rejected form from a dialog is answered in place and leaves no flash behind", async () => {
  const cookies = fakeCookies();
  const astro = {
    request: new Request("https://x/dashboard/resep", { method: "POST", headers: { "x-form-dialog": "1" } }),
    cookies,
    redirect: () => assert.fail("must not redirect"),
  };
  const res = rejectForm(astro, "Takaran wajib diisi", "/dashboard/resep", { field: "qty", index: 0 });
  assert.equal(res.status, 422);
  assert.deepEqual(await res.json(), { error: "Takaran wajib diisi", field: "qty", index: 0 });
  assert.equal(cookies.jar.size, 0);
});

test("a schema key is mapped to the form field it came from", () => {
  const error = { issues: [{ message: "Tanggal wajib diisi", path: ["expenseDate"] }] };
  assert.deepEqual(issueField(error, { expenseDate: "expense_date" }), { field: "expense_date" });
  assert.deepEqual(issueField({ issues: [{ message: "x", path: ["name"] }] }), { field: "name" });
  assert.equal(issueField({ issues: [{ message: "x", path: [] }] }), undefined);
});

test("a page load passed on by the service worker still shows the message", () => {
  const value = JSON.stringify({ type: "success", message: "Pesanan diterima." });
  const cookies = { get: () => ({ value }), delete: () => {} };
  assert.deepEqual(takeFlash(cookies, page("navigate", "empty")), JSON.parse(value));
});
