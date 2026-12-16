export type SavedAddon = { id: number; addonId: number | null };

/**
 * Add on tersimpan yang dibuang saat pesanan diedit. Add on aktif yang berlaku di menu mengikuti centang;
 * add on lama tetap ada kecuali dicentang Lepas atau tidak berlaku di menu pengganti.
 */
export function addonsToDrop(
  have: SavedAddon[],
  opts: { activeIds: Set<number>; allowed: Set<number>; wanted: Set<number>; removeSaved: Set<number>; swapped: boolean },
): number[] {
  const { activeIds, allowed, wanted, removeSaved, swapped } = opts;
  return have
    .filter((a) => {
      if (a.addonId !== null && activeIds.has(a.addonId) && allowed.has(a.addonId)) return !wanted.has(a.addonId);
      return removeSaved.has(a.id) || (swapped && a.addonId !== null && !allowed.has(a.addonId));
    })
    .map((a) => a.id);
}
