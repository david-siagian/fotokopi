import type { MenuOptionGroup } from "../db/schema";
import { rupiah } from "./format";

/** Nama grup pilihan yang diisi dari daftar beans. */
export const BEANS_GROUP = "Beans";

/** Total tambahan harga dari pilihan yang dipilih (mis. beans premium). */
export const optionExtra = (options: MenuOptionGroup[], chosen: string[]) =>
  options.reduce((n, g, i) => n + (g.extra?.[chosen[i]] ?? 0), 0);

/** Pilihan bawaan: yang tambahan harganya paling kecil, supaya beans premium tidak terpilih tanpa sengaja. */
export const defaultChoice = (g: MenuOptionGroup) =>
  g.choices.reduce((best, c) => ((g.extra?.[c] ?? 0) < (g.extra?.[best] ?? 0) ? c : best), g.choices[0] ?? "");

/** Harga terendah yang bisa dipesan: harga menu ditambah pilihan bawaan tiap grup. */
export const startingPrice = (item: { price: number; options: MenuOptionGroup[] }) =>
  item.price + optionExtra(item.options, item.options.map(defaultChoice));

/** Menu tidak bisa dipesan bila ada grup pilihan yang semua isinya habis. */
export const isSoldOut = (item: { options: MenuOptionGroup[] }) => item.options.some((g) => g.choices.length === 0);

/**
 * Pesan galat untuk pilihan yang tidak valid, atau null bila semuanya valid.
 * `keep`: varian lama yang boleh dipertahankan saat edit walau pilihannya sudah tidak ada.
 */
export function optionError(item: { name: string; options: MenuOptionGroup[] }, chosen: string[], keep?: string[]): string | null {
  const i = item.options.findIndex((g, gi) => !g.choices.includes(chosen[gi]) && !(keep && keep[gi] === chosen[gi]));
  if (i < 0) return null;
  const g = item.options[i];
  const c = chosen[i];
  if (g.choices.length === 0) return `${item.name} sedang habis.`;
  if (!c) return `Pilih ${g.name.toLowerCase()} untuk ${item.name}.`;
  const why = g.soldOut?.includes(c) ? "sedang habis" : "sudah tidak tersedia";
  return `${c} ${why}. Pilih ${g.name.toLowerCase()} lain untuk ${item.name}.`;
}

/** Cocokkan pilihan tersimpan saat grup baru ditambahkan. Pilihan ambigu tetap perlu diperiksa. */
export function alignOptionChoices(groups: MenuOptionGroup[], choices: string[]): string[] {
  if (groups.length === choices.length) return choices;
  const has = (group: MenuOptionGroup, choice: string) =>
    group.choices.includes(choice) || group.soldOut?.includes(choice);
  return groups.map((group) => {
    const matches = choices.filter((choice) => has(group, choice) && groups.filter((g) => has(g, choice)).length === 1);
    return matches.length === 1 ? matches[0]! : "";
  });
}

export const savedVariantChoices = (variant: string | null, groups: MenuOptionGroup[]) =>
  alignOptionChoices(groups, variant ? variant.split(" · ") : []);

/** Simpan bentuk lama bila staf hanya mengubah data lain pada pesanan. */
export function editedVariant(variant: string | null, chosen: string[], saved: string[]): string | null {
  if (chosen.every((value, i) => value === saved[i])) return variant;
  return chosen.filter(Boolean).join(" · ") || null;
}

type PricedRow = { menuItemId: number | null; variant: string | null; itemPrice: number; optionExtra: number };

/**
 * Harga baru saat baris pesanan diedit, atau null bila harga tetap.
 * Tambahan harga lama dipertahankan selama pilihan bertarif (beans) tidak diganti.
 */
export function repriceEdit(row: PricedRow, item: { id: number; price: number; options: MenuOptionGroup[] }, chosen: string[]) {
  const extra = optionExtra(item.options, chosen);
  if (item.id !== row.menuItemId) return { itemPrice: item.price + extra, optionExtra: extra };
  const old = savedVariantChoices(row.variant, item.options);
  const changedPrice = item.options.some((group, i) => {
    const before = old[i];
    const after = chosen[i];
    if (!group.extra || before === after) return false;
    // Mengisi varian gratis yang sebelumnya kosong tidak mengubah biaya beans lama.
    return !!group.extra[after] || !!group.extra[before] || (!!before && !group.choices.includes(before));
  });
  if (!changedPrice) return null;
  return { itemPrice: row.itemPrice - row.optionExtra + extra, optionExtra: extra };
}

export const isExtraShotAddon = (name: string) => name.trim().toLowerCase() === "extra shot";

/** Hanya pilihan shot baru yang memicu pemindahan add-on lama. */
export const changedEspressoShot = (groups: MenuOptionGroup[], chosen: string[], saved: string[]) =>
  groups.findIndex((group, i) =>
    group.name === "Espresso" && chosen[i] !== saved[i] &&
    (chosen[i] === "+1 Shot" || chosen[i] === "+2 Shot") && group.choices.includes(chosen[i])
  );

export function planExtraShotTransfer(
  row: PricedRow,
  item: { id: number; price: number; options: MenuOptionGroup[] },
  chosen: string[],
  saved: string[],
  addons: { id: number; addonName: string; addonPrice: number }[],
) {
  const index = changedEspressoShot(item.options, chosen, saved);
  if (index < 0) return null;
  const oldShots = addons.filter((addon) => isExtraShotAddon(addon.addonName));
  if (!oldShots.length) return null;

  let price = repriceEdit(row, item, chosen);
  if (item.id === row.menuItemId && (!saved[index] || saved[index] === "Normal Shot")) {
    // Pertahankan biaya pilihan lain. +1 Shot memakai harga shot yang sudah tercatat.
    const otherChoices = chosen.map((value, i) => i === index ? saved[i] : value);
    const otherPrice = repriceEdit(row, item, otherChoices) ?? row;
    const shotPrice = chosen[index] === "+1 Shot" ? oldShots[0].addonPrice : (item.options[index].extra?.[chosen[index]] ?? 0);
    price = { itemPrice: otherPrice.itemPrice + shotPrice, optionExtra: otherPrice.optionExtra + shotPrice };
  }
  return { drop: oldShots.map((addon) => addon.id), price };
}

/** Teks opsi dropdown dashboard. " — " memisahkan harga yang ditaruh SelectEnhance di kanan. */
export const optionLabel = (g: MenuOptionGroup, c: string) =>
  `${c}${g.soldOut?.includes(c) ? " (habis)" : ""}${g.extra?.[c] ? ` — +${rupiah(g.extra[c])}` : ""}`;
