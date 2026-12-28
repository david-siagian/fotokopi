import { isIsoDate, shiftDate, shortDate, TIMEZONE, todayWIB, weekdayName } from "./format";
import { holidayOn } from "./holidays";

export const ORDER_DAYS_AHEAD = 7;

/** Batas jam pesan besok (WIB). Buka sejak 00.00 sampai `close`; bila `enabled` false, terbuka sepanjang waktu. */
export type OrderHours = { enabled: boolean; close: string };

export const DEFAULT_ORDER_HOURS: OrderHours = { enabled: true, close: "21:00" };

export const isHHMM = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
/** "06:00" → "06.00" */
export const dotTime = (s: string) => s.replace(":", ".");

export type OrderState = { open: true } | { open: false; reopenDay: "besok"; reopenAt: string };

export function orderState(h: OrderHours, now = new Date()): OrderState {
  if (!h.enabled || nowMinutes(now) < toMin(h.close)) return { open: true };
  return { open: false, reopenDay: "besok", reopenAt: "00:00" };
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

export type DayState = { open: true } | { open: false; title: string; detail: string; holiday?: true };
export type OrderDateOverride = "open" | "closed";

export type OrderDateSettings = {
  hours: OrderHours;
  todayCutoff: { enabled: boolean; time: string };
  openDays: number[];
  closeOnHolidays: boolean;
  dateOverrides: ReadonlyMap<string, OrderDateOverride>;
};

export function orderDateInRange(date: string | null | undefined, today: string): date is string {
  return isIsoDate(date) && date >= today && date <= shiftDate(today, ORDER_DAYS_AHEAD);
}

export function resolveOrderDate(date: FormDataEntryValue | null, legacyDay: FormDataEntryValue | null, today: string) {
  if (date === null) {
    if (legacyDay === "today") return today;
    if (legacyDay === "tomorrow") return shiftDate(today, 1);
  }
  return typeof date === "string" && orderDateInRange(date, today) ? date : null;
}

export function orderDateLabel(date: string, today: string) {
  if (date === today) return "hari ini";
  if (date === shiftDate(today, 1)) return "besok";
  return `${weekdayName(date)}, ${shortDate(date)}`;
}

function nowMinutes(now: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(now);
  return Number(parts.find((p) => p.type === "hour")!.value) * 60 + Number(parts.find((p) => p.type === "minute")!.value);
}

/** Hari ini dan besok memakai batas jam masing-masing. Tanggal lain hanya mengikuti kalender toko. */
export function dateState(date: string, settings: OrderDateSettings, now = new Date()): DayState {
  const today = todayWIB(now);
  if (!orderDateInRange(date, today)) {
    return {
      open: false,
      title: "Tanggal pesanan tidak valid",
      detail: `Pilih tanggal dari hari ini sampai ${ORDER_DAYS_AHEAD} hari ke depan.`,
    };
  }
  const override = settings.dateOverrides.get(date);
  if (override === "closed") {
    return { open: false, title: `Toko tutup ${orderDateLabel(date, today)}`, detail: "Silakan pilih tanggal lain." };
  }
  if (override !== "open") {
    if (!isOpenDay(date, settings.openDays)) {
      const relative = date === today || date === shiftDate(today, 1);
      return {
        open: false,
        title: relative
          ? `Toko tutup ${orderDateLabel(date, today)} (${weekdayName(date)})`
          : `Toko tutup ${orderDateLabel(date, today)}`,
        detail: `Toko buka hari ${openDaysText(settings.openDays)}.`,
      };
    }
    const holiday = settings.closeOnHolidays ? holidayOn(date) : undefined;
    if (holiday) {
      return {
        open: false,
        title: `Kedai libur ${weekdayName(date)}, ${shortDate(date)} (${holiday.name})`,
        detail: holiday.kind === "libur" ? "Libur nasional." : "Cuti bersama.",
        holiday: true,
      };
    }
  }
  const { hours, todayCutoff } = settings;
  if (date === today && todayCutoff.enabled && nowMinutes(now) >= toMin(todayCutoff.time)) {
    return { open: false, title: "Pesanan untuk hari ini sudah ditutup", detail: `Pesanan hari ini ditutup jam ${dotTime(todayCutoff.time)} WIB.` };
  }
  if (date === shiftDate(today, 1) && !orderState(hours, now).open) {
    return { open: false, title: "Pesanan untuk besok sudah ditutup", detail: `Pesanan besok ditutup jam ${dotTime(hours.close)} WIB.` };
  }
  return { open: true };
}

export function dayState(day: OrderDay, hours: OrderHours, todayCutoff: string | null, now = new Date(), openDays: number[] = ALL_DAYS): DayState {
  return dateState(shiftDate(todayWIB(now), day === "today" ? 0 : 1), {
    hours,
    todayCutoff: { enabled: todayCutoff !== null, time: todayCutoff ?? DEFAULT_TODAY_CUTOFF },
    openDays,
    closeOnHolidays: false,
    dateOverrides: new Map(),
  }, now);
}

export const dayClosedMessage = (s: Extract<DayState, { open: false }>) => `${s.title}. ${s.detail}`;

export function orderCapacityMessage(remaining: number | null, cups: number): string | null {
  if (remaining === null) return null;
  if (remaining <= 0) return "Tanggal ini sudah penuh. Pilih tanggal lain.";
  if (cups > remaining) return `Tersisa ${remaining} gelas. Kurangi jumlah atau pilih tanggal lain.`;
  return null;
}
