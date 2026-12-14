-- Resep: takaran bahan per menu (per 1 porsi/cup).
CREATE TABLE IF NOT EXISTS `recipe_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`menu_item_id` integer NOT NULL REFERENCES `menu_items`(`id`) ON DELETE CASCADE,
	`name` text NOT NULL,
	`qty` real NOT NULL,
	`unit` text NOT NULL,
	`sort_order` integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS `recipe_items_menu_idx` ON `recipe_items` (`menu_item_id`);
