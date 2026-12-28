ALTER TABLE menu_items ADD COLUMN serving_mode TEXT CHECK (serving_mode IN ('hot', 'cold', 'both'));
