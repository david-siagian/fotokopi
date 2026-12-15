-- Coba-Coba: menu percobaan (belum dirilis ke halaman pesan) beserta bahan & hasilnya.
CREATE TABLE IF NOT EXISTS `trial_recipes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`notes` text,
	`result` text,
	`created_at` integer NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE IF NOT EXISTS `trial_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`trial_id` integer NOT NULL REFERENCES `trial_recipes`(`id`) ON DELETE CASCADE,
	`name` text NOT NULL,
	`qty` real NOT NULL,
	`unit` text NOT NULL,
	`sort_order` integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS `trial_items_trial_idx` ON `trial_items` (`trial_id`);
