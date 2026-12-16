import type { OrderGroup } from "../db/queries";

type Recipe = { variant: string | null; addons: string[]; qty: number };
type Review = Recipe & { orderId: number; buyerName: string };
type MenuPrep = {
  name: string;
  qty: number;
  total: number;
  recipes: Map<string, Recipe>;
  reviewQty: number;
  reviews: Review[];
};

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

export function prepareOrders(orders: OrderGroup[]) {
  const menus = new Map<string, MenuPrep>();

  for (const order of orders) {
    for (const row of order.rows) {
      if (row.readyAt) continue;
      const menu = menus.get(row.itemName) ?? {
        name: row.itemName,
        qty: 0,
        total: 0,
        recipes: new Map<string, Recipe>(),
        reviewQty: 0,
        reviews: [],
      };
      menus.set(row.itemName, menu);
      menu.qty += row.qty;
      menu.total += row.total;

      const addons = row.addons.map((addon) => addon.name).sort((a, b) => a.localeCompare(b));
      const variant = row.variant?.trim() || null;
      const parts = variant?.split(" · ").map(normalize) ?? [];
      // Add-on lama bisa menyertakan daftar menu sesudah nama beans.
      const duplicated = addons.some((name) => parts.includes(normalize(name).replace(/\s+\(untuk [^)]+\)$/, "")));
      if (duplicated) {
        menu.reviewQty += row.qty;
        menu.reviews.push({ variant, addons, qty: row.qty, orderId: order.ids[0]!, buyerName: order.buyerName });
        continue;
      }

      const key = JSON.stringify([variant, addons]);
      const recipe = menu.recipes.get(key) ?? { variant, addons, qty: 0 };
      recipe.qty += row.qty;
      menu.recipes.set(key, recipe);
    }
  }

  return [...menus.values()]
    .sort((a, b) => b.qty - a.qty || b.total - a.total)
    .map((menu) => ({
      name: menu.name,
      qty: menu.qty,
      recipes: [...menu.recipes.values()].sort((a, b) => b.qty - a.qty),
      reviewQty: menu.reviewQty,
      reviews: menu.reviews,
    }));
}
