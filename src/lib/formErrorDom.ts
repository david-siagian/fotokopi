// Tampilan kesalahan isian di dalam form (dipakai di browser). Gaya sama dengan pesan "Koneksi bermasalah".
import type { FormError } from "./formErrors.ts";

const MARK = "data-form-error";

export function clearFormErrors(form: HTMLFormElement) {
  form.querySelectorAll(`[${MARK}]`).forEach((el) => el.remove());
  form.querySelectorAll('[aria-invalid="true"]').forEach((el) => el.removeAttribute("aria-invalid"));
}

function fieldOf(form: HTMLFormElement, err: Partial<FormError>) {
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
  msg.className = "rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700";
  msg.textContent = err.message;
  if (!el) {
    msg.classList.add("mb-3");
    form.prepend(msg);
    msg.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return;
  }
  msg.classList.add("mt-1.5");
  // Baris bahan: pesan di bawah barisnya; field biasa: di bawah pembungkus label + field.
  const box = el.closest("[data-row]") ?? el.closest("div:has(> .label)") ?? el;
  box.after(msg);
  el.setAttribute("aria-invalid", "true");
  const clear = () => {
    msg.remove();
    el.removeAttribute("aria-invalid");
  };
  el.addEventListener("input", clear, { once: true });
  el.addEventListener("change", clear, { once: true });
  if (el.offsetParent !== null) el.focus({ preventScroll: true });
  msg.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
