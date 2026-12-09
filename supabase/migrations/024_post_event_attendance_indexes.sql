-- Existing private audit table retains the origin and idempotency of corrections.
-- No new client grants, RPCs or changes to historical attendance.
CREATE INDEX audit_post_attendance_ticket
  ON audit_logs(entity_id,actor_id,created_at)
  WHERE action='post_event_attendance' AND entity_type='ticket';
CREATE UNIQUE INDEX audit_post_attendance_request
  ON audit_logs(entity_id,(safe_metadata->>'request_id'))
  WHERE action='post_event_attendance_batch';
