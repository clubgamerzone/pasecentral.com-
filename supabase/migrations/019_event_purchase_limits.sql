ALTER TABLE events ADD COLUMN max_tickets_per_order integer CHECK(max_tickets_per_order BETWEEN 1 AND 1000000);
ALTER TABLE events ADD COLUMN max_active_tickets_per_user integer CHECK(max_active_tickets_per_user BETWEEN 1 AND 1000000);
CREATE INDEX tickets_owner_event_active ON tickets(owner_user_id,event_id) WHERE status='valid' AND used_at IS NULL;
CREATE INDEX orders_buyer_event_pending ON orders(buyer_user_id,event_id,reservation_expires_at) WHERE status='pending_payment';
