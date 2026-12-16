import type { AstroCookies } from "astro";

/** Pesan satu kali tampil (setelah redirect POST → GET). */
/** `amount`: total pesanan publik dalam rupiah, untuk QRIS bernominal di layar sukses. */
export type Flash = { type: "success" | "error"; message: string; amount?: number };
const COOKIE = "fk_flash";

export function setFlash(cookies: AstroCookies, flash: Flash) {
  cookies.set(COOKIE, JSON.stringify(flash), { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 });
}

export function takeFlash(cookies: AstroCookies): Flash | null {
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
