import { and, eq } from "drizzle-orm";
import { parseSharedVariants, serializeSharedVariants, SHARED_VARIANTS_SETTING, type SharedVariants } from "../lib/sharedVariants";
import type { Db } from "./client";
import { settings } from "./schema";

export const sharedVariantsQuery = (db: Db) =>
  db.select({ value: settings.value }).from(settings).where(eq(settings.key, SHARED_VARIANTS_SETTING));

export async function loadSharedVariants(db: Db) {
  const [row] = await sharedVariantsQuery(db);
  return { raw: row?.value, config: parseSharedVariants(row?.value) };
}

export async function saveSharedVariants(db: Db, previous: string | undefined, config: SharedVariants): Promise<boolean> {
  const value = serializeSharedVariants({ ...config, revision: config.revision + 1 });
  const rows = previous === undefined
    ? await db.insert(settings).values({ key: SHARED_VARIANTS_SETTING, value }).onConflictDoNothing().returning({ key: settings.key })
    : await db.update(settings).set({ value })
      .where(and(eq(settings.key, SHARED_VARIANTS_SETTING), eq(settings.value, previous)))
      .returning({ key: settings.key });
  return rows.length > 0;
}
