-- NULL memakai tambahan harga bawaan Beans. Nol adalah harga khusus yang sudah termasuk.
ALTER TABLE menu_beans ADD COLUMN surcharge integer
  CHECK (surcharge IS NULL OR (typeof(surcharge) = 'integer' AND surcharge BETWEEN 0 AND 1000000));
