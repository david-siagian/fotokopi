import type { AstroCookies } from "astro";
import { inlineFormError, wantsInlineError, type ErrorLocation, type FieldRef } from "./formErrors.ts";

/** Pesan satu kali tampil (setelah redirect POST → GET). `amount`: total pesanan publik untuk QRIS bernominal. */
export type Flash = { type: "success" | "error"; message: string; amount?: number; notifyToken?: string; reviewCart?: boolean; pickupError?: boolean };
const COOKIE = "fk_flash";

export function setFlash(cookies: AstroCookies, flash: Flash) {
  cookies.set(COOKIE, JSON.stringify(flash), { path: "/", httpOnly: true, secure: import.meta.env.PROD, sameSite: "lax", maxAge: 60 });
}

/**
 * Pesan hanya diambil saat halaman benar-benar dimuat. Handler submit di Layout mengikuti redirect
 * lewat fetch (Sec-Fetch-Mode bukan "navigate") lalu membuang HTML-nya dan memuat ulang halaman; GET
 * fetch itu tidak boleh menghapus pesan. Yang diperiksa mode, bukan Sec-Fetch-Dest: saat navigasi
 * diteruskan service worker, browser mengirim Dest "empty". Browser tanpa header ini dianggap memuat halaman.
 */
export function takeFlash(cookies: AstroCookies, request: Request): Flash | null {
  const mode = request.headers.get("sec-fetch-mode");
  if (mode && mode !== "navigate") return null;
  const raw = cookies.get(COOKIE)?.value;
  if (!raw) return null;
  cookies.delete(COOKIE, { path: "/" });
  try {
    return JSON.parse(raw) as Flash;
  } catch {
    return null;
  }
}

export function firstIssue(error: { issues: { message: string }[] }) {
  return error.issues[0]?.message ?? "Input tidak valid";
}

/** Field form untuk isu zod pertama; `names` memetakan kunci skema yang berbeda dari nama field form. */
export function issueField(error: { issues: { path: PropertyKey[] }[] }, names: Record<string, string> = {}): FieldRef | undefined {
  const key = error.issues[0]?.path[0];
  return typeof key === "string" ? { field: names[key] ?? key } : undefined;
}

/**
 * Tolak isian form. Form dari dalam dialog (header dari handler submit Layout) dijawab JSON 422 supaya
 * pesannya tampil di dalam dialog, dekat field yang salah, tanpa menutup dialog. Selain itu: flash lalu redirect.
 */
export function rejectForm(
  astro: { request: Request; cookies: AstroCookies; redirect: (path: string) => Response },
  message: string,
  redirectTo: string,
  at?: ErrorLocation,
) {
  if (wantsInlineError(astro.request)) return inlineFormError(message, at);
  setFlash(astro.cookies, { type: "error", message });
  return astro.redirect(redirectTo);
}
