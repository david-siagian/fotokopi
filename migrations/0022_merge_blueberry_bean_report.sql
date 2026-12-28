-- Gabungkan kedua nama hanya di laporan. Entri Beans dan snapshot transaksi tetap terpisah.
INSERT OR IGNORE INTO settings (key, value)
VALUES ('bean_name_alias:Blueberry Cupcakes', 'Blueberry Waves');

INSERT OR IGNORE INTO settings (key, value)
SELECT 'bean_name_alias_source_id:Blueberry Cupcakes',
  CASE WHEN count(*) = 1 THEN cast(min(id) AS TEXT) ELSE '' END
FROM beans WHERE lower(trim(name)) = 'blueberry cupcakes';

INSERT OR IGNORE INTO settings (key, value)
SELECT 'bean_name_alias_id:Blueberry Cupcakes', cast(min(id) AS TEXT)
FROM beans WHERE lower(trim(name)) = 'blueberry waves'
HAVING count(*) = 1;
