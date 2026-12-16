-- Add on berlaku per menu. Semua add on yang ada dihubungkan ke semua menu yang ada agar perilaku lama tetap sama.
CREATE TABLE `menu_addons` (
	`menu_item_id` integer NOT NULL REFERENCES `menu_items`(`id`) ON DELETE CASCADE,
	`addon_id` integer NOT NULL REFERENCES `addons`(`id`) ON DELETE CASCADE,
	PRIMARY KEY (`menu_item_id`, `addon_id`)
);
INSERT INTO `menu_addons` (`menu_item_id`, `addon_id`)
SELECT m.id, a.id FROM `menu_items` m CROSS JOIN `addons` a;
