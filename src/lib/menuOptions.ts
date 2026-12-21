import type { MenuOptionGroup, OptionPriceDetail } from "../db/schema";
import { rupiah } from "./format";

/** Nama grup pilihan yang diisi dari daftar beans. */
export const BEANS_GROUP = "Beans";

export function optionApplies(group: MenuOptionGroup, chosen: string[]): boolean {
  return !group.requires || chosen[group.requires.index] === group.requires.choice;
}

/** Pertahankan indeks grup dan kosongkan pilihan dari grup yang tidak berlaku. */
export function applicableChoices(groups: MenuOptionGroup[], choices: string[]): string[] {
  return groups.map((group, index) => optionApplies(group, choices) ? choices[index] ?? "" : "");
}

export function hasSubmittedOptionFields(form: FormData, id: number, groups: MenuOptionGroup[]): boolean {
  return groups.some((_, index) => form.has(`opt_${id}_${index}`));
}

/** Total tambahan harga dari pilihan yang dipilih (mis. beans premium). */
export const optionExtra = (options: MenuOptionGroup[], chosen: string[]) =>
  options.reduce((n, g, i) => n + (optionApplies(g, chosen) ? g.extra?.[chosen[i]] ?? 0 : 0), 0);

const optionGroupId = (group: MenuOptionGroup, index: number) => group.groupId ?? `local:${index}:${group.name}`;
export const withLocalOptionIds = (groups: MenuOptionGroup[]) =>
  groups.map((group, i) => ({ ...group, groupId: optionGroupId(group, i) }));

export const optionPriceDetails = (options: MenuOptionGroup[], chosen: string[]): OptionPriceDetail[] =>
  options.flatMap((group, i) => chosen[i] && optionApplies(group, chosen) ? [{
    groupId: optionGroupId(group, i), group: group.name, choice: chosen[i], price: group.extra?.[chosen[i]] ?? 0,
  }] : []);

/** Pilihan bawaan: yang tambahan harganya paling kecil, supaya beans premium tidak terpilih tanpa sengaja. */
export const defaultChoice = (g: MenuOptionGroup) =>
  g.choices.reduce((best, c) => ((g.extra?.[c] ?? 0) < (g.extra?.[best] ?? 0) ? c : best), g.choices[0] ?? "");

/** Harga terendah yang bisa dipesan: harga menu ditambah pilihan bawaan tiap grup. */
export function startingPrice({ price, options }: { price: number; options: MenuOptionGroup[] }): number {
  return options.reduce((total, group, index) => {
    if (group.requires || !group.choices.length) return total;
    const conditional = options.filter((option) => option.requires?.index === index);
    const prices = group.choices.map((choice) => conditional.reduce((extra, option) =>
      extra + (option.requires?.choice === choice ? option.extra?.[defaultChoice(option)] ?? 0 : 0),
    group.extra?.[choice] ?? 0));
    return total + Math.min(...prices);
  }, price);
}

/** Menu tidak bisa dipesan bila ada grup pilihan yang semua isinya habis. */
export const isSoldOut = (item: { options: MenuOptionGroup[] }) => item.options.some((g) => !g.requires && g.choices.length === 0);

/**
 * Pesan galat untuk pilihan yang tidak valid, atau null bila semuanya valid.
 * `keep`: varian lama yang boleh dipertahankan saat edit walau pilihannya sudah tidak ada.
 */
export function optionError(item: { name: string; options: MenuOptionGroup[] }, chosen: string[], keep?: string[]): string | null {
  const i = item.options.findIndex((g, gi) => optionApplies(g, chosen) && !g.choices.includes(chosen[gi]) &&
    !(keep && optionApplies(g, keep) && keep[gi] === chosen[gi]));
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
  const conditional = groups.filter((group) => group.requires);
  // Ice Level belum ada di pesanan lama. Posisi grup lain tetap sama, termasuk nama beans lama.
  if (conditional.length && choices.length === groups.length - conditional.length &&
      !choices.some((choice) => conditional.some((group) => has(group, choice)))) {
    let next = 0;
    return groups.map((group) => group.requires ? "" : choices[next++]!);
  }
  return groups.map((group) => {
    const matches = choices.filter((choice) => has(group, choice) && groups.filter((g) => has(g, choice)).length === 1);
    return matches.length === 1 ? matches[0]! : "";
  });
}

type SavedVariant = { variant: string | null; optionPriceDetails?: OptionPriceDetail[] | null };

export function savedVariantChoices(variant: string | null, groups: MenuOptionGroup[], details?: OptionPriceDetail[] | null): string[] {
  if (details) return applicableChoices(groups, groups.map((group, i) =>
    details.find((option) => option.groupId === optionGroupId(group, i))?.choice ?? ""));
  const parts = variant ? variant.split(" · ") : [];
  const hasChoice = (group: MenuOptionGroup, choice: string) => group.choices.includes(choice) || group.soldOut?.includes(choice);
  const withoutConditional = groups.filter((group) => !group.requires);
  const canPlaceOldBeans = withoutConditional.length < groups.length && parts.length === withoutConditional.length &&
    withoutConditional.every((group, index) => group.name === BEANS_GROUP || hasChoice(group, parts[index]));
  const choices = groups.map((group, i) => {
    const positional = parts.length === groups.length ? parts[i] : undefined;
    if (positional !== undefined && hasChoice(group, positional)) return positional;
    const matches = parts.filter((choice) => hasChoice(group, choice) && groups.filter((other) => hasChoice(other, choice)).length === 1);
    if (matches.length === 1) return matches[0];
    if (canPlaceOldBeans && group.name === BEANS_GROUP && !group.requires) {
      const old = parts[withoutConditional.indexOf(group)];
      if (!groups.some((other) => hasChoice(other, old))) return old;
    }
    return "";
  });
  return applicableChoices(groups, choices);
}

