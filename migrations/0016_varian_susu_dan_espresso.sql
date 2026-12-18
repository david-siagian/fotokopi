-- Pindahkan pilihan yang sudah dijual ke grup racikan, dengan harga add-on saat ini.
-- Harga dasar, pengaturan Beans, dan snapshot penjualan tidak ikut diubah.
WITH mapped_addons(menu_name, addon_name, group_name, choice_name, choice_order) AS (
  VALUES
    ('dirty latte', 'oat milk', 'Milk Option', 'Oat Milk', 1),
    ('dirty latte', 'almond milk', 'Milk Option', 'Almond Milk', 2),
    ('dirty latte', 'extra shot', 'Espresso', '+1 Shot', 1),
    ('americano / long black', 'extra shot', 'Espresso', '+1 Shot', 1)
),
paid_choices AS (
  SELECT m.id AS menu_id, mapping.group_name, mapping.choice_name, mapping.choice_order, a.price
  FROM menu_items AS m
  JOIN menu_addons AS ma ON ma.menu_item_id = m.id
  JOIN addons AS a ON a.id = ma.addon_id AND a.is_active = 1
  JOIN mapped_addons AS mapping
    ON mapping.menu_name = lower(trim(m.name)) AND mapping.addon_name = lower(trim(a.name))
  WHERE m.is_active = 1 AND NOT EXISTS (
    SELECT 1 FROM json_each(m.options) AS g
    WHERE CASE mapping.group_name
      WHEN 'Milk Option' THEN lower(trim(g.value ->> '$.name')) IN ('milk option', 'milk', 'susu')
      ELSE lower(trim(g.value ->> '$.name')) IN ('espresso', 'shot', 'espresso shot')
    END
  )
),
eligible_groups AS (
  SELECT menu_id, group_name
  FROM paid_choices
  GROUP BY menu_id, group_name
  HAVING count(*) = count(DISTINCT choice_name)
),
all_choices AS (
  SELECT paid.menu_id, paid.group_name, paid.choice_name, paid.choice_order, paid.price
  FROM paid_choices AS paid
  JOIN eligible_groups AS eligible USING (menu_id, group_name)
  UNION ALL
  SELECT menu_id, group_name, CASE group_name WHEN 'Milk Option' THEN 'Regular Milk' ELSE 'Normal Shot' END, 0, 0
  FROM eligible_groups
),
new_groups AS (
  SELECT menu_id, group_name, json_object(
    'name', group_name,
    'choices', json_group_array(choice_name ORDER BY choice_order),
    'extra', json_group_object(choice_name, price) FILTER (WHERE price > 0)
  ) AS value
  FROM all_choices
  GROUP BY menu_id, group_name
)
UPDATE menu_items AS m
SET options = (
  SELECT json_group_array(json(value) ORDER BY position, group_name)
  FROM (
    SELECT value, CAST(key AS integer) AS position, '' AS group_name FROM json_each(m.options)
    UNION ALL
    SELECT value, json_array_length(m.options), group_name FROM new_groups WHERE menu_id = m.id
  )
)
WHERE m.id IN (SELECT menu_id FROM new_groups);

-- Lepas hubungan add-on hanya kalau pilihan yang sama sudah ada dengan harga yang sama.
DELETE FROM menu_addons
WHERE EXISTS (
  SELECT 1
  FROM menu_items AS m
  JOIN addons AS a ON a.id = menu_addons.addon_id AND a.is_active = 1
  JOIN json_each(m.options) AS g
  JOIN json_each(g.value, '$.choices') AS choice
  WHERE m.id = menu_addons.menu_item_id AND m.is_active = 1
    AND (
      (lower(trim(m.name)) = 'dirty latte' AND (g.value ->> '$.name') = 'Milk Option'
        AND lower(trim(a.name)) IN ('oat milk', 'almond milk') AND lower(choice.value) = lower(trim(a.name)))
      OR (lower(trim(m.name)) IN ('dirty latte', 'americano / long black') AND (g.value ->> '$.name') = 'Espresso'
        AND lower(trim(a.name)) = 'extra shot' AND choice.value = '+1 Shot')
    )
    AND a.price = COALESCE((
      SELECT CAST(extra.value AS integer)
      FROM json_each(g.value, '$.extra') AS extra WHERE extra.key = choice.value
    ), 0)
);
