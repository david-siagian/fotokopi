-- Existing orders keep their recorded prices without inventing a per-option breakdown.
ALTER TABLE sales ADD COLUMN option_price_details TEXT;
