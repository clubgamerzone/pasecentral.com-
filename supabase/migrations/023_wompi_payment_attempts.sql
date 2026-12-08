-- Preserve every provider attempt while payments remains the canonical order payment.
CREATE TABLE wompi_payment_attempts (
 transaction_id text PRIMARY KEY CHECK(length(transaction_id) BETWEEN 1 AND 300),
 payment_id uuid NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
 amount_cop integer NOT NULL CHECK(amount_cop>=0),
 currency text NOT NULL CHECK(currency='COP'),
 status text NOT NULL CHECK(status IN ('pending','approved','declined','error','voided')),
 requires_review boolean NOT NULL DEFAULT false,
 first_seen_at timestamptz NOT NULL DEFAULT now(),
 last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wompi_attempts_payment ON wompi_payment_attempts(payment_id,first_seen_at);
CREATE INDEX wompi_attempts_review ON wompi_payment_attempts(payment_id) WHERE requires_review;
ALTER TABLE wompi_payment_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON wompi_payment_attempts FROM anon,authenticated;
INSERT INTO wompi_payment_attempts(transaction_id,payment_id,amount_cop,currency,status,first_seen_at,last_seen_at)
 SELECT provider_transaction_id,id,amount_cop,currency,status,created_at,coalesce(verified_at,created_at)
 FROM payments WHERE provider='wompi' AND provider_transaction_id IS NOT NULL;
