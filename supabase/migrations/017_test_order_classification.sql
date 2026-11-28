ALTER TABLE orders ADD COLUMN is_test boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN orders.is_test IS 'Clasificación comercial reversible. No anula entradas ni borra cobros o movimientos de caja.';
