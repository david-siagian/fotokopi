-- Menu awal sesuai poster Fotokopi. Harga bisa diubah dari halaman /dashboard/menu.
INSERT INTO menu_items (name, description, price, options, sort_order) VALUES
  ('Dirty Latte', 'Sissyphus Blend (Chocolate Cake, Orange, Brown Sugar)', 20000, '[]', 1),
  ('Es Kopi Josjis', NULL, 17000, '[]', 2),
  ('Americano / Long Black', 'Pilihan beans: Sissyphus Blend atau Machoffee', 15000,
   '[{"name":"Penyajian","choices":["Hot","Iced"]},{"name":"Beans","choices":["Sissyphus Blend","Machoffee"]}]', 3),
  ('Filter (V60)', 'Limited Edition', 25000,
   '[{"name":"Beans","choices":["Wonoboyo Air Suction Natural","Colombia Berry Guava Ombligon"]}]', 4);

-- Contoh add on (tidak ada di poster), silakan ubah atau nonaktifkan.
INSERT INTO addons (name, price) VALUES
  ('Extra Shot', 5000),
  ('Oat Milk', 6000);
