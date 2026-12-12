import { defineMiddleware } from "astro:middleware";
import { getDb } from "./db/client";
import { getSessionUser, SESSION_COOKIE } from "./lib/auth";

/** Halaman yang wajib login. Halaman publik (mis. pemesanan kopi nanti) tidak masuk sini. */
const PROTECTED = ["/dashboard"];

export const onRequest = defineMiddleware(async (ctx, next) => {
  const token = ctx.cookies.get(SESSION_COOKIE)?.value;
  ctx.locals.user = token ? await getSessionUser(getDb(), token) : null;

  const path = ctx.url.pathname;
  if (PROTECTED.some((p) => path === p || path.startsWith(`${p}/`)) && !ctx.locals.user) {
    return ctx.redirect(`/login?next=${encodeURIComponent(path + ctx.url.search)}`);
  }
  const res = await next();
  // Halaman admin & login jangan disimpan di cache/bfcache: setelah keluar, tombol Kembali
  // tidak boleh memperlihatkan halaman dashboard lama.
  if (path === "/login" || path === "/daftar" || PROTECTED.some((p) => path === p || path.startsWith(`${p}/`))) {
    res.headers.set("Cache-Control", "no-store");
  }
  return res;
});
