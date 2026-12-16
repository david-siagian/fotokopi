import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { Db } from "./client";
import { addons, beans, capitalExpenses, menuAddons, menuBeans, menuItems, saleAddons, sales, settings, type ExpenseCategory, type MenuOptionGroup } from "./schema";
import { BEANS_GROUP } from "../lib/menuOptions";
import { DEFAULT_ORDER_HOURS, DEFAULT_TODAY_CUTOFF, isHHMM, type OrderHours } from "../lib/orderHours";

export type SavedSaleAddon = { saleAddonId: number; id: number | null; name: string; price: number };

export type SaleRow = typeof sales.$inferSelect & {
  addons: SavedSaleAddon[];
  addonsTotal: number;
  /** (harga item + add on) × qty */
  total: number;
};

/** Pesanan aktif (belum dibatalkan) pada satu tanggal. */
export const getSalesByDate = (db: Db, date: string) => salesByDate(db, date, false);

/** Pesanan yang dibatalkan pada satu tanggal, untuk filter Batal. */
export const getCancelledByDate = (db: Db, date: string) => salesByDate(db, date, true);

async function salesByDate(db: Db, date: string, cancelled: boolean): Promise<SaleRow[]> {
  const where = and(eq(sales.saleDate, date), cancelled ? isNotNull(sales.cancelledAt) : isNull(sales.cancelledAt));
  const [rows, addonRows] = await Promise.all([
    db.select().from(sales).where(where).orderBy(asc(sales.createdAt), asc(sales.id)),
    db
      .select({ saleId: saleAddons.saleId, saleAddonId: saleAddons.id, id: saleAddons.addonId, name: saleAddons.addonName, price: saleAddons.addonPrice })
      .from(saleAddons)
      .innerJoin(sales, eq(sales.id, saleAddons.saleId))
      .where(where),
  ]);

  const bySale = new Map<number, SavedSaleAddon[]>();
  for (const { saleId, ...addon } of addonRows) {
    const list = bySale.get(saleId) ?? [];
    list.push(addon);
    bySale.set(saleId, list);
  }

  return rows.map((s) => {
    const list = bySale.get(s.id) ?? [];
    const addonsTotal = list.reduce((sum, a) => sum + a.price, 0);
    return { ...s, addons: list, addonsTotal, total: (s.itemPrice + addonsTotal) * s.qty };
  });
}

export type OrderStatus = "proses" | "belum-lunas" | "selesai";

export type OrderGroup = {
  /** Kunci kelompok: nama pembeli (huruf kecil) per tanggal. */
  key: string;
  buyerName: string;
  date: string;
  rows: SaleRow[];
  ids: number[];
  total: number;
  cups: number;
  notes: string[];
  online: boolean;
  /** Semua item lunas / siap. */
  paid: boolean;
  ready: boolean;
  paidAt: Date | null;
  readyAt: Date | null;
  firstAt: Date;
  status: OrderStatus;
};

const STATUS_ORDER: Record<OrderStatus, number> = { proses: 0, "belum-lunas": 1, selesai: 2 };

/** Satu pesanan = semua item milik satu pembeli pada satu tanggal. */
export function groupOrders(rows: SaleRow[]): OrderGroup[] {
  const map = new Map<string, SaleRow[]>();
  for (const r of rows) {
    const key = `${r.saleDate}|${r.buyerName.trim().toLowerCase()}`;
    const list = map.get(key) ?? [];
    list.push(r);
    map.set(key, list);
  }
  const latest = (ds: (Date | null)[]) =>
    ds.every(Boolean) ? new Date(Math.max(...ds.map((d) => d!.getTime()))) : null;
  return [...map.entries()]
    .map(([key, list]) => {
      const paidAt = latest(list.map((r) => r.paidAt));
      const readyAt = latest(list.map((r) => r.readyAt));
      const paid = paidAt !== null;
      const ready = readyAt !== null;
      const status: OrderStatus = !ready ? "proses" : !paid ? "belum-lunas" : "selesai";
      return {
        key,
        buyerName: list[0].buyerName,
        date: list[0].saleDate,
        rows: list,
        ids: list.map((r) => r.id),
        total: list.reduce((n, r) => n + r.total, 0),
        cups: list.reduce((n, r) => n + r.qty, 0),
        notes: [...new Set(list.map((r) => r.notes).filter((n): n is string => !!n))],
        online: list.some((r) => r.source === "order"),
        paid,
        ready,
        paidAt,
        readyAt,
        firstAt: list[0].createdAt,
        status,
      };
    })
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.firstAt.getTime() - b.firstAt.getTime());
}

