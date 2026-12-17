-- Tambahkan grup racikan Josjis yang belum dikonfigurasi. Pesanan lama tetap memakai snapshot aslinya.
UPDATE menu_items AS m
SET options = json_insert(m.options, '$[#]', json_object('name', 'Sugar Level', 'choices', json_array('Normal Sugar', 'Less Sugar', 'No Sugar')))
WHERE lower(trim(m.name)) = 'es kopi josjis'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(m.options) AS g
    WHERE lower(trim(g.value ->> '$.name')) IN ('sugar level', 'sugar', 'gula', 'kemanisan', 'sweetness')
  );

-- Pindahkan pilihan susu yang sudah dijual pada menu ini ke grup yang hanya menerima satu pilihan.
WITH milk_choices AS (
  SELECT m.id AS menu_id, 'Regular Milk' AS name, 0 AS surcharge
  FROM menu_items AS m WHERE lower(trim(m.name)) = 'es kopi josjis'
  UNION ALL
  SELECT ma.menu_item_id,
    CASE lower(trim(a.name)) WHEN 'almond milk' THEN 'Almond Milk' ELSE 'Oat Milk' END,
    a.price
  FROM menu_addons AS ma JOIN addons AS a ON a.id = ma.addon_id
  WHERE a.is_active = 1 AND lower(trim(a.name)) IN ('almond milk', 'oat milk')
)
UPDATE menu_items AS m
SET options = json_insert(m.options, '$[#]', json_object(
  'name', 'Milk Option',
  'choices', json((SELECT json_group_array(name) FROM milk_choices WHERE menu_id = m.id)),
  'extra', json((SELECT json_group_object(name, surcharge) FROM milk_choices WHERE menu_id = m.id AND surcharge > 0))
))
WHERE lower(trim(m.name)) = 'es kopi josjis'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(m.options) AS g WHERE lower(trim(g.value ->> '$.name')) IN ('milk option', 'milk', 'susu')
  );

UPDATE menu_items AS m
SET options = json_insert(m.options, '$[#]', json_object('name', 'Ice Level', 'choices', json_array('Normal Ice', 'Less Ice', 'No Ice')))
WHERE lower(trim(m.name)) = 'es kopi josjis'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(m.options) AS g WHERE lower(trim(g.value ->> '$.name')) IN ('ice level', 'ice', 'es')
  );

WITH shot AS (
  SELECT ma.menu_item_id, min(a.price) AS price
  FROM menu_addons AS ma JOIN addons AS a ON a.id = ma.addon_id
  WHERE lower(trim(a.name)) = 'extra shot' AND a.is_active = 1
  GROUP BY ma.menu_item_id
)
UPDATE menu_items AS m
SET options = json_insert(m.options, '$[#]', json_object(
  'name', 'Espresso',
  'choices', json(CASE WHEN (SELECT price FROM shot WHERE menu_item_id = m.id) IS NULL
                THEN '["Normal Shot"]' ELSE '["Normal Shot","+1 Shot","+2 Shot"]' END),
  'extra', json(COALESCE((SELECT json_object('+1 Shot', price, '+2 Shot', 2 * price) FROM shot WHERE menu_item_id = m.id), '{}'))
))
WHERE lower(trim(m.name)) = 'es kopi josjis'
  AND NOT EXISTS (
    SELECT 1 FROM json_each(m.options) AS g WHERE lower(trim(g.value ->> '$.name')) IN ('espresso', 'shot', 'espresso shot')
  );

-- Lepas hubungan katalog yang sudah digantikan varian. Add-on di menu lain dan rincian historis tetap tersedia.
DELETE FROM menu_addons
WHERE EXISTS (
  SELECT 1
  FROM menu_items AS m
  JOIN addons AS a ON a.id = menu_addons.addon_id
  JOIN json_each(m.options) AS g
  JOIN json_each(g.value, '$.choices') AS c
  WHERE m.id = menu_addons.menu_item_id AND lower(trim(m.name)) = 'es kopi josjis'
    AND (
      (lower(trim(g.value ->> '$.name')) = 'milk option'
        AND lower(trim(c.value)) = lower(trim(a.name)) AND lower(trim(a.name)) IN ('almond milk', 'oat milk'))
      OR (lower(trim(g.value ->> '$.name')) = 'espresso' AND c.value = '+1 Shot' AND lower(trim(a.name)) = 'extra shot')
    )
);
