-- Kaitkan alias yang dikonfirmasi ke ID katalog jika nama target unik.
INSERT OR IGNORE INTO settings (key, value)
SELECT 'bean_name_alias_id:' || substr(alias.key, length('bean_name_alias:') + 1), cast(min(beans.id) AS TEXT)
FROM settings AS alias
JOIN beans ON lower(trim(beans.name)) = lower(trim(alias.value))
WHERE substr(alias.key, 1, length('bean_name_alias:')) = 'bean_name_alias:'
GROUP BY alias.key
HAVING count(*) = 1;
