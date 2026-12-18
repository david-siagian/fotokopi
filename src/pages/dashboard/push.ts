import type { APIRoute } from "astro";
import { eq } from "drizzle-orm";
import { getDb } from "../../db/client";
import { pushSubscriptions } from "../../db/schema";
import { getVapidKeys } from "../../lib/pushNotify";

// Langganan push perangkat admin. Hanya untuk yang sudah login (middleware melindungi /dashboard).
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.user) return json({}, 401);
  return json({ publicKey: (await getVapidKeys(getDb())).publicKey });
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return json({}, 401);
  const b = (await request.json().catch(() => null)) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const endpoint = typeof b?.endpoint === "string" ? b.endpoint : "";
  const p256dh = typeof b?.keys?.p256dh === "string" ? b.keys.p256dh : "";
  const auth = typeof b?.keys?.auth === "string" ? b.keys.auth : "";
  if (!endpoint.startsWith("https://") || endpoint.length > 1000 || !p256dh || p256dh.length > 200 || !auth || auth.length > 100) return json({ error: "invalid" }, 400);
  await getDb()
    .insert(pushSubscriptions)
    .values({ userId: locals.user.id, endpoint, p256dh, auth })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: locals.user.id, p256dh, auth } });
  return json({ ok: true });
};

export const DELETE: APIRoute = async ({ request, locals }) => {
  if (!locals.user) return json({}, 401);
  const b = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof b?.endpoint === "string") await getDb().delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, b.endpoint));
  return json({ ok: true });
};
