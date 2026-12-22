// Baca form di halaman Pengaturan. Kesalahan menyebut nama kolomnya supaya pesan tampil di dekat kolom itu.
import type { FieldRef } from "./formErrors.ts";
import { DAY_ORDER, isHHMM, type OrderHours } from "./orderHours";

type Rejected = { error: { message: string } & FieldRef };

/** Limit cup per hari; null = tanpa limit. */
export function readLimitForm(form: FormData): { limit: number | null } | Rejected {
  if (form.get("unlimited") === "on") return { limit: null };
  const limit = Number(form.get("limit"));
  if (!Number.isInteger(limit) || limit < 1 || limit > 9999) return { error: { message: "Limit harus bilangan bulat 1–9999 cup.", field: "limit" } };
  return { limit };
}

export function readOpenDaysForm(form: FormData): { days: number[] } | Rejected {
  const days = DAY_ORDER.filter((d) => form.get(`day_${d}`) === "on");
  if (!days.length) return { error: { message: "Pilih minimal satu hari buka.", field: `day_${DAY_ORDER[0]}` } };
  return { days };
}

export function readHoursForm(form: FormData): { hours: OrderHours; cutoff: { time: string; enabled: boolean } } | Rejected {
  const cutoff = form.get("cutoff");
  const close = form.get("close");
  if (!isHHMM(cutoff)) return { error: { message: "Batas jam pesan hari ini tidak valid", field: "cutoff" } };
  if (!isHHMM(close)) return { error: { message: "Batas jam pesan besok tidak valid", field: "close" } };
  return {
    hours: { close, enabled: form.get("no_hour_limit") !== "on" },
    cutoff: { time: cutoff, enabled: form.get("no_cutoff") !== "on" },
  };
}
