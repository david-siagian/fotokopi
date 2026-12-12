-- Samakan data master produksi dengan preview (skema sudah sama).
-- Hanya menu & add on; data transaksi (sales, capital_expenses) dan users tidak disentuh.

-- Menu: Dirty Latte (harga & deskripsi baru), Americano (deskripsi baru).
UPDATE `menu_items`
SET `description` = 'Seasonal Blend : Blueberry Cupcakes', `price` = 25000
WHERE `id` = 1;
--> statement-breakpoint
UPDATE `menu_items`
SET `description` = 'Si hitam yang cocok untuk kamu si penakluk'
WHERE `id` = 3;
--> statement-breakpoint

-- Add on: harga Extra Shot & Oat Milk berubah, Almond Milk baru.
UPDATE `addons` SET `price` = 7000 WHERE `id` = 1;
--> statement-breakpoint
UPDATE `addons` SET `price` = 5000 WHERE `id` = 2;
--> statement-breakpoint
INSERT INTO `addons` (`id`, `name`, `price`, `is_active`)
SELECT 3, 'Almond Milk', 7000, 1
WHERE NOT EXISTS (SELECT 1 FROM `addons` WHERE `id` = 3);
