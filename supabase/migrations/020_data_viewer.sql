-- Read-only event analytics is deliberately separate from operational ticket view.
ALTER TABLE event_staff DROP CONSTRAINT event_staff_role_check;
ALTER TABLE event_staff ADD CONSTRAINT event_staff_role_check CHECK(role IN ('organizer','box_office','access_staff','data_viewer'));
ALTER TABLE team_invitations DROP CONSTRAINT team_invitations_role_check;
ALTER TABLE team_invitations ADD CONSTRAINT team_invitations_role_check CHECK(role IN ('platform_admin','organizer','box_office','access_staff','data_viewer','customer'));
ALTER TABLE team_invitations DROP CONSTRAINT team_invitations_check;
ALTER TABLE team_invitations ADD CONSTRAINT team_invitations_check CHECK((role IN ('platform_admin','customer') AND cardinality(event_ids)=0) OR (role IN ('organizer','box_office','access_staff','data_viewer') AND cardinality(event_ids)>0));
ALTER TABLE team_invitations DROP CONSTRAINT employee_invitation_role_check;
ALTER TABLE team_invitations ADD CONSTRAINT employee_invitation_role_check CHECK(role IN ('platform_admin','organizer','box_office','access_staff','data_viewer')) NOT VALID;

CREATE OR REPLACE FUNCTION app_private.can_event(eid uuid, permission text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT app_private.active_user() AND permission IN ('manage','sell','access','view','analytics')
 AND EXISTS(SELECT 1 FROM events e WHERE e.id=eid AND (
   app_private.manages_org(e.organization_id) OR EXISTS(
     SELECT 1 FROM event_staff s WHERE s.event_id=e.id AND s.user_id=auth.uid() AND s.active AND (
       s.role='organizer'
       OR (permission='analytics' AND s.role='data_viewer')
       OR (permission='view' AND s.role IN ('box_office','access_staff'))
       OR (permission='sell' AND s.role='box_office')
       OR (permission='access' AND s.role='access_staff')))))
$$;
REVOKE ALL ON FUNCTION app_private.can_event(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.can_event(uuid,text) TO anon,authenticated;

-- Event metadata only; ticket/order/payment policies retain operational permissions.
DROP POLICY event_read ON events;
CREATE POLICY event_read ON events FOR SELECT USING(status='published' OR app_private.can_event(id,'view') OR app_private.can_event(id,'analytics'));

CREATE OR REPLACE FUNCTION app_private.inviter_authorized(uid uuid, event_ids uuid[], assigned_role text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM profiles WHERE id=uid AND deleted_at IS NULL AND suspended_at IS NULL)
 AND (EXISTS(SELECT 1 FROM platform_admins WHERE user_id=uid)
 OR (assigned_role IN ('organizer','box_office','access_staff','data_viewer') AND cardinality(event_ids)>0
 AND NOT EXISTS(SELECT 1 FROM unnest(event_ids) eid WHERE NOT EXISTS(
 SELECT 1 FROM events e WHERE e.id=eid AND (EXISTS(SELECT 1 FROM organization_members m WHERE m.organization_id=e.organization_id AND m.user_id=uid)
 OR EXISTS(SELECT 1 FROM event_staff s WHERE s.event_id=e.id AND s.user_id=uid AND s.active AND s.role='organizer'))))))
$$;
REVOKE ALL ON FUNCTION app_private.inviter_authorized(uuid,uuid[],text) FROM PUBLIC,anon,authenticated;
