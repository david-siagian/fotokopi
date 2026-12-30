import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { Db } from "./client";
import { addons, beans, capitalExpenses, menuAddons, menuBeans, menuItems, saleAddons, sales, settings, type ExpenseCategory } from "./schema";
import { isIsoDate } from "../lib/format";
import { BEANS_GROUP } from "../lib/menuOptions";
import { parseSharedVariants, SHARED_VARIANTS_SETTING, sharedOptions, type StoredSharedVariants, type VariantMenu } from "../lib/sharedVariants";
import { sharedVariantsQuery } from "./sharedVariants";
import { BEAN_ALIAS_ID_PREFIX, BEAN_ALIAS_PREFIX, BEAN_ALIAS_SOURCE_PREFIX, saleBeanLabels } from "../lib/saleBeanLabels";
import { ALL_DAYS, DEFAULT_ORDER_HOURS, DEFAULT_TODAY_CUTOFF, isHHMM, type OrderDateOverride, type OrderDateSettings, type OrderHours } from "../lib/orderHours";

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

/** Semua penjualan aktif yang belum lunas, lintas tanggal (terlama dulu). */
export const getUnpaidSales = (db: Db) => salesWhere(db, and(isNull(sales.cancelledAt), isNull(sales.paidAt)));

/** Jumlah baris penjualan aktif yang belum lunas, semua tanggal. */
export const getUnpaidCount = async (db: Db) =>
  (await db.select({ n: sql<number>`count(*)` }).from(sales).where(and(isNull(sales.cancelledAt), isNull(sales.paidAt))))[0]?.n ?? 0;

async function salesByDate(db: Db, date: string, cancelled: boolean): Promise<SaleRow[]> {
  return salesWhere(db, and(eq(sales.saleDate, date), cancelled ? isNotNull(sales.cancelledAt) : isNull(sales.cancelledAt)));
}

