import { defineMiddleware } from "astro:middleware";
import { getDb } from "./db/client";
import { getSessionAndPending, getSessionUser, SESSION_COOKIE } from "./lib/auth";
import { todayWIB } from "./lib/format";

/** Halaman yang wajib login. Halaman publik (mis. pemesanan kopi nanti) tidak masuk sini. */
const PROTECTED = ["/dashboard"];

export const onRequest = defineMiddleware(async (ctx, next) => {
  const token = ctx.cookies.get(SESSION_COOKIE)?.value;
  const path = ctx.url.pathname;
  const isProtected = PROTECTED.some((p) => path === p || path.startsWith(`${p}/`));
  if (token && isProtected) {
    // Sesi + lencana pesanan dalam satu perjalanan D1; Layout memakai ctx.locals.pending.
    const r = await getSessionAndPending(getDb(), token, todayWIB());
    ctx.locals.user = r.user;
    ctx.locals.pending = r.pending;
  } else {
    ctx.locals.user = token ? await getSessionUser(getDb(), token) : null;
  }

  if (PROTECTED.some((p) => path === p || path.startsWith(`${p}/`)) && !ctx.locals.user) {
    return ctx.redirect(`/login?next=${encodeURIComponent(path + ctx.url.search)}`);
  }
  const res = await next();
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "same-origin");
  // Halaman admin & login jangan disimpan di cache/bfcache: setelah keluar, tombol Kembali
  // tidak boleh memperlihatkan halaman dashboard lama.
  if (path === "/login" || path === "/daftar" || isProtected) {
    res.headers.set("Cache-Control", "no-store");
  }
  return res;
});