/** Simpan bentuk lama bila staf hanya mengubah data lain pada pesanan. */
export function editedVariant(variant: string | null, chosen: string[], saved: string[], details?: OptionPriceDetail[] | null): string | null {
  if (chosen.every((value, i) => value === saved[i])) return variant;
  const remaining = details?.map((option) => option.choice) ?? variant?.split(" · ") ?? [];
  for (const value of saved) {
    const i = remaining.indexOf(value);
    if (i >= 0) remaining.splice(i, 1);
  }
  return [...chosen.filter(Boolean), ...remaining].join(" · ") || null;
}

type PricedRow = SavedVariant & { menuItemId: number | null; itemPrice: number; optionExtra: number };
export type SalePrice = { itemPrice: number; optionExtra: number; optionPriceDetails: OptionPriceDetail[] | null };

type PriceEdit = SalePrice | { needsConfirmation: true } | null;

export function newSalePrice(item: { price: number; options: MenuOptionGroup[] }, chosen: string[]): SalePrice {
  const details = optionPriceDetails(item.options, chosen);
  const extra = details.reduce((sum, option) => sum + option.price, 0);
  return { itemPrice: item.price + extra, optionExtra: extra, optionPriceDetails: details };
}

export const minimumEditedPrice = (row: PricedRow) => row.itemPrice - row.optionExtra;

/**
 * Harga baru saat baris pesanan diedit, atau null bila harga tetap.
 * Pilihan yang dipertahankan memakai harga saat dibeli. Riwayat yang hanya
 * menyimpan total tambahan perlu konfirmasi bila rinciannya tak bisa diketahui.
 */
export function repriceEdit(
  row: PricedRow, item: { id: number; price: number; options: MenuOptionGroup[] }, chosen: string[], confirmation?: FormDataEntryValue | null,
): PriceEdit {
  if (item.id !== row.menuItemId) return newSalePrice(item, chosen);
  chosen = applicableChoices(item.options, chosen);
  const previous = savedVariantChoices(row.variant, item.options, row.optionPriceDetails);
  if (chosen.every((choice, i) => choice === previous[i])) return null;

  const base = minimumEditedPrice(row);
  const known = optionPriceDetails(item.options, previous);
  const recorded = row.variant?.split(" · ").length ?? 0;
  const complete = known.length === recorded && item.options.every((group, i) =>
    !previous[i] || group.choices.includes(previous[i]) || group.soldOut?.includes(previous[i]));
  // Riwayat lama: rincian bisa ditebak bila satu pilihan, semua gratis, atau harga katalog belum berubah.
  const knownExtra = known.reduce((sum, option) => sum + option.price, 0);
  const snapshot = row.optionPriceDetails ?? (complete && knownExtra === row.optionExtra
    ? known
    : complete && (row.optionExtra === 0 || known.length === 1) ? known.map((option) => ({ ...option, price: row.optionExtra })) : null);
  const next = optionPriceDetails(item.options, chosen);
  if (snapshot) {
    const currentGroups = new Map(item.options.map((group, i) => [optionGroupId(group, i), group]));
    const details = [
      ...next.map((option) => ({
        ...option,
        price: snapshot.find((old) => old.groupId === option.groupId && old.choice === option.choice)?.price ?? option.price,
      })),
      ...snapshot.filter((option) => {
        const group = currentGroups.get(option.groupId);
        if (!group) return true;
        // Pilihan es lama tetap bertarif bila mode katalog berubah, sampai staf mengganti penyajiannya.
        return group.requires && !optionApplies(group, previous) &&
          previous[group.requires.index] === chosen[group.requires.index];
      }),
    ];
    const extra = details.reduce((sum, option) => sum + option.price, 0);
    return { itemPrice: base + extra, optionExtra: extra, optionPriceDetails: details };
  }

  // Hanya pilihan gratis yang diganti: total tambahan lama tetap berlaku.
  const free = (group: MenuOptionGroup, choice: string) => !choice || (group.choices.includes(choice) && !group.extra?.[choice]);
  if (item.options.every((group, i) => chosen[i] === previous[i] || (free(group, previous[i]) && free(group, chosen[i])))) return null;

  if (complete && previous.every((choice, i) => !choice || choice === chosen[i])) {
    const extra = row.optionExtra + item.options.reduce((sum, group, i) => sum + (previous[i] ? 0 : group.extra?.[chosen[i]] ?? 0), 0);
    return extra === row.optionExtra ? null : { itemPrice: base + extra, optionExtra: extra, optionPriceDetails: null };
  }

  const confirmed = typeof confirmation === "string" && /^\d+$/.test(confirmation) ? Number(confirmation) : NaN;
  if (!Number.isSafeInteger(confirmed) || confirmed < base || confirmed > 100_000_000) return { needsConfirmation: true };
  return { itemPrice: confirmed, optionExtra: confirmed - base, optionPriceDetails: null };
}

/** Teks opsi dropdown dashboard. " — " memisahkan harga yang ditaruh SelectEnhance di kanan. */
export const optionLabel = (g: MenuOptionGroup, c: string, price: number | null | undefined = g.extra?.[c]) =>
  `${c}${g.soldOut?.includes(c) ? " (habis)" : ""}${price ? ` — +${rupiah(price)}` : ""}`;
