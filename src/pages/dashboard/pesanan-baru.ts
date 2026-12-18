import type { APIRoute } from "astro";
import { getDb } from "../../db/client";
import { getNewOnlineOrders } from "../../db/queries";

/** Dipolling Layout untuk notifikasi pesanan baru. Wajib login (middleware melindungi /dashboard). */
export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.user) return new Response(null, { status: 401 });
  const raw = Number(url.searchParams.get("since"));
  const since = Number.isInteger(raw) && raw >= 0 ? raw : -1;
  // Tanpa patokan (kunjungan pertama): hanya kembalikan patokan, jangan banjiri notifikasi lama.
  const data = await getNewOnlineOrders(getDb(), since < 0 ? Number.MAX_SAFE_INTEGER : since);
  return new Response(JSON.stringify(since < 0 ? { maxId: data.maxId, orders: [] } : data), {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
};
