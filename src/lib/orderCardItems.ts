import type { SaleRow } from "../db/queries";
import { number } from "./format.ts";

type CardRow = Pick<SaleRow, "id" | "itemName" | "variant" | "addons" | "qty" | "readyAt">;
export type OrderCardItem = {
  name: string;
  variant: string | null;
  addons: string[];
  qty: number;
  readyQty: number;
  rows: CardRow[];
};

export function groupOrderCardItems(rows: readonly CardRow[]): OrderCardItem[] {
  const items = new Map<string, OrderCardItem>();
  for (const row of rows) {
    const variant = row.variant?.trim() || null;
    const addons = row.addons.map((addon) => addon.name).sort((a, b) => a.localeCompare(b));
    const key = JSON.stringify([row.itemName, variant, addons]);
    const item = items.get(key) ?? { name: row.itemName, variant, addons, qty: 0, readyQty: 0, rows: [] };
    item.qty += row.qty;
    if (row.readyAt) item.readyQty += row.qty;
    item.rows.push(row);
    items.set(key, item);
  }
  return [...items.values()].sort((a, b) => b.qty - a.qty);
}

/** Nomor gelas di dalam satu racikan. Satu centang dapat mencakup beberapa gelas. */
export function orderCardCupLabels(rows: readonly Pick<CardRow, "qty">[]): string[] {
  let cups = 0;
  return rows.map(({ qty }) => {
    const first = cups + 1;
    cups += qty;
    return `Gelas ${number(first)}${first === cups ? "" : `–${number(cups)}`}`;
  });
}
