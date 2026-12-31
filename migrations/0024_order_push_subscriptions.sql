-- Notifikasi "pesanan siap" untuk pembeli: token per pesanan publik + langganan push per token.
ALTER TABLE `sales` ADD `notify_token` text;
--> statement-breakpoint
CREATE INDEX `sales_notify_token_idx` ON `sales` (`notify_token`);
--> statement-breakpoint
CREATE TABLE `order_push_subscriptions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`token` text NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `order_push_token_endpoint_idx` ON `order_push_subscriptions` (`token`,`endpoint`);
