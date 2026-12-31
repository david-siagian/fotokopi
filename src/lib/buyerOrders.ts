/**
 * Dipakai di browser: pesanan milik pembeli yang belum diambil, diingat di perangkatnya,
 * dan langganan notifikasi "pesanan siap" untuk pesanan itu.
 */
export type BuyerOrder = {
  token: string;
  at: number;
  /** Notifikasi sudah aktif untuk pesanan ini. */
  on?: boolean;
  /** Pembeli memilih "Nanti": jangan diajak lagi untuk pesanan ini. */
  later?: boolean;
};

const KEY = "fk_buyer_orders";
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const MAX = 5;

export function buyerOrders(): BuyerOrder[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]") as BuyerOrder[];
    return list.filter((o) => o.token && Date.now() - o.at < MAX_AGE);
  } catch {
    return [];
  }
}

function save(list: BuyerOrder[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
  } catch {}
}

export function rememberOrder(token: string) {
  const list = buyerOrders();
  if (!list.some((o) => o.token === token)) save([...list, { token, at: Date.now() }]);
}

export const updateOrder = (token: string, patch: Partial<BuyerOrder>) =>
  save(buyerOrders().map((o) => (o.token === token ? { ...o, ...patch } : o)));

export const forgetOrder = (token: string) => save(buyerOrders().filter((o) => o.token !== token));

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Minta izin (harus dari ketukan bila belum pernah diizinkan) lalu daftarkan perangkat ini. false = izin ditolak. */
export async function subscribeOrder(token: string): Promise<boolean> {
  const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  if (perm !== "granted") return false;
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { publicKey } = (await (await fetch("/notifikasi")).json()) as { publicKey: string };
    const key = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  }
  const res = await fetch("/notifikasi", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, ...sub.toJSON() }),
  });
  if (!res.ok) throw new Error(String(res.status));
  updateOrder(token, { on: true });
  return true;
}
