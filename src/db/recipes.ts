// Simpan resep & coba-coba. Satu batch D1 = satu transaksi: bahan lama hanya terhapus bila bahan baru ikut tersimpan.
import { eq, sql } from "drizzle-orm";
import type { RecipeRow } from "../lib/formErrors";
import type { Db } from "./client";
import { menuItems, recipeItems, trialItems, trialRecipes } from "./schema";

type TrialValues = Pick<typeof trialRecipes.$inferInsert, "name" | "description" | "notes" | "result">;

/** D1 membatasi 100 parameter per perintah; satu baris bahan memakai paling banyak 5. */
const ROWS_PER_INSERT = 20;

function chunks<T>(list: T[]) {
  return Array.from({ length: Math.ceil(list.length / ROWS_PER_INSERT) }, (_, i) => list.slice(i * ROWS_PER_INSERT, (i + 1) * ROWS_PER_INSERT));
}

export async function saveRecipe(db: Db, menuId: number, notes: string | null, rows: RecipeRow[]) {
  const items = rows.map((row, i) => ({ ...row, menuItemId: menuId, sortOrder: i }));
  await db.batch([
    db.update(menuItems).set({ recipeNotes: notes }).where(eq(menuItems.id, menuId)),
    db.delete(recipeItems).where(eq(recipeItems.menuItemId, menuId)),
    ...chunks(items).map((part) => db.insert(recipeItems).values(part)),
  ]);
}

/** `id` 0 = coba-coba baru. */
export async function saveTrial(db: Db, id: number, values: TrialValues, rows: RecipeRow[]) {
  // Coba-coba baru: bahannya memakai ID yang baru saja ditambahkan di batch yang sama.
  const trialId = id || sql<number>`(select max(id) from trial_recipes)`;
  const items = rows.map((row, i) => ({ ...row, trialId, sortOrder: i }));
  const inserts = chunks(items).map((part) => db.insert(trialItems).values(part));
  if (id) {
    await db.batch([
      db.update(trialRecipes).set(values).where(eq(trialRecipes.id, id)),
      db.delete(trialItems).where(eq(trialItems.trialId, id)),
      ...inserts,
    ]);
  } else {
    await db.batch([db.insert(trialRecipes).values(values), ...inserts]);
  }
}
