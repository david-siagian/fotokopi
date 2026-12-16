import { shiftDate, TIMEZONE, todayWIB } from "./format";

/** Jam buka-tutup pemesanan (WIB). Bila `enabled` false, pemesanan terbuka sepanjang waktu. */
export type OrderHours = { enabled: boolean; open: string; close: string };

export const DEFAULT_ORDER_HOURS: OrderHours = { enabled: true, open: "06:00", close: "21:00" };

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

/** Batas jam pesan untuk hari ini (WIB) bila admin belum mengaturnya. */
export const DEFAULT_TODAY_CUTOFF = "10:00";

/** Hari buka mingguan: 0 = Minggu … 6 = Sabtu (sesuai Date.getUTCDay). */
export const DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
/** Urutan tampil: Senin–Minggu. */
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
export const isOpenDay = (iso: string, openDays: number[]) => openDays.includes(weekdayOf(iso));
export const openDaysText = (openDays: number[]) => DAY_ORDER.filter((d) => openDays.includes(d)).map((d) => DAY_NAMES[d]).join(", ");

/** Hari yang dipesan: "today" = dibuat hari ini, "tomorrow" = dibuat besok. */
export type OrderDay = "today" | "tomorrow";

export type DayState = { open: true } | { open: false; title: string; detail: string };

function nowMinutes(now: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(now);
  return Number(parts.find((p) => p.type === "hour")!.value) * 60 + Number(parts.find((p) => p.type === "minute")!.value);
}

/**
 * Status pemesanan untuk satu hari. Besok mengikuti jam buka-tutup umum; hari ini
 * buka sejak 00.00 sampai batas jam pesan hari ini.
 */
export function dayState(day: OrderDay, h: OrderHours, todayCutoff: string | null, now = new Date(), openDays: number[] = ALL_DAYS): DayState {
  const date = shiftDate(todayWIB(now), day === "today" ? 0 : 1);
  if (!isOpenDay(date, openDays)) {
    return {
      open: false,
      title: `Toko tutup ${day === "today" ? "hari ini" : "besok"} (${DAY_NAMES[weekdayOf(date)]})`,
      detail: `Toko buka hari ${openDaysText(openDays)}.`,
    };
  }
  const gate = orderState(h, now);
  if (day === "tomorrow") {
    return gate.open
      ? { open: true }
      : { open: false, title: "Pesanan untuk besok sudah ditutup", detail: `Buka lagi ${gate.reopenDay} jam ${dotTime(gate.reopenAt)} WIB ya.` };
  }
  // Pesan hari ini selalu buka sejak 00.00 sampai batas jam pesan hari ini (tidak mengikuti jam buka umum).
  if (todayCutoff === null || nowMinutes(now) < toMin(todayCutoff)) return { open: true };
  return { open: false, title: "Pesanan untuk hari ini sudah ditutup", detail: `Pesanan hari ini ditutup jam ${dotTime(todayCutoff)} WIB.` };
}

export const dayClosedMessage = (s: Extract<DayState, { open: false }>) => `${s.title}. ${s.detail}`;
