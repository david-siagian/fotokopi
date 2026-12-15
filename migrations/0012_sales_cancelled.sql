-- Pesanan dibatalkan (bisa dipulihkan). Null = aktif.
ALTER TABLE `sales` ADD `cancelled_at` integer;