async function salesWhere(db: Db, where: ReturnType<typeof and>): Promise<SaleRow[]> {
  const [rows, addonRows] = await db.batch([
    db.select().from(sales).where(where).orderBy(asc(sales.saleDate), asc(sales.createdAt), asc(sales.id)),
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
export function itemDistribution(rows: SaleRow[], variantLabel: (sale: SaleRow) => string | null = (sale) => sale.variant): DistributionRow[] {
  const map = new Map<string, { qty: number; revenue: number; variants: Map<string, number> }>();
  for (const s of rows) {
    const e = map.get(s.itemName) ?? { qty: 0, revenue: 0, variants: new Map() };
    e.qty += s.qty;
    e.revenue += s.total;
    const label = variantLabel(s);
    if (label) e.variants.set(label, (e.variants.get(label) ?? 0) + s.qty);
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

export async function getSaleBeanLabels(db: Db) {
  const [catalog, aliases] = await db.batch([
    db.select({ id: beans.id, name: beans.name }).from(beans),
    db.select().from(settings).where(sql`
      substr(${settings.key}, 1, ${BEAN_ALIAS_PREFIX.length}) = ${BEAN_ALIAS_PREFIX}
      or substr(${settings.key}, 1, ${BEAN_ALIAS_ID_PREFIX.length}) = ${BEAN_ALIAS_ID_PREFIX}
      or substr(${settings.key}, 1, ${BEAN_ALIAS_SOURCE_PREFIX.length}) = ${BEAN_ALIAS_SOURCE_PREFIX}
    `),
  ]);
  const entries = new Map(aliases.map(({ key, value }) => [key, value]));
  return saleBeanLabels(catalog, aliases.filter(({ key }) => key.startsWith(BEAN_ALIAS_PREFIX)).map(({ key, value }) => {
    const oldName = key.slice(BEAN_ALIAS_PREFIX.length);
    const pinned = Number(entries.get(BEAN_ALIAS_ID_PREFIX + oldName));
    const source = entries.get(BEAN_ALIAS_SOURCE_PREFIX + oldName);
    return {
      oldName, name: value,
      ...(Number.isSafeInteger(pinned) && pinned > 0 ? { beanId: pinned } : {}),
      ...(source === undefined ? {} : { mergeSourceId: Number(source) || null }),
    };
  }));
}

export function bindSaleBeanAliases(db: Db, beanId: number, name: string) {
  return db.insert(settings).select(
    db.select({
      key: sql<string>`${BEAN_ALIAS_ID_PREFIX} || substr(${settings.key}, ${BEAN_ALIAS_PREFIX.length + 1})`.as("key"),
      value: sql<string>`cast(${beanId} as text)`.as("value"),
    }).from(settings).where(sql`
      substr(${settings.key}, 1, ${BEAN_ALIAS_PREFIX.length}) = ${BEAN_ALIAS_PREFIX}
      and lower(trim(${settings.value})) = lower(trim(${name}))
      and not exists (
        select 1 from ${beans} where ${beans.id} <> ${beanId} and lower(trim(${beans.name})) = lower(trim(${name}))
      )
    `),
  ).onConflictDoNothing();
}

export function bindSaleBeanMergeSources(db: Db, beanId: number, name: string) {
  return db.update(settings).set({ value: String(beanId) }).where(sql`
    ${settings.value} = ''
    and substr(${settings.key}, 1, ${BEAN_ALIAS_SOURCE_PREFIX.length}) = ${BEAN_ALIAS_SOURCE_PREFIX}
    and lower(trim(substr(${settings.key}, ${BEAN_ALIAS_SOURCE_PREFIX.length + 1}))) = lower(trim(${name}))
    and not exists (
      select 1 from ${beans} where ${beans.id} <> ${beanId} and lower(trim(${beans.name})) = lower(trim(${name}))
    )
  `);
}

export async function getBeanRecap(db: Db) {
  const [labels, rows] = await Promise.all([
    getSaleBeanLabels(db),
    db.select({ variant: sales.variant, optionPriceDetails: sales.optionPriceDetails, qty: sql<number>`sum(${sales.qty})` })
      .from(sales).where(and(isNull(sales.cancelledAt), isNotNull(sales.variant)))
      .groupBy(sales.variant, sales.optionPriceDetails).orderBy(desc(sql`max(${sales.id})`)),
  ]);
  return labels.count(rows);
}

/** "public": pembeli hanya melihat beans yang tersedia. "staff": semua beans yang tersambung, termasuk yang habis. */
export type MenuAudience = "public" | "staff";

type BeanLinkRow = { menuItemId: number; beanId: number; name: string; surcharge: number; available: boolean };
type AddonLinkRow = { menuItemId: number; addonId: number };

const activeMenuItemsQuery = (db: Db) =>
  db.select().from(menuItems).where(eq(menuItems.isActive, true)).orderBy(asc(menuItems.sortOrder), asc(menuItems.id));

const menuBeansLinksQuery = (db: Db) =>
  db
    .select({
      menuItemId: menuBeans.menuItemId,
      beanId: beans.id,
      name: beans.name,
      surcharge: sql<number>`coalesce(${menuBeans.surcharge}, ${beans.surcharge})`,
      available: beans.isAvailable,
    })
    .from(menuBeans)
    .innerJoin(beans, eq(beans.id, menuBeans.beanId))
    .orderBy(asc(beans.sortOrder), asc(beans.name));

function attachMenuOptions<T extends VariantMenu>(
  items: T[], beanRows: BeanLinkRow[], audience: MenuAudience, shared?: StoredSharedVariants,
): T[] {
  const beansByMenu = new Map<number, BeanLinkRow[]>();
  for (const r of beanRows) {
    const list = beansByMenu.get(r.menuItemId) ?? [];
    list.push(r);
    beansByMenu.set(r.menuItemId, list);
  }
  return items.map((m) => {
    const linked = beansByMenu.get(m.id);
    const recipeOptions = sharedOptions(m, shared);
    const options =
      linked && linked.length > 0
        ? [
            ...recipeOptions,
            {
              name: BEANS_GROUP,
              groupId: "beans",
              beanIds: Object.fromEntries(linked.map((r) => [r.name, r.beanId])),
              choices: linked.filter((r) => audience === "staff" || r.available).map((r) => r.name),
              extra: Object.fromEntries(linked.filter((r) => r.surcharge > 0).map((r) => [r.name, r.surcharge])),
              soldOut: linked.filter((r) => !r.available).map((r) => r.name),
            },
          ]
        : recipeOptions;
    return { ...m, options };
  });
}

/** Tempelkan opsi racikan, Beans, dan daftar addonIds tanpa query tambahan. */
export function attachMenuRelations<T extends VariantMenu>(
  items: T[],
  beanRows: BeanLinkRow[],
  addonLinkRows: AddonLinkRow[],
  audience: MenuAudience,
  shared?: StoredSharedVariants,
): (T & { addonIds: number[] })[] {
  const addonsByMenu = new Map<number, number[]>();
  for (const r of addonLinkRows) {
    const list = addonsByMenu.get(r.menuItemId) ?? [];
    list.push(r.addonId);
    addonsByMenu.set(r.menuItemId, list);
  }
  return attachMenuOptions(items, beanRows, audience, shared)
    .map((item) => ({ ...item, addonIds: addonsByMenu.get(item.id) ?? [] }));
}

/** Opsi racikan dan Beans untuk input serta edit pesanan staf. */
export async function withBeans<T extends VariantMenu>(db: Db, items: T[], audience: MenuAudience): Promise<T[]> {
  if (!items.length) return items;
  const [beanRows, settingsRows] = await db.batch([menuBeansLinksQuery(db), sharedVariantsQuery(db)]);
  return attachMenuOptions(items, beanRows, audience, parseSharedVariants(settingsRows[0]?.value));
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

export async function getActiveMenu(db: Db, audience: MenuAudience) {
  const [items, beanRows, addonLinkRows, settingRows] = await db.batch([
    activeMenuItemsQuery(db),
    menuBeansLinksQuery(db),
    db.select().from(menuAddons),
    sharedVariantsQuery(db),
  ]);
  return attachMenuRelations(items, beanRows, addonLinkRows, audience, parseSharedVariants(settingRows[0]?.value));
}

export const getActiveAddons = (db: Db) =>
  db.select().from(addons).where(eq(addons.isActive, true)).orderBy(asc(addons.name));

const ORDER_DATE_OVERRIDE_PREFIX = "order_date_override:";

export type OrderSettings = OrderDateSettings & { orderLimit: number | null };

function parseOpenDays(raw: string | undefined): number[] {
  if (raw === undefined) return ALL_DAYS;
  const days = [...new Set(raw.split(",").map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  return days.length ? days : ALL_DAYS;
}

/** Parse baris tabel settings menjadi seluruh pengaturan pemesanan sekaligus. */
export function parseOrderSettings(rows: { key: string; value: string }[]): OrderSettings {
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const close = m.get("order_close");
  const t = m.get("order_today_cutoff");
  const rawLimit = m.get("order_limit");
  const n = rawLimit !== undefined ? Number(rawLimit) : NaN;
  const dateOverrides = new Map<string, OrderDateOverride>();
  for (const { key, value } of rows) {
    if (!key.startsWith(ORDER_DATE_OVERRIDE_PREFIX)) continue;
    const date = key.slice(ORDER_DATE_OVERRIDE_PREFIX.length);
    if (isIsoDate(date) && (value === "open" || value === "closed")) dateOverrides.set(date, value);
  }
  return {
    hours: {
      enabled: m.get("order_hours_enabled") !== "0",
      close: isHHMM(close) ? close : DEFAULT_ORDER_HOURS.close,
    },
    todayCutoff: {
      time: isHHMM(t) ? t : DEFAULT_TODAY_CUTOFF,
      enabled: m.get("order_today_cutoff_enabled") !== "0",
    },
    orderLimit: Number.isInteger(n) && n > 0 ? n : null,
    openDays: parseOpenDays(m.get("order_open_days")),
    closeOnHolidays: m.get("order_close_on_holidays") !== "0",
    dateOverrides,
  };
}

/** Baca seluruh pengaturan pemesanan dalam satu query. */
export async function getOrderSettings(db: Db): Promise<OrderSettings> {
  try {
    return parseOrderSettings(await db.select().from(settings));
  } catch {
    return parseOrderSettings([]);
  }
}

/**
 * Semua data halaman pesan publik dalam satu perjalanan D1 (db.batch):
 * pengaturan, menu aktif + beans + relasi add-on, add-on aktif, dan daftar pesanan untuk semua tanggal yang ditawarkan.
 */
export async function getPublicOrderPageData(db: Db, dates: string[]) {
  const [settingRows, items, beanRows, addonLinkRows, addonList, salesRows] = await db.batch([
    db.select().from(settings),
    activeMenuItemsQuery(db),
    menuBeansLinksQuery(db),
    db.select().from(menuAddons),
    getActiveAddons(db),
    db
      .select()
      .from(sales)
      .where(and(inArray(sales.saleDate, dates), isNull(sales.cancelledAt)))
      .orderBy(asc(sales.createdAt), asc(sales.id)),
  ]);
  const rowsByDate = new Map<string, SaleRow[]>();
  for (const row of salesRows) {
    const rows = rowsByDate.get(row.saleDate) ?? [];
    rows.push({ ...row, addons: [], addonsTotal: 0, total: row.itemPrice * row.qty });
    rowsByDate.set(row.saleDate, rows);
  }
  return {
    ...parseOrderSettings(settingRows),
    menu: attachMenuRelations(items, beanRows, addonLinkRows, "public",
      parseSharedVariants(settingRows.find((row) => row.key === SHARED_VARIANTS_SETTING)?.value)),
    addonList,
    rowsByDate,
  };
}

/** Data awal yang dibutuhkan saat memproses submit form pesanan publik, dalam satu perjalanan D1. */
export async function getOrderSubmitContext(db: Db, saleDate: string) {
  const [settingRows, items, beanRows, addonLinkRows, addonList, cupRow] = await db.batch([
    db.select().from(settings),
    activeMenuItemsQuery(db),
    menuBeansLinksQuery(db),
    db.select().from(menuAddons),
    getActiveAddons(db),
    db.select({ n: sql<number>`coalesce(sum(${sales.qty}), 0)` }).from(sales).where(and(eq(sales.saleDate, saleDate), isNull(sales.cancelledAt))),
  ]);
  return {
    ...parseOrderSettings(settingRows),
    menu: attachMenuRelations(items, beanRows, addonLinkRows, "public",
      parseSharedVariants(settingRows.find((row) => row.key === SHARED_VARIANTS_SETTING)?.value)),
    addonList,
    existingCups: Number(cupRow[0]?.n ?? 0),
  };
}

/** Jam pemesanan dari tabel settings. Bila tabel belum termigrasi / kosong, pakai bawaan (tanpa batas). */
export async function getOrderHours(db: Db): Promise<OrderHours> {
  return (await getOrderSettings(db)).hours;
}

export async function saveOrderHours(db: Db, h: OrderHours) {
  const upsert = (key: string, value: string) =>
    db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  await db.batch([
    upsert("order_hours_enabled", h.enabled ? "1" : "0"),
    upsert("order_close", h.close),
  ]);
}

/** Pengaturan batas jam pesan hari ini (HH:MM, WIB); `enabled` false = tanpa batas. */
export async function getTodayCutoffSetting(db: Db): Promise<{ time: string; enabled: boolean }> {
  return (await getOrderSettings(db)).todayCutoff;
}

/** Batas jam pesan untuk hari ini; null bila dinonaktifkan (hari ini selalu dibuka). */
export async function getTodayCutoff(db: Db): Promise<string | null> {
  const c = await getTodayCutoffSetting(db);
  return c.enabled ? c.time : null;
}

export async function saveTodayCutoff(db: Db, cutoff: string, enabled = true) {
  const upsert = (key: string, value: string) =>
    db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  await db.batch([
    upsert("order_today_cutoff", cutoff),
    upsert("order_today_cutoff_enabled", enabled ? "1" : "0"),
  ]);
}

/** Maksimal cup per tanggal pemesanan; null = tanpa limit. */
export async function getOrderLimit(db: Db): Promise<number | null> {
  return (await getOrderSettings(db)).orderLimit;
}

export async function saveOrderLimit(db: Db, limit: number | null) {
  const value = limit === null ? "" : String(limit);
  await db.insert(settings).values({ key: "order_limit", value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

/** Simpan hari buka mingguan (0 = Minggu … 6 = Sabtu). */
export async function saveOpenDays(db: Db, days: number[]) {
  const value = days.join(",");
  await db.insert(settings).values({ key: "order_open_days", value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

export async function saveCloseOnHolidays(db: Db, closed: boolean) {
  const value = closed ? "1" : "0";
  await db.insert(settings).values({ key: "order_close_on_holidays", value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

export async function saveOrderDateOverride(db: Db, date: string, value: OrderDateOverride | null) {
  const key = ORDER_DATE_OVERRIDE_PREFIX + date;
  if (value === null) {
    await db.delete(settings).where(eq(settings.key, key));
  } else {
    await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  }
}

/** Total cup (jumlah qty) pada satu tanggal. */
export async function countCups(db: Db, date: string): Promise<number> {
  const [row] = await db.select({ n: sql<number>`coalesce(sum(${sales.qty}), 0)` }).from(sales).where(and(eq(sales.saleDate, date), isNull(sales.cancelledAt)));
  return Number(row?.n ?? 0);
}

/**
 * Pesanan online (dari halaman publik) yang masuk setelah baris `sinceId`, untuk notifikasi admin.
 * Satu entri = satu pembeli (nama sama dalam satu kali kirim digabung); `maxId` adalah baris
 * terbaru yang pernah ada, dipakai sebagai patokan polling berikutnya.
 */
export async function getNewOnlineOrders(db: Db, sinceId: number) {
  const [[mx], rows] = await db.batch([
    db.select({ id: sql<number>`coalesce(max(${sales.id}), 0)` }).from(sales).where(eq(sales.source, "order")),
    db
      .select({ id: sales.id, buyerName: sales.buyerName, itemName: sales.itemName, qty: sales.qty, saleDate: sales.saleDate, createdAt: sales.createdAt })
      .from(sales)
      .where(and(eq(sales.source, "order"), sql`${sales.id} > ${sinceId}`, isNull(sales.cancelledAt)))
      .orderBy(asc(sales.id))
      .limit(200),
  ]);
  const byBuyer = new Map<string, { buyer: string; cups: number; items: string[]; saleDate: string; firstAt: number }>();
  for (const r of rows) {
    const key = `${r.saleDate}|${r.buyerName.trim().toLowerCase()}|${Math.floor(r.createdAt.getTime() / 60_000)}`;
    const g = byBuyer.get(key) ?? { buyer: r.buyerName, cups: 0, items: [], saleDate: r.saleDate, firstAt: r.createdAt.getTime() };
    g.cups += r.qty;
    g.items.push(r.qty > 1 ? `${r.qty}× ${r.itemName}` : r.itemName);
    byBuyer.set(key, g);
  }
  return { maxId: mx?.id ?? 0, orders: [...byBuyer.values()] };
}