/** Jumlah pesanan (pembeli) yang belum siap pada tanggal tertentu, untuk badge di navigasi. */
export function pendingOrdersQuery(db: Db, date: string) {
  return db
    .select({ n: sql<number>`count(distinct lower(trim(${sales.buyerName})))` })
    .from(sales)
    .where(and(eq(sales.saleDate, date), isNull(sales.readyAt), isNull(sales.cancelledAt)));
}

export async function countPendingOrders(db: Db, date: string) {
  const [row] = await pendingOrdersQuery(db, date);
  return row?.n ?? 0;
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
  /** Penjualan yang belum lunas (piutang). */
  unpaid: number;
};

/** Rekap per tanggal: gabungan tanggal yang punya penjualan dan/atau pengeluaran modal. */
export async function getRecap(db: Db): Promise<RecapRow[]> {
  return db.all<RecapRow>(sql`
    with s as (
      select sale_date as d, count(*) as trx, sum(qty) as cups, sum(item_price * qty) as item_rev,
        sum(case when paid_at is null then item_price * qty else 0 end) as item_unpaid
      from sales where cancelled_at is null group by sale_date
    ),
    a as (
      select s.sale_date as d, sum(sa.addon_price * s.qty) as addon_rev,
        sum(case when s.paid_at is null then sa.addon_price * s.qty else 0 end) as addon_unpaid
      from sale_addons sa join sales s on s.id = sa.sale_id where s.cancelled_at is null group by s.sale_date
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
      coalesce(e.capital, 0) as capital,
      coalesce(s.item_unpaid, 0) + coalesce(a.addon_unpaid, 0) as unpaid
    from days
    left join s on s.d = days.d
    left join a on a.d = days.d
    left join e on e.d = days.d
    order by days.d desc
  `);
}

/** "public": pembeli hanya melihat beans yang tersedia. "staff": semua beans yang tersambung, termasuk yang habis. */
export type MenuAudience = "public" | "staff";

/** Tempelkan grup Beans (dari daftar beans) sebagai grup pilihan terakhir tiap menu. */
export async function withBeans<T extends { id: number; options: MenuOptionGroup[] }>(db: Db, items: T[], audience: MenuAudience): Promise<T[]> {
  if (items.length === 0) return items;
  const rows = await db
    .select({ menuItemId: menuBeans.menuItemId, name: beans.name, surcharge: beans.surcharge, available: beans.isAvailable })
    .from(menuBeans)
    .innerJoin(beans, eq(beans.id, menuBeans.beanId))
    .orderBy(asc(beans.sortOrder), asc(beans.name));
  return items.map((m) => {
    const linked = rows.filter((r) => r.menuItemId === m.id);
    if (linked.length === 0) return m;
    const group: MenuOptionGroup = {
      name: BEANS_GROUP,
      choices: linked.filter((r) => audience === "staff" || r.available).map((r) => r.name),
      extra: Object.fromEntries(linked.filter((r) => r.surcharge > 0).map((r) => [r.name, r.surcharge])),
      soldOut: linked.filter((r) => !r.available).map((r) => r.name),
    };
    return { ...m, options: [...m.options, group] };
  });
}

/** Peta menu → id add on yang berlaku di menu itu. */
export async function getMenuAddonMap(db: Db): Promise<Map<number, Set<number>>> {
  const map = new Map<number, Set<number>>();
  for (const r of await db.select().from(menuAddons)) {
    if (!map.has(r.menuItemId)) map.set(r.menuItemId, new Set());
    map.get(r.menuItemId)!.add(r.addonId);
  }
  return map;
}

