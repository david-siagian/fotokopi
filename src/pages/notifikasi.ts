import type { APIRoute } from "astro";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "../db/client";
import { orderPushSubscriptions, sales } from "../db/schema";
import { getVapidKeys } from "../lib/pushNotify";

// Langganan push pembeli (tanpa login). Hak berlangganan = memegang token pesanannya sendiri.
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** Hanya layanan push resmi browser, supaya server tidak bisa disuruh mengirim ke alamat sembarang. */
const PUSH_HOSTS = ["fcm.googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com"];
const MAX_PER_ORDER = 5;

function isPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && value.length <= 1000 && PUSH_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/** Tanpa parameter: kunci publik push. ?pesanan=<token>: status pesanan milik pemegang token. */
export const GET: APIRoute = async ({ url }) => {
  const token = url.searchParams.get("pesanan");
  if (token === null) return json({ publicKey: (await getVapidKeys(getDb())).publicKey });
  if (!token || token.length > 50) return json({ error: "invalid" }, 400);
  const rows = await getDb()
    .select({ name: sales.itemName, qty: sales.qty, readyAt: sales.readyAt })
    .from(sales)
    .where(and(eq(sales.notifyToken, token), isNull(sales.cancelledAt)));
  // Tidak ada baris aktif: pesanan dibatalkan atau dihapus.
  if (!rows.length) return json({ status: "gone" });
  if (rows.some((r) => !r.readyAt)) return json({ status: "waiting" });
  return json({ status: "ready", items: rows.map((r) => `${r.qty}× ${r.name}`).join(", ") });
};

export const POST: APIRoute = async ({ request }) => {
  const b = (await request.json().catch(() => null)) as
    | { token?: unknown; endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
    | null;
  const token = typeof b?.token === "string" ? b.token : "";
  const endpoint = typeof b?.endpoint === "string" ? b.endpoint : "";
  const p256dh = typeof b?.keys?.p256dh === "string" ? b.keys.p256dh : "";
  const auth = typeof b?.keys?.auth === "string" ? b.keys.auth : "";
  if (!token || token.length > 50 || !isPushEndpoint(endpoint) || !p256dh || p256dh.length > 200 || !auth || auth.length > 100) {
    return json({ error: "invalid" }, 400);
  }
  const db = getDb();
  const [order] = await db.select({ id: sales.id }).from(sales).where(eq(sales.notifyToken, token)).limit(1);
  if (!order) return json({ error: "not_found" }, 404);
  const existing = await db.select({ endpoint: orderPushSubscriptions.endpoint }).from(orderPushSubscriptions).where(eq(orderPushSubscriptions.token, token));
  if (existing.length >= MAX_PER_ORDER && !existing.some((s) => s.endpoint === endpoint)) return json({ error: "limit" }, 429);
  await db
    .insert(orderPushSubscriptions)
    .values({ token, endpoint, p256dh, auth })
    .onConflictDoUpdate({ target: [orderPushSubscriptions.token, orderPushSubscriptions.endpoint], set: { p256dh, auth } });
  return json({ ok: true });
};
