// Tampilan kesalahan isian di dalam form (dipakai di browser). Gaya sama dengan pesan "Koneksi bermasalah".
import type { FieldRef, FormError } from "./formErrors.ts";

const MARK = "data-form-error";
const listeners = new WeakMap<HTMLFormElement, AbortController>();

export function clearFormErrors(form: HTMLFormElement) {
  listeners.get(form)?.abort();
  listeners.delete(form);
  form.querySelectorAll(`[${MARK}]`).forEach((el) => el.remove());
  form.querySelectorAll('[aria-invalid="true"]').forEach((el) => el.removeAttribute("aria-invalid"));
}

function fieldOf(form: HTMLFormElement, err: Partial<FieldRef>) {
  if (!err.field) return null;
  const same = [...form.elements].filter((el) => (el as HTMLInputElement).name === err.field) as HTMLElement[];
  return same[err.index ?? 0] ?? null;
}

/** Pesan di bawah field yang salah (atau di baris bahannya); tanpa field: di atas form. Dialog tidak ditutup. */
export function showFormError(form: HTMLFormElement, err: FormError, target?: HTMLElement | null) {
  clearFormErrors(form);
  const el = target ?? fieldOf(form, err);
  const msg = document.createElement("p");
  msg.setAttribute(MARK, "");
  msg.setAttribute("role", "alert");
  // Jarak gulir: pesan tidak tertutup bilah tombol Simpan yang menempel di bawah lembar isian.
  msg.className = "scroll-mt-4 scroll-mb-28 rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700";
  msg.textContent = err.message;
  if (!el) {
    msg.classList.add("mb-3");
    form.prepend(msg);
    msg.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return;
  }
  msg.classList.add("mt-1.5");
  // Pesan di bawah pembungkus terdekat: penanda data-error-after, label + field, atau baris (bahan/pesanan).
  const box = el.closest("[data-error-after], div:has(> .label), [data-row]") ?? el;
  box.after(msg);
  // Kolom di dalam bagian lipat yang tertutup (halaman Varian): buka supaya pesannya terlihat.
  const fold = msg.closest("details");
  if (fold && !fold.open) fold.open = true;
  // Dropdown & tanggal kustom: elemen aslinya tak terlihat; tandai dan fokuskan tombol tampilannya.
  const shown = el.getAttribute("aria-hidden") === "true" ? (el.parentElement?.querySelector<HTMLElement>(":scope > .input") ?? el) : el;
  shown.setAttribute("aria-invalid", "true");
  const controller = new AbortController();
  listeners.set(form, controller);
  const correction = err.clearOn && fieldOf(form, err.clearOn);
  const clear = (event: Event) => {
    const target = event.target;
    const changed = err.clearOn ? target === el || target === correction : target instanceof Node && box.contains(target);
    if (changed) clearFormErrors(form);
  };
  form.addEventListener("input", clear, { signal: controller.signal });
  form.addEventListener("change", clear, { signal: controller.signal });
  if (shown.offsetParent !== null) shown.focus({ preventScroll: true });
  msg.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
