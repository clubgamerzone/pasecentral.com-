CREATE TABLE organization_wompi_accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id uuid NOT NULL REFERENCES organizations(id),
 environment text NOT NULL CHECK(environment IN ('test','prod')),
 display_name text NOT NULL,
 public_key text NOT NULL,
 encrypted_credentials text NOT NULL,
 created_by uuid NOT NULL REFERENCES profiles(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX organization_wompi_accounts_org ON organization_wompi_accounts(organization_id);
CREATE TABLE organization_wompi_settings (
 organization_id uuid PRIMARY KEY REFERENCES organizations(id),
 mode text NOT NULL CHECK(mode IN ('platform','account','disabled')),
 account_id uuid REFERENCES organization_wompi_accounts(id),
 CHECK(mode <> 'account' OR account_id IS NOT NULL)
);
-- Preserve routing of existing organizations. New organizations require setup.
INSERT INTO organization_wompi_settings(organization_id,mode) SELECT id,'platform' FROM organizations;
ALTER TABLE payments ADD COLUMN wompi_account_id uuid REFERENCES organization_wompi_accounts(id);
CREATE INDEX payments_wompi_account ON payments(wompi_account_id);
ALTER TABLE organization_wompi_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization_wompi_settings ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
  REVOKE ALL ON organization_wompi_accounts,organization_wompi_settings FROM anon;
 END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
  REVOKE ALL ON organization_wompi_accounts,organization_wompi_settings FROM authenticated;
 END IF;
END $$;
