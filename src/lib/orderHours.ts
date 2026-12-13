import { TIMEZONE } from "./format";

/** Jam buka-tutup pemesanan (WIB). Bila `enabled` false, pemesanan terbuka sepanjang waktu. */
export type OrderHours = { enabled: boolean; open: string; close: string };

export const DEFAULT_ORDER_HOURS: OrderHours = { enabled: false, open: "06:00", close: "21:00" };

export const isHHMM = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
/** "06:00" → "06.00" */
export const dotTime = (s: string) => s.replace(":", ".");

export type OrderState = { open: true } | { open: false; reopenDay: "hari ini" | "besok"; reopenAt: string };

export function orderState(h: OrderHours, now = new Date()): OrderState {
  if (!h.enabled || h.open === h.close) return { open: true };
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(now);
  const m = Number(parts.find((p) => p.type === "hour")!.value) * 60 + Number(parts.find((p) => p.type === "minute")!.value);
  const o = toMin(h.open);
  const c = toMin(h.close);
  const isOpen = o < c ? m >= o && m < c : m >= o || m < c;
  if (isOpen) return { open: true };
  // Tutup: jam buka berikutnya masih hari ini bila belum lewat (mis. dini hari / jendela lewat tengah malam).
  return { open: false, reopenDay: m < o ? "hari ini" : "besok", reopenAt: h.open };
}

export const closedMessage = (s: Extract<OrderState, { open: false }>) =>
  `Pemesanan sudah tutup dan akan dibuka kembali ${s.reopenDay} pukul ${dotTime(s.reopenAt)} WIB.`;
