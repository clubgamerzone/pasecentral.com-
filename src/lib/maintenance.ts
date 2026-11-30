import { z } from "zod";
import type { DB, Tx, Row } from "./db";
import { audit, fail, one, type Actor } from "./service";
import { hash, encrypt, decrypt } from "./crypto";
import { requireOwner, ownerId } from "./owner";
import {
  individualOperations,
  selectionSnapshot,
  applySelection,
} from "./maintenance-selection";
import { closeAccountTx } from "./transfers";
export const maintenanceOperation = z.enum([
  "delete_order",
  "cancel_ticket",
  "delete_ticket",
  "archive_event",
  "restore_event",
  "cancel_tickets",
  "reset_event",
  "delete_event",
  "delete_user",
  "suspend_user",
  "restore_user",
]);
export const maintenanceInput = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("preview"),
    operation: maintenanceOperation,
    target_id: z.uuid(),
  }),
  z.object({
    action: z.literal("confirm"),
    plan_id: z.uuid(),
    confirmation: z.string().max(250),
    reason: z.string().trim().min(5).max(500),
  }),
]);
const tables: Record<string, string> = {
  orders: "SELECT * FROM orders WHERE event_id=$1 ORDER BY id",
  order_items: "SELECT * FROM order_items WHERE event_id=$1 ORDER BY id",
  payments:
    "SELECT p.* FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.event_id=$1 ORDER BY p.id",
  tickets: "SELECT * FROM tickets WHERE event_id=$1 ORDER BY id",
  refunds:
    "SELECT r.* FROM refunds r JOIN orders o ON o.id=r.order_id WHERE o.event_id=$1 ORDER BY r.id",
  cash_sessions: "SELECT * FROM cash_sessions WHERE event_id=$1 ORDER BY id",
  cash_movements:
    "SELECT m.* FROM cash_movements m JOIN cash_sessions c ON c.id=m.cash_session_id WHERE c.event_id=$1 ORDER BY m.id",
  delivery_jobs:
    "SELECT j.* FROM delivery_jobs j JOIN orders o ON o.id=j.order_id WHERE o.event_id=$1 ORDER BY j.id",
  print_jobs:
    "SELECT j.* FROM print_jobs j JOIN tickets t ON t.id=j.ticket_id WHERE t.event_id=$1 ORDER BY j.id",
  check_in_attempts:
    "SELECT * FROM check_in_attempts WHERE event_id=$1 ORDER BY id",
  order_attendees:
    "SELECT a.* FROM order_attendees a JOIN order_items i ON i.id=a.order_item_id WHERE i.event_id=$1 ORDER BY a.id",
  preprint_batches:
    "SELECT * FROM preprint_batches WHERE event_id=$1 ORDER BY id",
  preprinted_tickets:
    "SELECT * FROM preprinted_tickets WHERE event_id=$1 ORDER BY id",
  preprint_print_jobs:
    "SELECT j.* FROM preprint_print_jobs j JOIN preprinted_tickets t ON t.id=j.preprinted_ticket_id WHERE t.event_id=$1 ORDER BY j.id",
  preprint_batch_deletions:
    "SELECT * FROM preprint_batch_deletions WHERE event_id=$1 ORDER BY batch_id",
  ticket_transfers:
    "SELECT r.* FROM ticket_transfers r WHERE EXISTS(SELECT 1 FROM ticket_transfer_items i JOIN tickets t ON t.id=i.ticket_id WHERE i.transfer_id=r.id AND t.event_id=$1) ORDER BY r.id",
  ticket_transfer_items:
    "SELECT i.* FROM ticket_transfer_items i JOIN tickets t ON t.id=i.ticket_id WHERE t.event_id=$1 ORDER BY i.transfer_id,i.ticket_id",
  account_notifications:
    "SELECT n.* FROM account_notifications n WHERE n.order_id IN (SELECT id FROM orders WHERE event_id=$1) OR n.transfer_id IN(SELECT i.transfer_id FROM ticket_transfer_items i JOIN tickets t ON t.id=i.ticket_id WHERE t.event_id=$1) ORDER BY n.id",
  ticket_types: "SELECT * FROM ticket_types WHERE event_id=$1 ORDER BY id",
  pricing_phases:
    "SELECT p.* FROM pricing_phases p JOIN ticket_types t ON t.id=p.ticket_type_id WHERE t.event_id=$1 ORDER BY p.id",
  event_staff:
    "SELECT * FROM event_staff WHERE event_id=$1 ORDER BY user_id,role",
  event_images: "SELECT * FROM event_images WHERE event_id=$1 ORDER BY id",
  event_ticket_art: "SELECT * FROM event_ticket_art WHERE event_id=$1",
  team_invitations:
    "SELECT * FROM team_invitations WHERE $1=ANY(event_ids) ORDER BY id",
};
const lockTables = [
  ...new Set([
    ...Object.keys(tables),
    "events",
    "profiles",
    "platform_admins",
    "organization_members",
    "team_invitations",
    "maintenance_plans",
    "retired_operation_keys",
  ]),
].sort();
type Snapshot = { target: Row; rows: Record<string, Row[]> };
async function snapshot(
  tx: Tx,
  operation: string,
  id: string,
): Promise<Snapshot> {
  if (individualOperations.includes(operation))
    return selectionSnapshot(tx, operation, id);
  if (["delete_user", "suspend_user", "restore_user"].includes(operation)) {
    if (id === (await ownerId(tx)))
      fail("La cuenta principal no se puede eliminar", 409);
    const target = await one(tx, "SELECT * FROM profiles WHERE id=$1", [id]);
    if (target.deleted_at) fail("Esta cuenta ya fue eliminada", 409);
    const rows: Record<string, Row[]> = {};
    for (const [table, sql] of Object.entries({
      platform_admins: "SELECT * FROM platform_admins WHERE user_id=$1",
      organization_members:
        "SELECT * FROM organization_members WHERE user_id=$1 ORDER BY organization_id",
      event_staff:
        "SELECT * FROM event_staff WHERE user_id=$1 ORDER BY event_id,role",
      tickets: "SELECT * FROM tickets WHERE owner_user_id=$1 ORDER BY id",
      orders: "SELECT * FROM orders WHERE buyer_user_id=$1 ORDER BY id",
      cash_sessions:
        "SELECT * FROM cash_sessions WHERE operator_id=$1 ORDER BY id",
    }))
      rows[table] = (await tx.query(sql, [id])).rows;
    rows.ticket_transfers = (
      await tx.query(
        "SELECT * FROM ticket_transfers WHERE from_user_id=$1 OR to_user_id=$1 OR lower(recipient_email)=lower($2) ORDER BY id",
        [id, target.email ?? ""],
      )
    ).rows;
    const transferIds = rows.ticket_transfers.map((r) => r.id);
    rows.ticket_transfer_items = (
      await tx.query(
        "SELECT * FROM ticket_transfer_items WHERE transfer_id=ANY($1::uuid[]) ORDER BY transfer_id,ticket_id",
        [transferIds],
      )
    ).rows;
    rows.tickets = (
      await tx.query(
        "SELECT * FROM tickets WHERE owner_user_id=$1 OR id IN(SELECT ticket_id FROM ticket_transfer_items WHERE transfer_id=ANY($2::uuid[])) ORDER BY id",
        [id, transferIds],
      )
    ).rows;
    rows.orders = (
      await tx.query(
        "SELECT * FROM orders WHERE buyer_user_id=$1 OR id IN(SELECT order_id FROM order_items WHERE id=ANY($2::uuid[])) ORDER BY id",
        [id, rows.tickets.map((t) => t.order_item_id)],
      )
    ).rows;
    rows.order_items = (
      await tx.query(
        "SELECT * FROM order_items WHERE order_id=ANY($1::uuid[]) ORDER BY id",
        [rows.orders.map((o) => o.id)],
      )
    ).rows;
    rows.order_attendees = (
      await tx.query(
        "SELECT * FROM order_attendees WHERE order_item_id=ANY($1::uuid[]) ORDER BY id",
        [rows.order_items.map((i) => i.id)],
      )
    ).rows;
    rows.account_notifications = (
      await tx.query(
        "SELECT * FROM account_notifications WHERE lower(recipient_email)=lower($1) ORDER BY id",
        [target.email ?? ""],
      )
    ).rows;
    rows.delivery_jobs = (
      await tx.query(
        "SELECT j.* FROM delivery_jobs j LEFT JOIN orders o ON o.id=j.order_id WHERE j.recipient_user_id=$1 OR o.buyer_user_id=$1 ORDER BY j.id",
        [id],
      )
    ).rows;
    return { target, rows };
  }
  const target = await one(tx, "SELECT * FROM events WHERE id=$1", [id]);
  const rows: Record<string, Row[]> = {};
  for (const [table, sql] of Object.entries(tables))
    rows[table] = (await tx.query(sql, [id])).rows;
  return { target, rows };
}
function summary(s: Snapshot) {
  return {
    counts: Object.fromEntries(
      Object.entries(s.rows).map(([table, rows]) => [table, rows.length]),
    ),
    approved_cop: (s.rows.payments ?? [])
      .filter((p) => p.status === "approved")
      .reduce((n, p) => n + p.amount_cop, 0),
    valid_tickets: (s.rows.tickets ?? []).filter((t) => t.status === "valid")
      .length,
    used_tickets: (s.rows.tickets ?? []).filter((t) => t.status === "used")
      .length,
  };
}
function confirmation(operation: string, target: Row) {
  const word: Record<string, string> = {
    delete_order: "BORRAR VENTA",
    cancel_ticket: "ANULAR BOLETA",
    delete_ticket: "BORRAR BOLETA",
    archive_event: "ARCHIVAR",
    restore_event: "RESTAURAR",
    cancel_tickets: "ANULAR",
    reset_event: "REINICIAR",
    delete_event: "BORRAR",
    delete_user: "ELIMINAR CUENTA",
    suspend_user: "SUSPENDER CUENTA",
    restore_user: "REACTIVAR CUENTA",
  };
  return `${word[operation]} ${target.slug ?? target.email ?? target.id}`;
}
export async function maintenanceList(db: DB, actor: Actor) {
  await requireOwner(db, actor);
  return {
    events: (
      await db.query(
        "SELECT id,title,slug,status,archived_at FROM events ORDER BY starts_at",
      )
    ).rows,
    users: (
      await db.query(
        "SELECT id,name,email,suspended_at FROM profiles WHERE deleted_at IS NULL AND id<>$1 ORDER BY name",
        [actor.id],
      )
    ).rows,
    history: (
      await db.query(
        "SELECT id,operation,target_id,summary,created_at FROM maintenance_backups ORDER BY created_at DESC LIMIT 30",
      )
    ).rows,
  };
}
export async function maintenancePreview(
  db: DB,
  actor: Actor,
  operation: string,
  id: string,
) {
  return db.transaction(async (tx) => {
    await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    await requireOwner(tx, actor);
    maintenanceOperation.parse(operation);
    const s = await snapshot(tx, operation, id),
      phrase = confirmation(operation, s.target);
    const plan = await one(
      tx,
      "INSERT INTO maintenance_plans(actor_id,operation,target_id,fingerprint,confirmation) VALUES($1,$2,$3,$4,$5) RETURNING id,expires_at",
      [actor.id, operation, id, hash(JSON.stringify(s)), phrase],
    );
    return {
      id: plan.id as string,
      expires_at: plan.expires_at,
      operation,
      title: s.target.title ?? s.target.name,
      confirmation: phrase,
      ...summary(s),
    };
  });
}
async function checkPurge(tx: Tx, s: Snapshot) {
  const id = s.target.id;
  const emails = [
    ...new Set(
      [
        ...s.rows.orders.map((o) => o.buyer_email),
        ...s.rows.ticket_transfers.map((t) => t.recipient_email),
      ]
        .filter(Boolean)
        .map((e: string) => e.toLowerCase()),
    ),
  ];
  if (
    (
      await tx.query(
        "SELECT 1 FROM account_notifications WHERE order_id IS NULL AND transfer_id IS NULL AND lower(recipient_email)=ANY($1::text[]) AND status IN ('pending','failed','processing') AND attempts<6 LIMIT 1",
        [emails],
      )
    ).rows.length
  )
    fail(
      "Hay avisos antiguos pendientes sin referencia al evento. Resuelve esas entregas antes de reiniciar",
      409,
    );
  if (
    s.rows.delivery_jobs.some((j) => j.status === "processing") ||
    s.rows.account_notifications.some((j) => j.status === "processing")
  )
    fail(
      "Hay correos en proceso. Espera que terminen y vuelve a preparar la vista previa",
      409,
    );
  if (
    (
      await tx.query(
        "SELECT 1 FROM check_in_attempts c JOIN tickets t ON t.id=c.ticket_id WHERE t.event_id=$1 AND c.event_id IS DISTINCT FROM $1 LIMIT 1",
        [id],
      )
    ).rows.length
  )
    fail(
      "Hay intentos de acceso relacionados desde otro evento; requiere mantenimiento asistido",
      409,
    );
  if (
    (
      await tx.query(
        "SELECT 1 FROM ticket_transfer_items i JOIN tickets t ON t.id=i.ticket_id WHERE t.event_id<>$1 AND i.transfer_id=ANY($2::uuid[]) LIMIT 1",
        [id, s.rows.ticket_transfers.map((t) => t.id)],
      )
    ).rows.length
  )
    fail(
      "Hay transferencias que incluyen otro evento; resuélvelas antes de reiniciar",
      409,
    );
}
async function purge(
  tx: Tx,
  s: Snapshot,
  backup: string,
  actor: Actor,
  deleteEvent: boolean,
) {
  await checkPurge(tx, s);
  const id = s.target.id;
  for (const o of s.rows.orders)
    await tx.query(
      "INSERT INTO retired_operation_keys(kind,key_hash,backup_id) VALUES('order_request',$1,$2) ON CONFLICT DO NOTHING",
      [hash(o.idempotency_key), backup],
    );
  for (const p of s.rows.payments)
    await tx.query(
      "INSERT INTO retired_operation_keys(kind,key_hash,backup_id) VALUES('payment_reference',$1,$2) ON CONFLICT DO NOTHING",
      [hash(p.reference), backup],
    );
  for (const b of [
    ...s.rows.preprint_batches,
    ...s.rows.preprint_batch_deletions,
  ])
    await tx.query(
      "INSERT INTO retired_operation_keys(kind,key_hash,backup_id) VALUES('preprint_request',$1,$2) ON CONFLICT DO NOTHING",
      [hash(b.request_key), backup],
    );
  const tids = s.rows.tickets.map((t) => t.id),
    oids = s.rows.orders.map((o) => o.id),
    bids = s.rows.preprint_batches.map((b) => b.id),
    transfers = s.rows.ticket_transfers.map((r) => r.id);
  for (const sql of [
    "DELETE FROM account_notifications WHERE order_id=ANY($1::uuid[]) OR transfer_id=ANY($2::uuid[])",
  ])
    await tx.query(sql, [oids, transfers]);
  await tx.query(
    "DELETE FROM ticket_transfer_items WHERE ticket_id=ANY($1::uuid[])",
    [tids],
  );
  await tx.query("DELETE FROM ticket_transfers WHERE id=ANY($1::uuid[])", [
    transfers,
  ]);
  await tx.query(
    "DELETE FROM preprint_print_jobs WHERE preprinted_ticket_id IN(SELECT id FROM preprinted_tickets WHERE event_id=$1)",
    [id],
  );
  await tx.query("DELETE FROM preprinted_tickets WHERE event_id=$1", [id]);
  await tx.query("DELETE FROM preprint_batches WHERE id=ANY($1::uuid[])", [
    bids,
  ]);
  await tx.query("DELETE FROM preprint_batch_deletions WHERE event_id=$1", [
    id,
  ]);
  await tx.query("DELETE FROM print_jobs WHERE ticket_id=ANY($1::uuid[])", [
    tids,
  ]);
  await tx.query("DELETE FROM check_in_attempts WHERE event_id=$1", [id]);
  await tx.query("DELETE FROM tickets WHERE event_id=$1", [id]);
  await tx.query(
    "DELETE FROM cash_movements WHERE cash_session_id IN(SELECT id FROM cash_sessions WHERE event_id=$1)",
    [id],
  );
  for (const table of ["refunds", "delivery_jobs", "payments"])
    await tx.query(`DELETE FROM ${table} WHERE order_id=ANY($1::uuid[])`, [
      oids,
    ]);
  await tx.query("DELETE FROM cash_sessions WHERE event_id=$1", [id]);
  await tx.query(
    "DELETE FROM order_attendees WHERE order_item_id IN(SELECT id FROM order_items WHERE event_id=$1)",
    [id],
  );
  await tx.query("DELETE FROM order_items WHERE event_id=$1", [id]);
  await tx.query("DELETE FROM orders WHERE event_id=$1", [id]);
  if (deleteEvent) {
    // Pending invitations must not grant assignments to an event which no longer exists.
    await tx.query(
      "UPDATE team_invitations SET status='revoked' WHERE $1=ANY(event_ids) AND status='pending' AND cardinality(event_ids)=1",
      [id],
    );
    await tx.query(
      "UPDATE team_invitations SET event_ids=array_remove(event_ids,$1) WHERE $1=ANY(event_ids) AND cardinality(event_ids)>1",
      [id],
    );
    await tx.query(
      "DELETE FROM pricing_phases WHERE ticket_type_id IN(SELECT id FROM ticket_types WHERE event_id=$1)",
      [id],
    );
    for (const table of [
      "ticket_types",
      "event_staff",
      "event_images",
      "event_ticket_art",
    ])
      await tx.query(`DELETE FROM ${table} WHERE event_id=$1`, [id]);
    await tx.query("DELETE FROM events WHERE id=$1", [id]);
  }
  void actor;
}
export async function maintenanceConfirm(
  db: DB,
  actor: Actor,
  planId: string,
  typed: string,
  reason: string,
) {
  return db.transaction(async (tx) => {
    await requireOwner(tx, actor);
    z.string().trim().min(5).max(500).parse(reason);
    await tx.query("SET LOCAL lock_timeout='5s'");
    // Rare administrative operation. Serialize all affected writes, never a client-side delete chain.
    await tx.query(
      `LOCK TABLE ${lockTables.join(",")} IN SHARE ROW EXCLUSIVE MODE`,
    );
    await requireOwner(tx, actor);
    const plan = await one(
      tx,
      "SELECT *,expires_at>now() AS fresh FROM maintenance_plans WHERE id=$1 AND actor_id=$2 FOR UPDATE",
      [planId, actor.id],
    );
    if (plan.executed_at) return plan.result;
    if (!plan.fresh) fail("La vista previa venció; prepárala de nuevo", 409);
    if (typed !== plan.confirmation)
      fail("Escribe exactamente la frase de confirmación", 400);
    const s = await snapshot(tx, plan.operation, plan.target_id);
    if (hash(JSON.stringify(s)) !== plan.fingerprint)
      fail(
        "Los datos cambiaron desde la vista previa; revísalos de nuevo",
        409,
      );
    const data = JSON.stringify({
      version: 1,
      operation: plan.operation,
      snapshot: s,
    });
    if (Buffer.byteLength(data) > 50 * 1024 * 1024)
      fail("El respaldo excede el límite de mantenimiento desde la app", 413);
    const encrypted = encrypt(data);
    if (decrypt(encrypted) !== data) throw Error("Backup verification failed");
    const backup = await one(
      tx,
      "INSERT INTO maintenance_backups(plan_id,actor_id,operation,target_id,summary,payload_encrypted) VALUES($1,$2,$3,$4,$5::jsonb,$6) RETURNING id,payload_encrypted",
      [
        plan.id,
        actor.id,
        plan.operation,
        plan.target_id,
        JSON.stringify(summary(s)),
        encrypted,
      ],
    );
    if (decrypt(backup.payload_encrypted) !== data)
      throw Error("Stored backup verification failed");
    if (
      plan.operation === "delete_user" &&
      [...s.rows.account_notifications, ...s.rows.delivery_jobs].some(
        (j) => j.status === "processing",
      )
    )
      fail("Hay entregas en proceso; espera y prepara otra vista previa", 409);
    switch (plan.operation) {
      case "delete_order":
      case "cancel_ticket":
      case "delete_ticket":
        await applySelection(tx, plan.operation, s, backup.id);
        break;
      case "archive_event":
        if (!s.target.archived_at)
          await tx.query(
            "UPDATE events SET archived_at=now(),archive_previous_status=status,status='finished' WHERE id=$1",
            [s.target.id],
          );
        break;
      case "restore_event":
        if (!s.target.archived_at) fail("El evento no está archivado", 409);
        // Restore to closed sales; reopening still requires the normal publication checks.
        await tx.query(
          "UPDATE events SET archived_at=NULL,archive_previous_status=NULL,status='sales_closed' WHERE id=$1",
          [s.target.id],
        );
        break;
      case "cancel_tickets":
        await tx.query(
          "UPDATE tickets SET status='cancelled' WHERE event_id=$1 AND status IN ('valid','used')",
          [s.target.id],
        );
        await tx.query(
          "UPDATE preprinted_tickets SET status='blocked',blocked_by=$2,blocked_at=now(),block_reason=$3 WHERE event_id=$1 AND status='stock'",
          [s.target.id, actor.id, reason],
        );
        await tx.query(
          "UPDATE orders SET status='cancelled' WHERE event_id=$1 AND status='pending_payment'",
          [s.target.id],
        );
        await tx.query("UPDATE events SET status='cancelled' WHERE id=$1", [
          s.target.id,
        ]);
        break;
      case "reset_event":
      case "delete_event":
        await purge(tx, s, backup.id, actor, plan.operation === "delete_event");
        break;
      case "suspend_user":
        await tx.query("UPDATE profiles SET suspended_at=now() WHERE id=$1", [
          s.target.id,
        ]);
        break;
      case "restore_user":
        await tx.query("UPDATE profiles SET suspended_at=NULL WHERE id=$1", [
          s.target.id,
        ]);
        break;
      case "delete_user":
        await closeAccountTx(
          tx,
          { id: s.target.id, name: s.target.name, email: s.target.email },
          actor,
        );
        await tx.query("UPDATE profiles SET auth_user_id=NULL WHERE id=$1", [
          s.target.id,
        ]);
        // Remove an unused profile completely. If historical rows reference the actor,
        // retain only closeAccountTx's anonymized tombstone instead of breaking those rows.
        const references = (
          await tx.query(
            `SELECT n.nspname AS schema_name,t.relname AS table_name,a.attname AS column_name FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=ANY(c.conkey) WHERE c.contype='f' AND c.confrelid='public.profiles'::regclass ORDER BY n.nspname,t.relname,a.attname`,
          )
        ).rows;
        let referenced = false;
        const quote = (v: string) => '"' + v.replaceAll('"', '""') + '"';
        for (const r of references) {
          if (
            (
              await tx.query(
                `SELECT 1 FROM ${quote(r.schema_name)}.${quote(r.table_name)} WHERE ${quote(r.column_name)}=$1 LIMIT 1`,
                [s.target.id],
              )
            ).rows.length
          ) {
            referenced = true;
            break;
          }
        }
        if (!referenced)
          await tx.query("DELETE FROM profiles WHERE id=$1", [s.target.id]);
        break;
      default:
        fail("Operación desconocida");
    }
    const result = {
      backup_id: backup.id,
      operation: plan.operation,
      completed: true,
    };
    await audit(
      tx,
      actor,
      `owner_${plan.operation}`,
      plan.operation.endsWith("user")
        ? "profile"
        : plan.operation === "delete_order"
          ? "order"
          : plan.operation.endsWith("ticket")
            ? "ticket"
            : "event",
      plan.target_id,
      { backup_id: backup.id, reason, ...summary(s) },
    );
    await tx.query(
      "UPDATE maintenance_plans SET executed_at=now(),result=$2::jsonb WHERE id=$1",
      [plan.id, JSON.stringify(result)],
    );
    return result;
  });
}
export async function maintenanceBackup(db: DB, actor: Actor, id: string) {
  await requireOwner(db, actor);
  return one(
    db,
    "SELECT id,payload_encrypted FROM maintenance_backups WHERE id=$1",
    [id],
  );
}
export async function maintenanceSelectionList(
  db: DB,
  actor: Actor,
  eventId: string,
  query = "",
  page = 0,
) {
  await requireOwner(db, actor);
  const event = await one(db, "SELECT id,title FROM events WHERE id=$1", [
    eventId,
  ]);
  const needle = `%${query.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`,
    offset = page * 25;
  const orderWhere = `o.event_id=$1 AND ($2='%%' OR o.id::text ILIKE $2 OR o.buyer_name ILIKE $2 OR o.buyer_email ILIKE $2 OR EXISTS(SELECT 1 FROM order_items i JOIN tickets t ON t.order_item_id=i.id WHERE i.order_id=o.id AND (t.visible_number ILIKE $2 OR t.security_serial ILIKE $2)))`;
  const ticketWhere = `t.event_id=$1 AND ($2='%%' OR t.visible_number ILIKE $2 OR t.security_serial ILIKE $2 OR o.id::text ILIKE $2 OR o.buyer_name ILIKE $2 OR o.buyer_email ILIKE $2)`;
  const orders = (
    await db.query(
      `SELECT o.id,o.buyer_name,o.buyer_email,o.total_cop,o.status,o.created_at,(SELECT count(*)::int FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=o.id) AS ticket_count FROM orders o WHERE ${orderWhere} ORDER BY o.created_at DESC,o.id LIMIT 25 OFFSET $3`,
      [eventId, needle, offset],
    )
  ).rows;
  const tickets = (
    await db.query(
      `SELECT t.id,t.visible_number,t.security_serial,t.status,i.order_id,i.type_name,o.buyer_name FROM tickets t JOIN order_items i ON i.id=t.order_item_id JOIN orders o ON o.id=i.order_id WHERE ${ticketWhere} ORDER BY t.event_sequence DESC,t.id LIMIT 25 OFFSET $3`,
      [eventId, needle, offset],
    )
  ).rows;
  const orderCount = await one(
    db,
    `SELECT count(*)::int AS n FROM orders o WHERE ${orderWhere}`,
    [eventId, needle],
  );
  const ticketCount = await one(
    db,
    `SELECT count(*)::int AS n FROM tickets t JOIN order_items i ON i.id=t.order_item_id JOIN orders o ON o.id=i.order_id WHERE ${ticketWhere}`,
    [eventId, needle],
  );
  return {
    event,
    orders,
    tickets,
    page,
    order_count: orderCount.n,
    ticket_count: ticketCount.n,
    has_more: (page + 1) * 25 < Math.max(orderCount.n, ticketCount.n),
  };
}
