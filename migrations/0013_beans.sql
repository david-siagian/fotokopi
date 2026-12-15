-- Daftar beans terpusat: tambahan harga per beans dan status habis.
CREATE TABLE `beans` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`surcharge` integer NOT NULL DEFAULT 0,
	`is_available` integer NOT NULL DEFAULT 1,
	`sort_order` integer NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX `beans_name_unique` ON `beans` (`name`);
CREATE TABLE `menu_beans` (
	`menu_item_id` integer NOT NULL REFERENCES `menu_items`(`id`) ON DELETE CASCADE,
	`bean_id` integer NOT NULL REFERENCES `beans`(`id`) ON DELETE CASCADE,
	PRIMARY KEY (`menu_item_id`, `bean_id`)
);
-- Tambahan harga varian yang sudah termasuk di item_price (untuk hitung ulang saat edit).
ALTER TABLE `sales` ADD `option_extra` integer NOT NULL DEFAULT 0;

-- Pindahkan grup "Beans" dari teks varian ke daftar beans. Hanya grup terakhir yang dipindah,
-- karena beans dari daftar selalu diletakkan paling akhir dan varian pesanan lama dicocokkan per urutan.
INSERT OR IGNORE INTO `beans` (`name`, `sort_order`)
SELECT name, row_number() OVER (ORDER BY first_seen) - 1
FROM (
	SELECT c.value AS name, min(m.sort_order * 100000 + m.id * 100 + c.key) AS first_seen
	FROM menu_items m, json_each(m.options) g, json_each(g.value, '$.choices') c
	WHERE g.key = json_array_length(m.options) - 1 AND lower(trim(json_extract(g.value, '$.name'))) = 'beans'
	GROUP BY c.value
);
INSERT OR IGNORE INTO `menu_beans` (`menu_item_id`, `bean_id`)
SELECT m.id, b.id
FROM menu_items m, json_each(m.options) g, json_each(g.value, '$.choices') c
JOIN `beans` b ON b.name = c.value
WHERE g.key = json_array_length(m.options) - 1 AND lower(trim(json_extract(g.value, '$.name'))) = 'beans';
UPDATE `menu_items`
SET `options` = json_remove(`options`, '$[' || (json_array_length(`options`) - 1) || ']')
WHERE json_array_length(`options`) > 0
	AND lower(trim(json_extract(`options`, '$[' || (json_array_length(`options`) - 1) || '].name'))) = 'beans';
