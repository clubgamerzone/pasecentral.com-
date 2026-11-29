import type { Tx, Row } from "./db";
import { fail, one } from "./service";
import { hash } from "./crypto";
export const individualOperations = [
  "delete_order",
  "cancel_ticket",
  "delete_ticket",
];
export async function selectionSnapshot(tx: Tx, operation: string, id: string) {
  const orderAction = operation === "delete_order";
  const target = await one(
    tx,
    orderAction
      ? "SELECT o.*,e.title AS event_title FROM orders o JOIN events e ON e.id=o.event_id WHERE o.id=$1"
      : "SELECT t.*,i.order_id,e.title AS event_title FROM tickets t JOIN order_items i ON i.id=t.order_item_id JOIN events e ON e.id=t.event_id WHERE t.id=$1",
    [id],
  );
  target.title = orderAction
    ? `Venta ${target.id} · ${target.buyer_name ?? ""} · ${target.event_title}`
    : `Boleta ${target.visible_number} · ${target.event_title}`;
  target.slug = orderAction ? target.id : target.visible_number;
  const rows: Record<string, Row[]> = {};
  rows.orders = (
    await tx.query("SELECT * FROM orders WHERE id=$1", [
      orderAction ? id : target.order_id,
    ])
  ).rows;
  const oid = rows.orders[0].id;
  rows.order_items = (
    await tx.query("SELECT * FROM order_items WHERE order_id=$1 ORDER BY id", [
      oid,
    ])
  ).rows;
  rows.tickets = (
    await tx.query(
      orderAction
        ? "SELECT * FROM tickets WHERE order_item_id IN(SELECT id FROM order_items WHERE order_id=$1) ORDER BY id"
        : "SELECT * FROM tickets WHERE id=$1",
      [id],
    )
  ).rows;
  const tids = rows.tickets.map((t) => t.id);
  for (const table of ["payments", "refunds", "delivery_jobs"])
    rows[table] = (
      await tx.query(`SELECT * FROM ${table} WHERE order_id=$1 ORDER BY id`, [
        oid,
      ])
    ).rows;
  rows.cash_movements = (
    await tx.query(
      "SELECT * FROM cash_movements WHERE payment_id=ANY($1::uuid[]) ORDER BY id",
      [rows.payments.map((p) => p.id)],
    )
  ).rows;
  rows.cash_sessions = (
    await tx.query(
      "SELECT * FROM cash_sessions WHERE id IN(SELECT cash_session_id FROM payments WHERE order_id=$1) ORDER BY id",
      [oid],
    )
  ).rows;
  rows.print_jobs = (
    await tx.query(
      "SELECT * FROM print_jobs WHERE ticket_id=ANY($1::uuid[]) ORDER BY id",
      [tids],
    )
  ).rows;
  rows.check_in_attempts = (
    await tx.query(
      "SELECT * FROM check_in_attempts WHERE ticket_id=ANY($1::uuid[]) ORDER BY id",
      [tids],
    )
  ).rows;
  rows.preprinted_tickets = (
    await tx.query(
      "SELECT * FROM preprinted_tickets WHERE activated_ticket_id=ANY($1::uuid[]) ORDER BY id",
      [tids],
    )
  ).rows;
  rows.preprint_print_jobs = (
    await tx.query(
      "SELECT * FROM preprint_print_jobs WHERE preprinted_ticket_id=ANY($1::uuid[]) ORDER BY id",
      [rows.preprinted_tickets.map((p) => p.id)],
    )
  ).rows;
  rows.ticket_transfers = (
    await tx.query(
      "SELECT * FROM ticket_transfers WHERE id IN(SELECT transfer_id FROM ticket_transfer_items WHERE ticket_id=ANY($1::uuid[])) ORDER BY id",
      [tids],
    )
  ).rows;
  const transfers = rows.ticket_transfers.map((t) => t.id);
  rows.ticket_transfer_items = (
    await tx.query(
      "SELECT * FROM ticket_transfer_items WHERE transfer_id=ANY($1::uuid[]) ORDER BY transfer_id,ticket_id",
      [transfers],
    )
  ).rows;
  rows.account_notifications = (
    await tx.query(
      "SELECT * FROM account_notifications WHERE order_id=$1 OR transfer_id=ANY($2::uuid[]) ORDER BY id",
      [oid, transfers],
    )
  ).rows;
  rows.order_attendees = (
    await tx.query(
      "SELECT * FROM order_attendees WHERE order_item_id=ANY($1::uuid[]) ORDER BY id",
      [rows.order_items.map((i) => i.id)],
    )
  ).rows;
  return { target, rows };
}
export async function applySelection(
  tx: Tx,
  operation: string,
  s: Awaited<ReturnType<typeof selectionSnapshot>>,
  backup: string,
) {
  const { target, rows } = s,
    tids = rows.tickets.map((t) => t.id),
    oid = rows.orders[0].id;
  if (operation === "cancel_ticket") {
    await tx.query("UPDATE tickets SET status='cancelled' WHERE id=$1", [
      target.id,
    ]);
    return;
  }
  if (
    rows.delivery_jobs.some((j) => j.status === "processing") ||
    rows.account_notifications.some((j) => j.status === "processing")
  )
    fail("Hay entregas en proceso; espera y prepara otra vista previa", 409);
  if (rows.ticket_transfer_items.some((i) => !tids.includes(i.ticket_id)))
    fail(
      "Esta boleta comparte una transferencia con otras boletas. Resuelve la transferencia antes de borrarla; puedes anularla individualmente.",
      409,
    );
  if (rows.check_in_attempts.some((c) => c.event_id !== target.event_id))
    fail(
      "Hay accesos relacionados desde otro evento; requiere mantenimiento asistido",
      409,
    );
  if (
    operation === "delete_order" &&
    rows.cash_sessions.some((c) => c.closed_at)
  )
    fail(
      "La venta pertenece a una caja cerrada; requiere mantenimiento asistido. Puedes anular sus boletas.",
      409,
    );
  const legacy = (
    await tx.query(
      "SELECT 1 FROM account_notifications WHERE order_id IS NULL AND transfer_id IS NULL AND lower(recipient_email)=ANY($1::text[]) AND status IN('pending','failed','processing') AND attempts<6 LIMIT 1",
      [
        [
          ...new Set(
            [
              rows.orders[0].buyer_email,
              ...rows.ticket_transfers.map((t) => t.recipient_email),
            ]
              .filter(Boolean)
              .map((v: string) => v.toLowerCase()),
          ),
        ],
      ],
    )
  ).rows;
  if (legacy.length)
    fail(
      "Hay avisos antiguos pendientes sin referencia; resuelve esas entregas antes de borrar",
      409,
    );
  const transfers = rows.ticket_transfers.map((t) => t.id);
  await tx.query(
    "DELETE FROM account_notifications WHERE transfer_id=ANY($1::uuid[])",
    [transfers],
  );
  await tx.query(
    "DELETE FROM ticket_transfer_items WHERE ticket_id=ANY($1::uuid[])",
    [tids],
  );
  await tx.query("DELETE FROM ticket_transfers WHERE id=ANY($1::uuid[])", [
    transfers,
  ]);
  await tx.query(
    "DELETE FROM preprint_print_jobs WHERE preprinted_ticket_id=ANY($1::uuid[])",
    [rows.preprinted_tickets.map((p) => p.id)],
  );
  await tx.query(
    "DELETE FROM preprinted_tickets WHERE activated_ticket_id=ANY($1::uuid[])",
    [tids],
  );
  await tx.query("DELETE FROM print_jobs WHERE ticket_id=ANY($1::uuid[])", [
    tids,
  ]);
  await tx.query(
    "DELETE FROM check_in_attempts WHERE ticket_id=ANY($1::uuid[])",
    [tids],
  );
  await tx.query("DELETE FROM tickets WHERE id=ANY($1::uuid[])", [tids]);
  if (operation === "delete_ticket") return; // Purchase amount, purchased quantity and capacity remain unchanged.
  await tx.query(
    "INSERT INTO retired_operation_keys(kind,key_hash,backup_id) VALUES('order_request',$1,$2) ON CONFLICT DO NOTHING",
    [hash(rows.orders[0].idempotency_key), backup],
  );
  for (const p of rows.payments)
    await tx.query(
      "INSERT INTO retired_operation_keys(kind,key_hash,backup_id) VALUES('payment_reference',$1,$2) ON CONFLICT DO NOTHING",
      [hash(p.reference), backup],
    );
  await tx.query("DELETE FROM account_notifications WHERE order_id=$1", [oid]);
  await tx.query(
    "DELETE FROM cash_movements WHERE payment_id=ANY($1::uuid[])",
    [rows.payments.map((p) => p.id)],
  );
  for (const table of ["refunds", "delivery_jobs", "payments"])
    await tx.query(`DELETE FROM ${table} WHERE order_id=$1`, [oid]);
  await tx.query(
    "DELETE FROM order_attendees WHERE order_item_id=ANY($1::uuid[])",
    [rows.order_items.map((i) => i.id)],
  );
  await tx.query("DELETE FROM order_items WHERE order_id=$1", [oid]);
  await tx.query("DELETE FROM orders WHERE id=$1", [oid]);
}
