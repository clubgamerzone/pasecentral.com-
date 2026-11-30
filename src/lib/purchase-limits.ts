import type { Tx, Row } from "./db";
import { fail, one } from "./service";
// Caller locks the event first: reservations, settlement and transfer acceptance share this lock.
export async function purchaseUsage(
  tx: Tx,
  eventId: string,
  userId: string,
  excludeOrder: string | null = null,
) {
  return one(
    tx,
    `SELECT (SELECT count(*)::int FROM tickets WHERE event_id=$1 AND owner_user_id=$2 AND status='valid' AND used_at IS NULL) AS active,
 (SELECT coalesce(sum(i.quantity),0)::int FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.event_id=$1 AND o.buyer_user_id=$2 AND o.status='pending_payment' AND o.reservation_expires_at>now() AND ($3::uuid IS NULL OR o.id<>$3)) AS reserved`,
    [eventId, userId, excludeOrder],
  );
}
export function enforceOrderLimit(e: Row, quantity: number) {
  if (e.max_tickets_per_order != null && quantity > e.max_tickets_per_order)
    fail(
      `Este evento permite como máximo ${e.max_tickets_per_order} boletas por compra, sumando todas las localidades.`,
      409,
    );
}
export async function enforceAccountLimit(
  tx: Tx,
  e: Row,
  userId: string | null,
  quantity: number,
  excludeOrder: string | null = null,
) {
  if (!userId || e.max_active_tickets_per_user == null) return;
  const usage = await purchaseUsage(tx, e.id, userId, excludeOrder);
  if (usage.active + usage.reserved + quantity > e.max_active_tickets_per_user)
    fail(
      `El máximo para este evento es ${e.max_active_tickets_per_user} boletas activas por usuario. Ya tienes ${usage.active} vigentes y ${usage.reserved} reservadas; puedes agregar ${Math.max(0, e.max_active_tickets_per_user - usage.active - usage.reserved)}.`,
      409,
    );
}
export async function purchaseUsageForState(
  tx: Tx,
  userId: string,
  eventIds: string[],
) {
  return (
    await tx.query(
      `SELECT e.id AS event_id,
 (SELECT count(*)::int FROM tickets t WHERE t.event_id=e.id AND t.owner_user_id=$1 AND t.status='valid' AND t.used_at IS NULL) AS active,
 (SELECT coalesce(sum(i.quantity),0)::int FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.event_id=e.id AND o.buyer_user_id=$1 AND o.status='pending_payment' AND o.reservation_expires_at>now()) AS reserved
 FROM events e WHERE e.id=ANY($2::uuid[]) AND e.max_active_tickets_per_user IS NOT NULL`,
      [userId, eventIds],
    )
  ).rows;
}
