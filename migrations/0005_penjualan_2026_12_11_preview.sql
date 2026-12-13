-- Penjualan 11 Desember 2026 (32 transaksi). Hanya untuk database PREVIEW:
-- dijaga oleh harga Es Kopi Josjis = 17000 (di produksi harganya 20000), sehingga
-- saat sampai ke main dan dijalankan di fotokopi-db tidak ada baris yang masuk.

INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Daffa',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Fajar',4,'Filter (V60)','Colombia Berry Guava Ombligon',25000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Ana',1,'Dirty Latte',NULL,20000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Alvin',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Fifi',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Shalfa',1,'Dirty Latte',NULL,20000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Echa',1,'Dirty Latte',NULL,20000,1,'no sugar','2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Ilham',2,'Es Kopi Josjis',NULL,17000,1,'es kopi seto ganteng dewe josjis','2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Aldo',2,'Es Kopi Josjis',NULL,17000,1,'es kopi seto ganteng tenan josjis','2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'sahat',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'bagus',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'wiwin',1,'Dirty Latte',NULL,20000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'ex',1,'Dirty Latte',NULL,20000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'gams',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Helmi',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Man',1,'Dirty Latte',NULL,20000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Saka',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Richard',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Ricks',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Gilbert',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'seci',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Ester',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Erika',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Bert.s',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Dwiki Tuyul Penglaris',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Maul',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Ikin',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Idris',1,'Dirty Latte',NULL,20000,1,'more sugar more milk','2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'ari rahmat',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'radityo (asp)',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Safira',4,'Filter (V60)',NULL,25000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Ricky',3,'Americano / Long Black','Iced',15000,1,NULL,'2026-12-11','dashboard',1796965200,1796965200,1796965200
WHERE EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
--> statement-breakpoint
--> statement-breakpoint
INSERT INTO `sale_addons` (`sale_id`, `addon_id`, `addon_name`, `addon_price`)
SELECT `id`, 3, 'Almond Milk', 7000 FROM `sales`
WHERE `sale_date` = '2026-12-11' AND `buyer_name` = 'Echa'
  AND EXISTS (SELECT 1 FROM `menu_items` WHERE `id` = 2 AND `price` = 17000);
