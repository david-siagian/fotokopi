import assert from "node:assert/strict";
import test from "node:test";
import { takeFlash } from "../src/lib/flash.ts";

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

const page = (dest) => new Request("https://fotokopi.party/dashboard/resep", { headers: dest ? { "sec-fetch-dest": dest } : {} });

test("the GET a submit fetch follows leaves the message for the page load after it", () => {
  const cookies = fakeCookies();
  setFlash(cookies, { type: "error", message: "Takaran harus lebih dari 0" });

  assert.equal(takeFlash(cookies, page("empty")), null);
  assert.deepEqual(takeFlash(cookies, page("document")), { type: "error", message: "Takaran harus lebih dari 0" });
  assert.equal(takeFlash(cookies, page("document")), null);
});

test("a browser that sends no Sec-Fetch-Dest still shows the message once", () => {
  const cookies = fakeCookies();
  setFlash(cookies, { type: "success", message: "Tersimpan." });

  assert.deepEqual(takeFlash(cookies, page(null)), { type: "success", message: "Tersimpan." });
  assert.equal(takeFlash(cookies, page(null)), null);
});