/** Tempelkan `addonIds` (add on yang berlaku) ke tiap menu. */
export async function withAddonIds<T extends { id: number }>(db: Db, items: T[]): Promise<(T & { addonIds: number[] })[]> {
  const map = await getMenuAddonMap(db);
  return items.map((m) => ({ ...m, addonIds: [...(map.get(m.id) ?? [])] }));
}

export const getActiveMenu = async (db: Db, audience: MenuAudience) =>
  withAddonIds(
    db,
    await withBeans(
      db,
      await db.select().from(menuItems).where(eq(menuItems.isActive, true)).orderBy(asc(menuItems.sortOrder), asc(menuItems.id)),
      audience,
    ),
  );

export const getActiveAddons = (db: Db) =>
  db.select().from(addons).where(eq(addons.isActive, true)).orderBy(asc(addons.name));

/** Jam pemesanan dari tabel settings. Bila tabel belum termigrasi / kosong, pakai bawaan (tanpa batas). */
export async function getOrderHours(db: Db): Promise<OrderHours> {
  try {
    const rows = await db.select().from(settings);
    const m = new Map(rows.map((r) => [r.key, r.value]));
    const open = m.get("order_open");
    const close = m.get("order_close");
    return {
      enabled: m.get("order_hours_enabled") !== "0",
      open: isHHMM(open) ? open : DEFAULT_ORDER_HOURS.open,
      close: isHHMM(close) ? close : DEFAULT_ORDER_HOURS.close,
    };
  } catch {
    return DEFAULT_ORDER_HOURS;
  }
}

export async function saveOrderHours(db: Db, h: OrderHours) {
  // Aman bila migrasi 0004 belum jalan (mis. database preview yang hanya dimigrasi dari dev).
  await db.run(sql`CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY NOT NULL, value text NOT NULL)`);
  const entries = { order_hours_enabled: h.enabled ? "1" : "0", order_open: h.open, order_close: h.close };
  for (const [key, value] of Object.entries(entries)) {
    await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  }
}

const ENSURE_SETTINGS = sql`CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY NOT NULL, value text NOT NULL)`;

/** Pengaturan batas jam pesan hari ini (HH:MM, WIB); `enabled` false = tanpa batas. */
export async function getTodayCutoffSetting(db: Db): Promise<{ time: string; enabled: boolean }> {
  try {
    const rows = await db.select().from(settings);
    const m = new Map(rows.map((r) => [r.key, r.value]));
    const t = m.get("order_today_cutoff");
    return { time: isHHMM(t) ? t : DEFAULT_TODAY_CUTOFF, enabled: m.get("order_today_cutoff_enabled") !== "0" };
  } catch {
    return { time: DEFAULT_TODAY_CUTOFF, enabled: true };
  }
}

/** Batas jam pesan untuk hari ini; null bila dinonaktifkan (hari ini selalu dibuka). */
export async function getTodayCutoff(db: Db): Promise<string | null> {
  const c = await getTodayCutoffSetting(db);
  return c.enabled ? c.time : null;
}

export async function saveTodayCutoff(db: Db, cutoff: string, enabled = true) {
  await db.run(ENSURE_SETTINGS);
  const entries = { order_today_cutoff: cutoff, order_today_cutoff_enabled: enabled ? "1" : "0" };
  for (const [key, value] of Object.entries(entries)) {
    await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  }
}

/** Maksimal cup per hari pemesanan (berlaku sama untuk hari ini dan besok); null = tanpa limit. */
export async function getOrderLimit(db: Db): Promise<number | null> {
  try {
    const [row] = await db.select().from(settings).where(eq(settings.key, "order_limit"));
    const n = row ? Number(row.value) : NaN;
    return Number.isInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export async function saveOrderLimit(db: Db, limit: number | null) {
  await db.run(ENSURE_SETTINGS);
  const value = limit === null ? "" : String(limit);
  await db.insert(settings).values({ key: "order_limit", value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

/** Total cup (jumlah qty) pada satu tanggal. */
export async function countCups(db: Db, date: string): Promise<number> {
  const [row] = await db.select({ n: sql<number>`coalesce(sum(${sales.qty}), 0)` }).from(sales).where(and(eq(sales.saleDate, date), isNull(sales.cancelledAt)));
  return Number(row?.n ?? 0);
}
