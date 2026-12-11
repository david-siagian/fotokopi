-- Status pesanan: lunas & siap. Null = belum.
ALTER TABLE `sales` ADD `paid_at` integer;
--> statement-breakpoint
ALTER TABLE `sales` ADD `ready_at` integer;
--> statement-breakpoint
-- Data lama dianggap sudah lunas dan siap.
UPDATE `sales` SET `paid_at` = `created_at`, `ready_at` = `created_at`;
