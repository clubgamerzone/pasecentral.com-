-- Presentation boundary only. Never deletes or updates audit_logs.
CREATE TABLE IF NOT EXISTS app_private.audit_reporting_baseline (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  order_deletions_visible_from timestamptz NOT NULL
);
ALTER TABLE app_private.audit_reporting_baseline ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.audit_reporting_baseline FROM PUBLIC, anon, authenticated;

-- Capture the boundary once. Re-running this migration must not hide new entries.
INSERT INTO app_private.audit_reporting_baseline
  (singleton, order_deletions_visible_from)
VALUES (true, statement_timestamp())
ON CONFLICT (singleton) DO NOTHING;
