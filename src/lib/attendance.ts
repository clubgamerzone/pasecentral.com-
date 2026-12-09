import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { DB, Tx } from "./db";
import { audit, fail, lockEvent, one, permit, type Actor } from "./service";
import { hash } from "./crypto";
import { postEventAvailable } from "./attendance-rules";
import type { Command } from "./validation";

const filtersSchema = z.object({
  event_id: z.uuid(),
  channel: z.enum(["", "web", "box_office", "complimentary"]).default(""),
  status: z.enum(["", "valid", "used", "cancelled"]).default("valid"),
  method: z
    .enum(["", "checkout", "cash", "transfer", "complimentary"])
    .default(""),
  type_id: z.union([z.literal(""), z.uuid()]).default(""),
  phase_id: z.union([z.literal(""), z.uuid()]).default(""),
  search: z.string().trim().max(120).default(""),
  page: z.coerce.number().int().min(0).max(100000).default(0),
});
export function attendanceFilters(url: URL) {
  return filtersSchema.parse(Object.fromEntries(url.searchParams));
}
async function manager(tx: Tx, actor: Actor, event: string) {
  const profile = await one(
    tx,
    "SELECT deleted_at,suspended_at FROM profiles WHERE id=$1 FOR KEY SHARE",
    [actor.id],
  );
  if (profile.deleted_at || profile.suspended_at || !actor.email_verified)
    fail("Se requiere una cuenta administrativa activa y verificada", 403);
  await permit(tx, actor, event, "manage");
}

export async function attendanceList(db: DB, actor: Actor, raw: unknown) {
  const f = filtersSchema.parse(raw);
  return db.transaction(async (tx) => {
    await manager(tx, actor, f.event_id);
    const event = await one(tx, "SELECT * FROM events WHERE id=$1", [
      f.event_id,
    ]);
    const where = `t.event_id=$1 AND ($2='' OR o.channel=$2) AND ($3='' OR t.status=$3)
      AND ($4='' OR EXISTS(SELECT 1 FROM payments p WHERE p.order_id=o.id AND p.method=$4))
      AND ($5='' OR t.ticket_type_id::text=$5) AND ($6='' OR i.pricing_phase_id::text=$6)
      AND ($7='' OR position(lower($7) in lower(concat_ws(' ',t.visible_number,t.security_serial,o.buyer_name,o.buyer_email)))>0)`;
    const args = [
      f.event_id,
      f.channel,
      f.status,
      f.method,
      f.type_id,
      f.phase_id,
      f.search,
    ];
    const total = (
      await one(
        tx,
        `SELECT count(*)::int AS n FROM tickets t JOIN order_items i ON i.id=t.order_item_id JOIN orders o ON o.id=i.order_id WHERE ${where}`,
        args,
      )
    ).n;
    const rows = (
      await tx.query(
        `SELECT t.id,t.visible_number,t.security_serial,t.status,t.used_at,i.type_name,i.phase_name,o.channel,o.buyer_name,o.buyer_email,
      (t.status='valid' AND t.used_at IS NULL AND t.refund_id IS NULL AND o.status IN('confirmed','partially_refunded') AND NOT o.is_test
        AND NOT EXISTS(SELECT 1 FROM ticket_transfer_items ti JOIN ticket_transfers tr ON tr.id=ti.transfer_id WHERE ti.ticket_id=t.id AND tr.status='pending')) AS eligible,
      EXISTS(SELECT 1 FROM audit_logs a WHERE a.action='post_event_attendance' AND a.entity_type='ticket' AND a.entity_id=t.id) AS recorded_after_event
      FROM tickets t JOIN order_items i ON i.id=t.order_item_id JOIN orders o ON o.id=i.order_id WHERE ${where}
      ORDER BY t.event_sequence,t.id LIMIT 50 OFFSET $8`,
        [...args, f.page * 50],
      )
    ).rows;
    return { rows, total, page: f.page, available: postEventAvailable(event) };
  });
}

export async function recordAttendance(
  tx: Tx,
  actor: Actor,
  c: Extract<Command, { action: "post_event_attendance" }>,
) {
  await manager(tx, actor, c.event_id);
  const event = await lockEvent(tx, c.event_id);
  const ticketIds = [...c.ticket_ids].sort();
  const fingerprint = hash(JSON.stringify({ ticketIds, reason: c.reason }));
  const prior = (
    await tx.query(
      "SELECT actor_id,safe_metadata FROM audit_logs WHERE action='post_event_attendance_batch' AND entity_id=$1 AND safe_metadata->>'request_id'=$2",
      [c.event_id, c.request_id],
    )
  ).rows[0];
  if (prior) {
    if (
      prior.actor_id !== actor.id ||
      prior.safe_metadata.fingerprint !== fingerprint
    )
      fail("El identificador ya pertenece a otro registro de asistencia", 409);
    return prior.safe_metadata.result;
  }
  if (!postEventAvailable(event))
    fail(
      "El registro posterior solo está disponible después de finalizar el evento y su acceso",
      409,
    );
  const tickets = (
    await tx.query(
      `SELECT t.*,o.status AS order_status,o.is_test FROM tickets t
    JOIN order_items i ON i.id=t.order_item_id JOIN orders o ON o.id=i.order_id
    WHERE t.id=ANY($1::uuid[]) ORDER BY t.id FOR UPDATE OF t`,
      [ticketIds],
    )
  ).rows;
  if (
    tickets.length !== ticketIds.length ||
    tickets.some(
      (t) =>
        t.event_id !== c.event_id ||
        t.status !== "valid" ||
        t.used_at ||
        t.refund_id ||
        t.is_test ||
        !["confirmed", "partially_refunded"].includes(t.order_status),
    )
  )
    fail(
      "La selección cambió o incluye boletas usadas, anuladas, de prueba o de otro evento. Actualiza y vuelve a seleccionar.",
      409,
    );
  if (
    (
      await tx.query(
        "SELECT 1 FROM ticket_transfer_items ti JOIN ticket_transfers tr ON tr.id=ti.transfer_id WHERE ti.ticket_id=ANY($1::uuid[]) AND tr.status='pending' LIMIT 1",
        [ticketIds],
      )
    ).rows.length
  )
    fail(
      "Hay entradas con transferencia pendiente; resuélvela antes de registrar asistencia",
      409,
    );
  const recordedAt = new Date(
    (await one(tx, "SELECT now() AS recorded_at")).recorded_at,
  ).toISOString();
  await tx.query(
    "UPDATE tickets SET status='used',used_at=$2 WHERE id=ANY($1::uuid[])",
    [ticketIds, recordedAt],
  );
  for (const t of tickets) {
    await tx.query(
      `INSERT INTO check_in_attempts(event_id,ticket_id,operator_id,device_id,gate_label,result,request_id,reason)
      VALUES($1,$2,$3,'post-event','Registro posterior','accepted',$4,$5)`,
      [c.event_id, t.id, actor.id, randomUUID(), c.reason],
    );
    await audit(tx, actor, "post_event_attendance", "ticket", t.id, {
      event_id: c.event_id,
      request_id: c.request_id,
      reason: c.reason,
      source: "post_event",
      recorded_at: recordedAt,
      actual_entry_time_known: false,
    });
  }
  const result = { recorded: tickets.length, recorded_at: recordedAt };
  await audit(tx, actor, "post_event_attendance_batch", "event", c.event_id, {
    request_id: c.request_id,
    fingerprint,
    reason: c.reason,
    ticket_ids: ticketIds,
    result,
  });
  return result;
}
