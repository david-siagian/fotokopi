import type { MenuOptionGroup } from "../db/schema";

/** Nama grup pilihan yang diisi dari daftar beans. */
export const BEANS_GROUP = "Beans";

/** Total tambahan harga dari pilihan yang dipilih (mis. beans premium). */
export const optionExtra = (options: MenuOptionGroup[], chosen: string[]) =>
  options.reduce((n, g, i) => n + (g.extra?.[chosen[i]] ?? 0), 0);

/** Pilihan bawaan: yang tanpa tambahan harga lebih dulu, supaya beans premium tidak terpilih tanpa sengaja. */
export const defaultChoice = (g: MenuOptionGroup) => g.choices.find((c) => !g.extra?.[c]) ?? g.choices[0] ?? "";

/**
 * Pesan galat untuk pilihan yang tidak valid, atau null bila semuanya valid.
 * `keep`: varian lama yang boleh dipertahankan saat edit walau pilihannya sudah tidak ada.
 */
export function optionError(item: { name: string; options: MenuOptionGroup[] }, chosen: string[], keep?: string[]): string | null {
  const i = item.options.findIndex((g, gi) => !g.choices.includes(chosen[gi]) && !(keep && keep[gi] && keep[gi] === chosen[gi]));
  if (i < 0) return null;
  const g = item.options[i];
  if (g.soldOut?.includes(chosen[i])) return `${chosen[i]} sedang habis. Pilih ${g.name.toLowerCase()} lain untuk ${item.name}.`;
  if (g.choices.length === 0) return `${item.name} sedang habis.`;
  return `Pilih ${g.name.toLowerCase()} untuk ${item.name}.`;
}
