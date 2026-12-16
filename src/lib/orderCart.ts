export const MAX_CART_LINES = 20;
export const MAX_RECIPE_QTY = 50;

export type CartLine = { id: number; qty: number; opts: string[]; addons: number[] };

export function recipeKey(line: CartLine) {
  return JSON.stringify([line.id, line.opts, [...line.addons].sort((a, b) => a - b)]);
}

/** Saat mengedit, pindahkan satu gelas ke racikan yang dipilih. */
export function saveCartRecipe(
  cart: CartLine[],
  recipe: CartLine,
  sourceIndex?: number,
): { lines: CartLine[] } | { error: string } {
  const source = sourceIndex === undefined ? undefined : cart[sourceIndex];
  if (sourceIndex !== undefined && source?.id !== recipe.id) {
    return { error: "Gelas ini sudah berubah. Buka keranjang lalu coba lagi." };
  }
  const key = recipeKey(recipe);
  if (source && recipeKey(source) === key) return { lines: cart };

  const qty = source ? 1 : recipe.qty;
  const matchIndex = cart.findIndex((line) => recipeKey(line) === key);
  const targetQty = cart[matchIndex]?.qty ?? 0;
  if (targetQty + qty > MAX_RECIPE_QTY) {
    return { error: `Maksimal ${MAX_RECIPE_QTY} gelas untuk satu racikan. Kurangi jumlahnya di keranjang.` };
  }
  const lineCount = cart.length + Number(matchIndex < 0) - Number(source?.qty === 1);
  if (lineCount > MAX_CART_LINES) {
    return { error: `Maksimal ${MAX_CART_LINES} racikan per pesanan. Kurangi satu racikan di keranjang dulu.` };
  }

  const next = cart.map((line, index) => {
    if (index === matchIndex) return { ...line, qty: line.qty + qty };
    if (index === sourceIndex) return { ...line, qty: line.qty - 1 };
    return line;
  });
  if (matchIndex < 0) next.splice(sourceIndex === undefined ? next.length : sourceIndex + 1, 0, { ...recipe, qty });
  return { lines: next.filter((line) => line.qty > 0) };
}
