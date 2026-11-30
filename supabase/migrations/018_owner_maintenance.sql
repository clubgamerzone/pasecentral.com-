-- Owner-only server maintenance. No browser grants, even for platform admins.
CREATE TABLE platform_owner(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),user_id uuid NOT NULL UNIQUE REFERENCES profiles(id));
CREATE TABLE maintenance_plans(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_id uuid NOT NULL REFERENCES profiles(id),operation text NOT NULL,target_id uuid NOT NULL,fingerprint text NOT NULL,confirmation text NOT NULL,expires_at timestamptz NOT NULL DEFAULT now()+interval '5 minutes',executed_at timestamptz,result jsonb,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE maintenance_backups(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),plan_id uuid NOT NULL UNIQUE REFERENCES maintenance_plans(id),actor_id uuid NOT NULL REFERENCES profiles(id),operation text NOT NULL,target_id uuid NOT NULL,summary jsonb NOT NULL,payload_encrypted text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE retired_operation_keys(kind text NOT NULL CHECK(kind IN ('order_request','preprint_request','payment_reference')),key_hash text NOT NULL,backup_id uuid NOT NULL REFERENCES maintenance_backups(id),PRIMARY KEY(kind,key_hash));
ALTER TABLE events ADD COLUMN archived_at timestamptz;
ALTER TABLE events ADD COLUMN archive_previous_status text;
ALTER TABLE account_notifications ADD COLUMN order_id uuid REFERENCES orders(id) ON DELETE CASCADE;
ALTER TABLE account_notifications ADD COLUMN transfer_id uuid REFERENCES ticket_transfers(id) ON DELETE CASCADE;
CREATE INDEX maintenance_backups_target ON maintenance_backups(target_id,created_at DESC);
CREATE INDEX notification_order ON account_notifications(order_id) WHERE order_id IS NOT NULL;
CREATE INDEX notification_transfer ON account_notifications(transfer_id) WHERE transfer_id IS NOT NULL;
ALTER TABLE platform_owner ENABLE ROW LEVEL SECURITY;
ALTER TABLE maintenance_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE maintenance_backups ENABLE ROW LEVEL SECURITY;
ALTER TABLE retired_operation_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON platform_owner,maintenance_plans,maintenance_backups,retired_operation_keys FROM PUBLIC,anon,authenticated;

ALTER TABLE profiles ADD COLUMN suspended_at timestamptz;
CREATE OR REPLACE FUNCTION app_private.active_user() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$ SELECT EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND deleted_at IS NULL AND suspended_at IS NULL) $$;
REVOKE ALL ON FUNCTION app_private.active_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.active_user() TO anon,authenticated;
