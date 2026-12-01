-- Preserve inventory holds while converting selected paper tickets to one sale.
CREATE OR REPLACE FUNCTION app_private.guard_preprinted_capacity() RETURNS trigger LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
DECLARE cap integer; ignored_order uuid; ignored_item uuid; extra jsonb; used_total bigint:=0; held_total bigint; r record;
 excluded uuid[]:=coalesce(nullif(current_setting('app.preprint_activations',true),'')::uuid[],array_remove(ARRAY[nullif(current_setting('app.preprint_activation',true),'')::uuid],NULL));
BEGIN
 IF NOT EXISTS(SELECT 1 FROM preprinted_tickets WHERE event_id=NEW.event_id AND status='stock') THEN RETURN NEW; END IF;
 SELECT capacity INTO cap FROM events WHERE id=NEW.event_id FOR UPDATE;
 IF TG_TABLE_NAME='orders' THEN
  IF NOT (NEW.status IN ('confirmed','partially_refunded','refunded') OR (NEW.status='pending_payment' AND NEW.reservation_expires_at>now())) THEN RETURN NEW; END IF;
  ignored_order:=NEW.id;
  SELECT coalesce(jsonb_agg(jsonb_build_object('ticket_type_id',ticket_type_id,'quantity',quantity)),'[]') INTO extra FROM order_items WHERE order_id=NEW.id;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM orders WHERE id=NEW.order_id AND (status IN ('confirmed','partially_refunded','refunded') OR (status='pending_payment' AND reservation_expires_at>now()))) THEN RETURN NEW; END IF;
  ignored_item:=NEW.id;
  extra:=jsonb_build_array(jsonb_build_object('ticket_type_id',NEW.ticket_type_id,'quantity',NEW.quantity));
 END IF;
 FOR r IN
  SELECT t.id,t.capacity,coalesce(x.n,0) AS used,
    (SELECT count(*) FROM preprinted_tickets p WHERE p.event_id=NEW.event_id AND p.ticket_type_id=t.id AND p.status='stock' AND NOT(p.id=ANY(excluded))) AS held
  FROM ticket_types t LEFT JOIN (
    SELECT ticket_type_id,sum(quantity) AS n FROM (
      SELECT i.ticket_type_id,i.quantity FROM order_items i JOIN orders o ON o.id=i.order_id
      WHERE o.event_id=NEW.event_id AND (ignored_order IS NULL OR o.id<>ignored_order) AND (ignored_item IS NULL OR i.id<>ignored_item)
        AND (o.status IN ('confirmed','partially_refunded','refunded') OR (o.status='pending_payment' AND o.reservation_expires_at>now()))
      UNION ALL SELECT v.ticket_type_id,v.quantity FROM jsonb_to_recordset(extra) AS v(ticket_type_id uuid,quantity integer)
    ) q GROUP BY ticket_type_id
  ) x ON x.ticket_type_id=t.id WHERE t.event_id=NEW.event_id
 LOOP
  IF r.capacity IS NOT NULL AND r.used+r.held>r.capacity THEN RAISE EXCEPTION 'Cupo reservado para boletas preimpresas de la localidad'; END IF;
  used_total:=used_total+r.used;
 END LOOP;
 SELECT count(*) INTO held_total FROM preprinted_tickets p WHERE p.event_id=NEW.event_id AND p.status='stock' AND NOT(p.id=ANY(excluded));
 IF cap IS NOT NULL AND used_total+held_total>cap THEN RAISE EXCEPTION 'Cupo reservado para boletas preimpresas del evento'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION app_private.guard_preprinted_capacity() FROM PUBLIC,anon,authenticated;

-- Public checkout remains capped by validation; paper batches can contain100 seats in one audited sale.
ALTER TABLE order_attendees DROP CONSTRAINT order_attendees_ordinal_check;
ALTER TABLE order_attendees ADD CONSTRAINT order_attendees_ordinal_check CHECK(ordinal BETWEEN 1 AND 100);

CREATE UNIQUE INDEX preprint_activation_request_key ON audit_logs((safe_metadata->>'request_key')) WHERE action='preprint_batch_activated' AND safe_metadata ? 'request_key';
