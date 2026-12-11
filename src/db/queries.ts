import { asc, desc, eq, sql } from "drizzle-orm";
import type { Db } from "./client";
import { addons, capitalExpenses, menuItems, saleAddons, sales, type ExpenseCategory } from "./schema";

export type SaleRow = typeof sales.$inferSelect & {
  addons: { name: string; price: number }[];
  addonsTotal: number;
  /** (harga item + add on) × qty */
  total: number;
};

export async function getSalesByDate(db: Db, date: string): Promise<SaleRow[]> {
  const [rows, addonRows] = await Promise.all([
    db.select().from(sales).where(eq(sales.saleDate, date)).orderBy(asc(sales.createdAt), asc(sales.id)),
    db
      .select({ saleId: saleAddons.saleId, name: saleAddons.addonName, price: saleAddons.addonPrice })
      .from(saleAddons)
      .innerJoin(sales, eq(sales.id, saleAddons.saleId))
      .where(eq(sales.saleDate, date)),
  ]);

  const bySale = new Map<number, { name: string; price: number }[]>();
  for (const a of addonRows) {
    const list = bySale.get(a.saleId) ?? [];
    list.push({ name: a.name, price: a.price });
    bySale.set(a.saleId, list);
  }

  return rows.map((s) => {
    const list = bySale.get(s.id) ?? [];
    const addonsTotal = list.reduce((sum, a) => sum + a.price, 0);
    return { ...s, addons: list, addonsTotal, total: (s.itemPrice + addonsTotal) * s.qty };
  });
}

export type DistributionRow = {
  name: string;
  qty: number;
  revenue: number;
  share: number;
  variants: { name: string; qty: number }[];
};

/** Distribusi item terjual (dihitung dari baris penjualan yang sudah diambil). */
export function itemDistribution(rows: SaleRow[]): DistributionRow[] {
  const map = new Map<string, { qty: number; revenue: number; variants: Map<string, number> }>();
  for (const s of rows) {
    const e = map.get(s.itemName) ?? { qty: 0, revenue: 0, variants: new Map() };
    e.qty += s.qty;
    e.revenue += s.total;
    if (s.variant) e.variants.set(s.variant, (e.variants.get(s.variant) ?? 0) + s.qty);
    map.set(s.itemName, e);
  }
  const totalQty = [...map.values()].reduce((n, e) => n + e.qty, 0) || 1;
  return [...map.entries()]
    .map(([name, e]) => ({
      name,
      qty: e.qty,
      revenue: e.revenue,
      share: e.qty / totalQty,
      variants: [...e.variants.entries()].map(([v, q]) => ({ name: v, qty: q })).sort((a, b) => b.qty - a.qty),
    }))
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue);
}

export function addonDistribution(rows: SaleRow[]) {
  const map = new Map<string, { qty: number; revenue: number }>();
  for (const s of rows)
    for (const a of s.addons) {
      const e = map.get(a.name) ?? { qty: 0, revenue: 0 };
      e.qty += s.qty;
      e.revenue += a.price * s.qty;
      map.set(a.name, e);
    }
  return [...map.entries()].map(([name, e]) => ({ name, ...e })).sort((a, b) => b.qty - a.qty);
}

export async function getExpenseTotalByDate(db: Db, date: string) {
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${capitalExpenses.amount}), 0)` })
    .from(capitalExpenses)
    .where(eq(capitalExpenses.expenseDate, date));
  return row?.total ?? 0;
}

export async function getExpenses(db: Db, opts: { category?: ExpenseCategory; month?: string } = {}) {
  const where = [];
  if (opts.category) where.push(sql`${capitalExpenses.category} = ${opts.category}`);
  if (opts.month) where.push(sql`substr(${capitalExpenses.expenseDate}, 1, 7) = ${opts.month}`);
  return db
    .select()
    .from(capitalExpenses)
    .where(where.length ? sql.join(where, sql` and `) : undefined)
    .orderBy(desc(capitalExpenses.expenseDate), desc(capitalExpenses.id));
}

export type RecapRow = {
  date: string;
  transactions: number;
  cups: number;
  revenue: number;
  capital: number;
};

/** Rekap per tanggal: gabungan tanggal yang punya penjualan dan/atau pengeluaran modal. */
export async function getRecap(db: Db): Promise<RecapRow[]> {
  return db.all<RecapRow>(sql`
    with s as (
      select sale_date as d, count(*) as trx, sum(qty) as cups, sum(item_price * qty) as item_rev
      from sales group by sale_date
    ),
    a as (
      select s.sale_date as d, sum(sa.addon_price * s.qty) as addon_rev
      from sale_addons sa join sales s on s.id = sa.sale_id group by s.sale_date
    ),
    e as (
      select expense_date as d, sum(amount) as capital from capital_expenses group by expense_date
    ),
    days as (select d from s union select d from e)
    select
      days.d as date,
      coalesce(s.trx, 0) as transactions,
      coalesce(s.cups, 0) as cups,
      coalesce(s.item_rev, 0) + coalesce(a.addon_rev, 0) as revenue,
      coalesce(e.capital, 0) as capital
    from days
    left join s on s.d = days.d
    left join a on a.d = days.d
    left join e on e.d = days.d
    order by days.d desc
  `);
}

export const getActiveMenu = (db: Db) =>
  db.select().from(menuItems).where(eq(menuItems.isActive, true)).orderBy(asc(menuItems.sortOrder), asc(menuItems.id));

export const getActiveAddons = (db: Db) =>
  db.select().from(addons).where(eq(addons.isActive, true)).orderBy(asc(addons.name));
