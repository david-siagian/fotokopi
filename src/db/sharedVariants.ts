import { and, eq, sql } from "drizzle-orm";
import { parseSharedVariants, serializeSharedVariants, SHARED_VARIANTS_SETTING, type SharedVariants } from "../lib/sharedVariants";
import type { Db } from "./client";
import { settings } from "./schema";

const CATALOG_REVISION = "menu_catalog_revision";
export const catalogChangedMessage = "Menu atau varian baru saja diperbarui. Periksa pengaturan terbaru sebelum menyimpan ulang.";

export async function readCatalogRevision(db: Db): Promise<number> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, CATALOG_REVISION));
  return Number(row?.value ?? 0);
}

type CatalogUpdate = Parameters<Db["batch"]>[0][number];

/** Cegah dua form menyimpan duplikat setelah keduanya membaca katalog yang sama. */
export async function saveCatalog(
  db: Db, revision: number, updates: CatalogUpdate[], expectedVariants?: { value: string | undefined },
): Promise<boolean> {
  const value = String(revision + 1);
  const current = sql`coalesce((select value from settings where key = ${CATALOG_REVISION}), '0')`;
  const unchanged = expectedVariants
    ? sql`(select value from settings where key = ${SHARED_VARIANTS_SETTING}) is ${expectedVariants.value ?? null}`
    : sql`1`;
  const guard = db.insert(settings).values({
    key: sql`case when ${current} = ${String(revision)} and ${unchanged} then ${CATALOG_REVISION} else null end`,
    value,
  }).onConflictDoUpdate({ target: settings.key, set: { value } });
  try {
    await db.batch([guard, ...updates]);
    return true;
  } catch (error) {
    for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) {
      if (cause.message.includes("NOT NULL constraint failed: settings.key")) return false;
    }
    throw error;
  }
}

export const sharedVariantsQuery = (db: Db) =>
  db.select({ value: settings.value }).from(settings).where(eq(settings.key, SHARED_VARIANTS_SETTING));

export async function loadSharedVariants(db: Db) {
  const [row] = await sharedVariantsQuery(db);
  return { raw: row?.value, config: parseSharedVariants(row?.value) };
}

export async function saveSharedVariants(db: Db, revision: number, previous: string | undefined, config: SharedVariants): Promise<boolean> {
  const value = serializeSharedVariants({ ...config, revision: config.revision + 1 });
  const update = previous === undefined
    ? db.insert(settings).values({ key: SHARED_VARIANTS_SETTING, value })
    : db.update(settings).set({ value }).where(and(eq(settings.key, SHARED_VARIANTS_SETTING), eq(settings.value, previous)));
  return saveCatalog(db, revision, [update], { value: previous });
}
