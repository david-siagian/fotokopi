import { sql } from "drizzle-orm";
import { integer, primaryKey, real, sqliteTable, text, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { SERVING_MODES } from "../lib/menuServing";

/** Grup pilihan untuk sebuah menu, mis. { name: "Penyajian", choices: ["Hot", "Iced"] }. */
export type MenuOptionGroup = {
  groupId?: string;
  name: string;
  choices: string[];
  /** Tambahan harga per pilihan dalam rupiah. */
  extra?: Record<string, number>;
  /** Pilihan yang tersambung ke menu tapi sedang habis. */
  soldOut?: string[];
  /** Identitas beans katalog, diisi dari menu_beans. */
  beanIds?: Record<string, number>;
  /** Tampilkan grup hanya jika pilihan ini dipilih di grup lain. */
  requires?: { index: number; choice: string };
};

export type OptionPriceDetail = { groupId: string; group: string; choice: string; price: number; beanId?: number };

const createdAt = () =>
  integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`);

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
});

export const sessions = sqliteTable("sessions", {
  /** SHA-256 dari token di cookie; token mentah tidak pernah disimpan. */
  id: text("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
});

export const menuItems = sqliteTable("menu_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  description: text("description"),
  price: integer("price").notNull(),
  options: text("options", { mode: "json" }).$type<MenuOptionGroup[]>().notNull().default([]),
  servingMode: text("serving_mode", { enum: SERVING_MODES }),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  /** Catatan resep (penjelasan cara membuat, dll). */
  recipeNotes: text("recipe_notes"),
});

export const addons = sqliteTable("addons", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  price: integer("price").notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
});

export const beans = sqliteTable("beans", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  /** Tambahan bawaan jika menu tidak menetapkan harga khusus. */
  surcharge: integer("surcharge").notNull().default(0),
  isAvailable: integer("is_available", { mode: "boolean" }).notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

/** Add on yang berlaku di sebuah menu. Add on tanpa baris di sini tidak muncul di menu mana pun. */
export const menuAddons = sqliteTable(
  "menu_addons",
  {
    menuItemId: integer("menu_item_id")
      .notNull()
      .references(() => menuItems.id, { onDelete: "cascade" }),
    addonId: integer("addon_id")
      .notNull()
      .references(() => addons.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.menuItemId, t.addonId] })],
);

/** Beans yang dijual di sebuah menu. */
export const menuBeans = sqliteTable(
  "menu_beans",
  {
    menuItemId: integer("menu_item_id")
      .notNull()
      .references(() => menuItems.id, { onDelete: "cascade" }),
    beanId: integer("bean_id")
      .notNull()
      .references(() => beans.id, { onDelete: "cascade" }),
    /** Null mengikuti harga bawaan Beans, nol berarti sudah termasuk di harga menu. */
    surcharge: integer("surcharge"),
  },
  (t) => [primaryKey({ columns: [t.menuItemId, t.beanId] })],
);

/** Resep: satu baris = satu bahan beserta takarannya untuk 1 porsi menu. */
export const recipeItems = sqliteTable(
  "recipe_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    menuItemId: integer("menu_item_id")
      .notNull()
      .references(() => menuItems.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    qty: real("qty").notNull(),
    unit: text("unit").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("recipe_items_menu_idx").on(t.menuItemId)],
);

/** Coba-Coba: menu percobaan yang belum dirilis ke halaman pesan. */
export const trialRecipes = sqliteTable("trial_recipes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  /** Deskripsi singkat menu baru. */
  description: text("description"),
  /** Catatan resep (cara membuat, dll). */
  notes: text("notes"),
  /** Hasil percobaan (rasa, evaluasi, perbaikan). */
  result: text("result"),
  createdAt: createdAt(),
});

/** Bahan sebuah menu coba-coba, takaran untuk 1 porsi. */
export const trialItems = sqliteTable(
  "trial_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    trialId: integer("trial_id")
      .notNull()
      .references(() => trialRecipes.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    qty: real("qty").notNull(),
    unit: text("unit").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("trial_items_trial_idx").on(t.trialId)],
);

/** Satu baris = satu item yang dibeli. Nama & harga disalin (snapshot) saat transaksi. */
export const sales = sqliteTable(
  "sales",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    buyerName: text("buyer_name").notNull(),
    menuItemId: integer("menu_item_id").references(() => menuItems.id, { onDelete: "set null" }),
    itemName: text("item_name").notNull(),
    variant: text("variant"),
    itemPrice: integer("item_price").notNull(),
    qty: integer("qty").notNull().default(1),
    notes: text("notes"),
    /** Tanggal beli, format YYYY-MM-DD (WIB). */
    saleDate: text("sale_date").notNull(),
    /** Asal data: 'dashboard' sekarang, 'order' untuk fitur pesan kopi nanti. */
    source: text("source").notNull().default("dashboard"),
    /** Waktu dibayar; null = belum lunas. */
    paidAt: integer("paid_at", { mode: "timestamp" }),
    /** Waktu pesanan siap; null = belum siap. */
    readyAt: integer("ready_at", { mode: "timestamp" }),
    /** Tambahan harga varian (mis. beans premium) yang sudah termasuk di itemPrice. */
    optionExtra: integer("option_extra").notNull().default(0),
    optionPriceDetails: text("option_price_details", { mode: "json" }).$type<OptionPriceDetail[]>(),
    /** Waktu pesanan dibatalkan; null = aktif. Pesanan batal tidak dihitung di mana pun. */
    cancelledAt: integer("cancelled_at", { mode: "timestamp" }),
    /** Token rahasia per pesanan publik, dipakai pembeli untuk berlangganan notifikasi "siap". */
    notifyToken: text("notify_token"),
    createdAt: createdAt(),
  },
  (t) => [index("sales_sale_date_idx").on(t.saleDate), index("sales_notify_token_idx").on(t.notifyToken)],
);

export const saleAddons = sqliteTable(
  "sale_addons",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    saleId: integer("sale_id")
      .notNull()
      .references(() => sales.id, { onDelete: "cascade" }),
    addonId: integer("addon_id").references(() => addons.id, { onDelete: "set null" }),
    addonName: text("addon_name").notNull(),
    addonPrice: integer("addon_price").notNull(),
  },
  (t) => [index("sale_addons_sale_id_idx").on(t.saleId)],
);

export const EXPENSE_CATEGORIES = ["bahan", "alat", "operasional"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const capitalExpenses = sqliteTable(
  "capital_expenses",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    category: text("category", { enum: EXPENSE_CATEGORIES }).notNull(),
    name: text("name").notNull(),
    qty: real("qty"),
    unit: text("unit"),
    /** Total biaya (Rupiah) untuk baris ini. */
    amount: integer("amount").notNull(),
    expenseDate: text("expense_date").notNull(),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [index("capital_expenses_date_idx").on(t.expenseDate)],
);

/** Pengaturan aplikasi sederhana (key/value), mis. jam buka-tutup pemesanan. */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** Perangkat admin yang berlangganan notifikasi push. Satu endpoint = satu browser/perangkat. */
export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("push_subscriptions_endpoint_idx").on(t.endpoint)],
);

/** Langganan push pembeli, terikat ke satu pesanan lewat `sales.notify_token`. Dihapus setelah terkirim. */
export const orderPushSubscriptions = sqliteTable(
  "order_push_subscriptions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    token: text("token").notNull(),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("order_push_token_endpoint_idx").on(t.token, t.endpoint)],
);
