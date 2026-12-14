-- Penjualan 9 & 10 Desember 2026 (38 transaksi), dengan harga lama (Dirty Latte Rp20.000).
-- Deposit Ana (V60, 10 Des, tidak dibuat) tidak dimasukkan karena bukan penjualan.
-- Berjalan di preview dan produksi.

INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Ana',1,'Dirty Latte',NULL,20000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Aqessa',1,'Dirty Latte',NULL,20000,1,'Almond milk add-on','2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Mano',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Ari S',3,'Americano / Long Black','Iced · Sissyphus Blend',15000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Damski',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Goms',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Ghifari',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Bagus',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Ricky',3,'Americano / Long Black','Iced · Sissyphus Blend',15000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Sasa',4,'Filter (V60)','Wonoboyo Air Suction Natural',25000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Della',1,'Dirty Latte',NULL,20000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Shinta',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Mada',1,'Dirty Latte',NULL,20000,1,'10:00 pickup','2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Alvin',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Viko',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Seci',1,'Dirty Latte',NULL,20000,1,NULL,'2026-12-09','dashboard',1796792400,1796792400,1796792400;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Daffa',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Della',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Nadya',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Shinta',2,'Es Kopi Josjis',NULL,17000,1,'Extra shot (Sissyphus)','2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Richard',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Dwiki',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Agnes Corin',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Safira Nabilah',3,'Americano / Long Black','Iced · Sissyphus Blend',15000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Mada',3,'Americano / Long Black','Iced · Sissyphus Blend',15000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Fajar',1,'Dirty Latte',NULL,20000,1,'Fresh ristretto','2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Dwi',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Aldo',2,'Es Kopi Josjis',NULL,17000,1,'+5 ml sugar','2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Seci',2,'Es Kopi Josjis',NULL,17000,1,'Cup drunk by Daniel; Seci may be owed a make-good','2026-12-10','dashboard',1796878800,1796878800,NULL;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Nanda',2,'Es Kopi Josjis',NULL,17000,1,'Extra shot (leftover Sissyphus)','2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Aland',2,'Es Kopi Josjis',NULL,17000,1,'Extra shot, no sugar. Paid Rp17k + Rp7k later','2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Gilbert',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Shinta 2',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Fauzan',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Aloysius',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Daniel',2,'Es Kopi Josjis',NULL,17000,1,'Drank Seci''s cup; paid later','2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Hendri',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO sales (buyer_name,menu_item_id,item_name,variant,item_price,qty,notes,sale_date,source,created_at,paid_at,ready_at)
SELECT 'Agnes',2,'Es Kopi Josjis',NULL,17000,1,NULL,'2026-12-10','dashboard',1796878800,1796878800,1796878800;
--> statement-breakpoint
INSERT INTO `sale_addons` (`sale_id`, `addon_id`, `addon_name`, `addon_price`)
SELECT `id`, 3, 'Almond Milk', 7000 FROM `sales`
WHERE `sale_date` = '2026-12-09' AND `buyer_name` = 'Aqessa';
--> statement-breakpoint
INSERT INTO `sale_addons` (`sale_id`, `addon_id`, `addon_name`, `addon_price`)
SELECT `id`, 1, 'Extra Shot', 7000 FROM `sales`
WHERE `sale_date` = '2026-12-10' AND `buyer_name` = 'Shinta';
--> statement-breakpoint
INSERT INTO `sale_addons` (`sale_id`, `addon_id`, `addon_name`, `addon_price`)
SELECT `id`, 1, 'Extra Shot', 7000 FROM `sales`
WHERE `sale_date` = '2026-12-10' AND `buyer_name` = 'Nanda';
--> statement-breakpoint
INSERT INTO `sale_addons` (`sale_id`, `addon_id`, `addon_name`, `addon_price`)
SELECT `id`, 1, 'Extra Shot', 7000 FROM `sales`
WHERE `sale_date` = '2026-12-10' AND `buyer_name` = 'Aland';
