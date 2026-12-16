import { isIsoDate, shiftDate } from "./format";

export const MAX_PICKUP_DAYS = 30;
export const lastPickupDate = (today: string) => shiftDate(today, MAX_PICKUP_DAYS);

export function isPickupDate(date: string | null | undefined, today: string): date is string {
  return isIsoDate(date) && date >= today && date <= lastPickupDate(today);
}

export function pickupDay(date: string, today: string) {
  return date === today ? "today" : date === shiftDate(today, 1) ? "tomorrow" : "scheduled";
}

export function pickupUrl(date: string, today: string) {
  const day = pickupDay(date, today);
  return day === "today" ? "/?hari=ini" : day === "tomorrow" ? "/?hari=besok" : `/?date=${date}`;
}

export function submittedPickupDate(form: FormData, today: string) {
  const date = form.get("order_date");
  if (date === null && form.get("order_day") !== "scheduled") {
    // Form yang masih terbuka sebelum rilis menyimpan pilihan Hari ini/Besok.
    return form.get("order_day") === "today" ? today : shiftDate(today, 1);
  }
  return typeof date === "string" && isPickupDate(date, today) ? date : null;
}
