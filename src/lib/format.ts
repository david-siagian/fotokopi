export const TIMEZONE = "Asia/Jakarta";

const rupiahFmt = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});
const numberFmt = new Intl.NumberFormat("id-ID");
const percentFmt = new Intl.NumberFormat("id-ID", { style: "percent", maximumFractionDigits: 1 });
const todayWibFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const weekdayFmt = new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", weekday: "long" });
const shortDateFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
});
const fullDateFmt = new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", dateStyle: "full" });
const timeWibFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
});

export const rupiah = (n: number) => rupiahFmt.format(n);

export const number = (n: number) => numberFmt.format(n);

export const percent = (n: number) => percentFmt.format(n);

/** Tanggal hari ini di WIB, format YYYY-MM-DD. */
export function todayWIB(now = new Date()): string {
  return todayWibFmt.format(now);
}

export function isIsoDate(s: string | null | undefined): s is string {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function shiftDate(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "Jumat" */
export function weekdayName(iso: string): string {
  return weekdayFmt.format(new Date(`${iso}T00:00:00Z`));
}

/** "11 Des 2026" */
export function shortDate(iso: string): string {
  return shortDateFmt.format(new Date(`${iso}T00:00:00Z`));
}

export function fullDate(iso: string): string {
  return fullDateFmt.format(new Date(`${iso}T00:00:00Z`));
}

export function timeWIB(d: Date): string {
  return timeWibFmt.format(d);
}
