-- Pengaturan aplikasi (key/value), mis. jam buka-tutup pemesanan.
CREATE TABLE IF NOT EXISTS `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
