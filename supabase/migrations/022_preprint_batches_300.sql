-- Expands paper reservation batches; financial orders keep their own limits.
ALTER TABLE preprint_batches DROP CONSTRAINT preprint_batches_quantity_check;
ALTER TABLE preprint_batches ADD CONSTRAINT preprint_batches_quantity_check
  CHECK(quantity BETWEEN 1 AND 300);
