import { enforceOrderLimit, enforceAccountLimit } from "./purchase-limits";
import { randomUUID } from "node:crypto";
import type { DB, Tx, Row } from "./db";
import { hash, token, encrypt, decrypt } from "./crypto";
import { demoMode } from "./config";
import { commands, type Command } from "./validation";
import { ageRangeCanMeetMinimum } from "./account-rules";
export type Actor = {
  id: string;
  name: string;
  email?: string;
  email_verified?: boolean;
};
export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
    public retryAfter?: number,
  ) {
    super(message);
  }
}
export function fail(message: string, status = 400): never {
  throw new AppError(message, status);
}
export async function one(
  tx: Tx,
  sql: string,
  params: unknown[] = [],
): Promise<Row> {
  return (
    (await tx.query(sql, params)).rows[0] ?? fail("Registro no encontrado", 404)
  );
}
export async function admin(tx: Tx, a: Actor) {
  return (
    (await tx.query("SELECT 1 FROM platform_admins WHERE user_id=$1", [a.id]))
      .rows.length > 0
  );
}
export async function can(
  tx: Tx,
  a: Actor,
  eventId: string,
  permission: "manage" | "sell" | "access" | "view" | "analytics",
) {
  if (await admin(tx, a)) return true;
  const e = await one(tx, "SELECT organization_id FROM events WHERE id=$1", [
    eventId,
  ]);
  if (
    (
      await tx.query(
        "SELECT 1 FROM organization_members WHERE user_id=$1 AND organization_id=$2",
        [a.id, e.organization_id],
      )
    ).rows.length
  )
    return true;
  const roles =
    permission === "analytics"
      ? ["organizer", "data_viewer"]
      : permission === "manage"
        ? ["organizer"]
        : permission === "sell"
          ? ["box_office", "organizer"]
          : permission === "access"
            ? ["access_staff", "organizer"]
            : ["box_office", "access_staff", "organizer"];
  return (
    (
      await tx.query(
        "SELECT 1 FROM event_staff WHERE user_id=$1 AND event_id=$2 AND active AND role=ANY($3::text[])",
        [a.id, eventId, roles],
      )
    ).rows.length > 0
  );
}
// Separate from view: view also permits ticket lookup/documents for operational staff.
export async function dataViewerOnly(tx: Tx, a: Actor) {
  return (
    await one(
      tx,
      `SELECT
    EXISTS(SELECT 1 FROM event_staff WHERE user_id=$1 AND active AND role='data_viewer')
    AND NOT EXISTS(SELECT 1 FROM event_staff WHERE user_id=$1 AND active AND role<>'data_viewer')
    AND NOT EXISTS(SELECT 1 FROM platform_admins WHERE user_id=$1)
    AND NOT EXISTS(SELECT 1 FROM organization_members WHERE user_id=$1) AS allowed`,
      [a.id],
    )
  ).allowed as boolean;
}
export async function compatibleStaffRole(
  tx: Tx,
  userId: string,
  eventId: string,
  role: string,
) {
  if (
    (
      await tx.query(
        "SELECT 1 FROM event_staff WHERE user_id=$1 AND event_id=$2 AND active AND ((role='data_viewer') <> ($3='data_viewer')) LIMIT 1",
        [userId, eventId, role],
      )
    ).rows.length
  )
    fail(
      "Visual de datos no se combina con permisos de trabajo en el mismo evento. Usa Editar permisos para cambiar el rol.",
      409,
    );
}
export async function permit(
  tx: Tx,
  a: Actor,
  eventId: string,
  p: "manage" | "sell" | "access" | "view" | "analytics",
) {
  if (!(await can(tx, a, eventId, p)))
    fail("No tienes permiso para esta operación", 403);
}
export async function audit(
  tx: Tx,
  a: Actor | null,
  action: string,
  type: string,
  id: string,
  metadata: Row = {},
) {
  await tx.query(
    "INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,safe_metadata) VALUES($1,$2,$3,$4,$5)",
    [a?.id ?? null, action, type, id, JSON.stringify(metadata)],
  );
}
export async function lockEvent(tx: Tx, id: string) {
  return one(tx, "SELECT * FROM events WHERE id=$1 FOR UPDATE", [id]);
}
async function expire(tx: Tx, eventId: string) {
  await tx.query(
    "UPDATE orders SET status='expired' WHERE event_id=$1 AND status='pending_payment' AND reservation_expires_at<=now()",
    [eventId],
  );
}
async function stock(
  tx: Tx,
  eventId: string,
  typeId?: string,
  excludePreprint?: string | string[],
) {
  const p: unknown[] = [eventId];
  if (typeId) p.push(typeId);
  const held = await one(
    tx,
    "SELECT count(*)::int AS n FROM preprinted_tickets WHERE event_id=$1 AND status='stock' AND ($2::uuid IS NULL OR ticket_type_id=$2) AND NOT(id=ANY($3::uuid[]))",
    [
      eventId,
      typeId ?? null,
      Array.isArray(excludePreprint)
        ? excludePreprint
        : excludePreprint
          ? [excludePreprint]
          : [],
    ],
  );
  return (
    held.n +
    Number(
      (
        await one(
          tx,
          `SELECT coalesce(sum(i.quantity),0)::int AS count FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.event_id=$1 ${typeId ? "AND i.ticket_type_id=$2" : ""} AND ((o.status='pending_payment' AND o.reservation_expires_at>now()) OR o.status IN ('confirmed','partially_refunded','refunded'))`,
          p,
        )
      ).count,
    )
  );
}
// Capacity remains consumed after cancellation/refund; organizer cannot silently resell cancelled credentials.
export async function enough(
  tx: Tx,
  e: Row,
  items: { ticket_type_id: string; quantity: number }[],
  excludePreprint?: string | string[],
) {
  const total = items.reduce((sum, x) => sum + x.quantity, 0);
  if (new Set(items.map((x) => x.ticket_type_id)).size !== items.length)
    fail("Localidades repetidas");
  if (
    e.capacity !== null &&
    (await stock(tx, e.id, undefined, excludePreprint)) + total > e.capacity
  )
    fail("No hay cupo disponible");
  for (const i of items) {
    const t = await one(
      tx,
      "SELECT * FROM ticket_types WHERE id=$1 AND event_id=$2 AND active",
      [i.ticket_type_id, e.id],
    );
    if (
      t.capacity !== null &&
      (await stock(tx, e.id, t.id, excludePreprint)) + i.quantity > t.capacity
    )
      fail(`Sin cupo en ${t.name}`);
  }
}
async function orderPermit(tx: Tx, a: Actor, id: string, manage = false) {
  const o = await one(tx, "SELECT * FROM orders WHERE id=$1", [id]);
  if (!manage && o.buyer_user_id === a.id) return o;
  await permit(tx, a, o.event_id, manage ? "manage" : "sell");
  return o;
}
async function issue(tx: Tx, o: Row, e: Row, preprint?: Row) {
  if (
    (
      await tx.query(
        "SELECT 1 FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1 LIMIT 1",
        [o.id],
      )
    ).rows.length
  )
    return;
  const share = token();
  await tx.query(
    "UPDATE orders SET share_hash=$2,share_encrypted=$3 WHERE id=$1",
    [o.id, hash(share), encrypt(share)],
  );
  let seq = e.next_sequence;
  const attendeeRows = (
    await tx.query(
      "SELECT a.id,a.order_item_id,a.ordinal FROM order_attendees a JOIN order_items i ON i.id=a.order_item_id WHERE i.order_id=$1",
      [o.id],
    )
  ).rows;
  if (preprint?.records) {
    await tx.query(
      `WITH picked AS (
      SELECT p.*,row_number() OVER(ORDER BY event_sequence) AS ordinal FROM preprinted_tickets p WHERE p.id=ANY($1::uuid[])
    ) INSERT INTO tickets(event_id,ticket_type_id,order_item_id,owner_user_id,event_sequence,visible_number,security_serial,credential_hash,credential_encrypted,attendee_id)
    SELECT p.event_id,p.ticket_type_id,i.id,$3,p.event_sequence,p.visible_number,p.security_serial,p.credential_hash,p.credential_encrypted,a.id
    FROM picked p JOIN order_items i ON i.order_id=$2 AND i.ticket_type_id=p.ticket_type_id
    LEFT JOIN order_attendees a ON a.order_item_id=i.id AND a.ordinal=p.ordinal`,
      [preprint.records.map((p: Row) => p.id), o.id, o.buyer_user_id],
    );
  } else
    for (const i of (
      await tx.query(
        "SELECT * FROM order_items WHERE order_id=$1 ORDER BY id",
        [o.id],
      )
    ).rows)
      for (let n = 0; n < i.quantity; n++) {
        const attendee = attendeeRows.find(
          (a) => a.order_item_id === i.id && a.ordinal === n + 1,
        );
        const credential = preprint
          ? decrypt(preprint.credential_encrypted)
          : token();
        const num =
          preprint?.visible_number ??
          `PC-${String(e.id).slice(0, 8).toUpperCase()}-${String(seq).padStart(6, "0")}`;
        await tx.query(
          "INSERT INTO tickets(event_id,ticket_type_id,order_item_id,owner_user_id,event_sequence,visible_number,security_serial,credential_hash,credential_encrypted,attendee_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
          [
            e.id,
            i.ticket_type_id,
            i.id,
            o.buyer_user_id,
            preprint?.event_sequence ?? seq++,
            num,
            preprint?.security_serial ?? token().slice(0, 16).toUpperCase(),
            hash(credential),
            encrypt(credential),
            attendee?.id ?? null,
          ],
        );
      }
  await tx.query("UPDATE events SET next_sequence=$2 WHERE id=$1", [e.id, seq]);
  if (o.gift_email) {
    const { transferTickets, notifyAccount } = await import("./transfers");
    const p = await one(tx, "SELECT name,email FROM profiles WHERE id=$1", [
      o.buyer_user_id,
    ]);
    const ids = (
      await tx.query(
        "SELECT t.id FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1",
        [o.id],
      )
    ).rows.map((t) => t.id);
    await transferTickets(
      tx,
      {
        id: o.buyer_user_id,
        name: p.name,
        email: p.email,
        email_verified: true,
      },
      ids,
      o.gift_email,
      "gift",
    );
    if (p.email)
      await notifyAccount(
        tx,
        p.email,
        "Tu compra para regalo fue confirmada",
        "El destinatario tiene 7 días para aceptar tus entradas desde Mis entradas. Puedes consultar o cancelar la entrega pendiente desde tu cuenta.",
        { order_id: o.id },
      );
  } else if (o.buyer_email)
    await tx.query("INSERT INTO delivery_jobs(order_id) VALUES($1)", [o.id]);
  await audit(tx, null, "tickets_issued", "order", o.id, {
    quantity:
      preprint?.records?.length ?? (preprint ? 1 : seq - e.next_sequence),
  });
}
export async function createOrder(
  tx: Tx,
  a: Actor,
  c: Extract<Command, { action: "reserve" | "sell" }>,
  preprint?: Row,
) {
  const web = c.action === "reserve";
  for (const item of c.items) {
    if (item.attendees && item.attendees.length !== item.quantity)
      fail("Debe haber un registro opcional por cada entrada seleccionada");
    if (
      !c.demographics_consent &&
      item.attendees?.some((p) => p.gender || p.age_band)
    )
      fail(
        "Confirma la autorización para registrar los datos opcionales de asistentes",
      );
  }
  const complimentary = !web && c.method === "complimentary";
  if (!web) await permit(tx, a, c.event_id, complimentary ? "manage" : "sell");
  const e = await lockEvent(tx, c.event_id);
  if (c.action === "reserve") {
    if (!a.email_verified || !a.email)
      fail("Confirma tu correo antes de comprar", 403);
    c.buyer_email = a.email;
    if (c.is_gift && !c.gift_email)
      fail("Indica el correo del destinatario del regalo");
    if (c.is_gift && c.gift_email!.toLowerCase() === a.email.toLowerCase())
      fail("El destinatario del regalo debe ser otra persona");
    if (!c.is_gift && e.minimum_age > 0 && !c.admission_age_confirmed)
      fail(
        `Confirma que los asistentes cumplen la edad mínima de ${e.minimum_age} años`,
      );
  }
  if (
    (
      await tx.query(
        "SELECT 1 FROM retired_operation_keys WHERE kind='order_request' AND key_hash=$1",
        [hash(c.idempotency_key)],
      )
    ).rows.length
  )
    fail(
      "Esta solicitud pertenece a una operación eliminada; inicia una venta nueva",
      410,
    );
  const prior = (
    await tx.query(
      "SELECT id,created_by,event_id FROM orders WHERE idempotency_key=$1",
      [c.idempotency_key],
    )
  ).rows[0];
  if (prior) {
    if (prior.created_by !== a.id || prior.event_id !== e.id)
      fail("Clave de solicitud ya utilizada", 409);
    return { order_id: prior.id };
  }
  if (e.archived_at || e.status !== "published")
    fail("Este evento no tiene ventas abiertas");
  await expire(tx, e.id);
  const requestedQuantity = c.items.reduce((n, i) => n + i.quantity, 0);
  enforceOrderLimit(e, requestedQuantity);
  await enforceAccountLimit(tx, e, web ? a.id : null, requestedQuantity);
  await enough(
    tx,
    e,
    c.items,
    preprint?.records?.map((p: Row) => p.id) ?? preprint?.id,
  );
  const channel = web ? "web" : complimentary ? "complimentary" : "box_office";
  if (
    c.action === "sell" &&
    c.method === "transfer" &&
    (!c.verified || !c.reference)
  )
    fail("Verifica la transferencia y registra su referencia");
  if (complimentary && (!("reason" in c) || !c.reason))
    fail("Registra el motivo de la cortesía");
  const lines: Row[] = [];
  let total = 0;
  for (const i of c.items) {
    const t = await one(
      tx,
      "SELECT * FROM ticket_types WHERE id=$1 AND event_id=$2",
      [i.ticket_type_id, e.id],
    );
    const phase = preprint
      ? {
          id: preprint.pricing_phase_id,
          price_cop: preprint.unit_price_cop,
          name: preprint.phase_name,
        }
      : complimentary
        ? { id: null, price_cop: 0, name: "Cortesía" }
        : await one(
            tx,
            "SELECT * FROM pricing_phases WHERE ticket_type_id=$1 AND channel IN ($2,'both') AND active AND starts_at<=now() AND COALESCE(ends_at,(SELECT e.ends_at FROM events e JOIN ticket_types t ON t.event_id=e.id WHERE t.id=ticket_type_id),'infinity'::timestamptz)>now()",
            [t.id, channel],
          );
    const line = phase.price_cop * i.quantity;
    total += line;
    lines.push({ ...i, type_name: preprint?.type_name ?? t.name, phase, line });
  }
  if (!Number.isSafeInteger(total) || total > 100000000)
    fail("Importe fuera del límite");
  let cash: Row | undefined;
  if (!web && c.method === "cash") {
    cash = (
      await tx.query(
        "SELECT * FROM cash_sessions WHERE event_id=$1 AND operator_id=$2 AND closed_at IS NULL FOR UPDATE",
        [e.id, a.id],
      )
    ).rows[0];
    if (!cash) fail("Abre la caja de este evento antes de cobrar en efectivo");
  }
  const minutes = Math.min(
    60,
    Math.max(1, Number(process.env.RESERVATION_MINUTES ?? 10)),
  );
  const o = await one(
    tx,
    `INSERT INTO orders(event_id,buyer_user_id,buyer_name,buyer_email,buyer_phone,buyer_category,channel,status,reservation_expires_at,subtotal_cop,total_cop,created_by,idempotency_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+($9::int*interval '1 minute'),$10,$10,$11,$12) RETURNING *`,
    [
      e.id,
      web ? a.id : null,
      c.buyer_name || null,
      c.buyer_email || null,
      c.buyer_phone || null,
      c.buyer_category || null,
      channel,
      web ? "pending_payment" : "confirmed",
      minutes,
      total,
      a.id,
      c.idempotency_key,
    ],
  );
  for (const l of lines) {
    const item = await one(
      tx,
      "INSERT INTO order_items(order_id,event_id,ticket_type_id,pricing_phase_id,quantity,unit_price_cop,line_total_cop,type_name,phase_name) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id",
      [
        o.id,
        e.id,
        l.ticket_type_id,
        l.phase.id,
        l.quantity,
        l.phase.price_cop,
        l.line,
        l.type_name,
        l.phase.name,
      ],
    );
    await tx.query(
      "INSERT INTO order_attendees(order_item_id,ordinal,gender,age_band,demographics_consent) SELECT $1,n,CASE WHEN $4::boolean THEN $3::jsonb->(n-1)->>'gender' ELSE NULL END,CASE WHEN $4::boolean THEN $3::jsonb->(n-1)->>'age_band' ELSE NULL END,$4 FROM generate_series(1,$2::int) n",
      [
        item.id,
        l.quantity,
        JSON.stringify(l.attendees ?? []),
        c.demographics_consent,
      ],
    );
  }
  if (c.action === "reserve" && c.is_gift)
    await tx.query("UPDATE orders SET gift_email=$2 WHERE id=$1", [
      o.id,
      c.gift_email!.toLowerCase(),
    ]);
  if (c.action === "reserve" && !c.is_gift) {
    const p = await one(
      tx,
      "SELECT gender,age_band FROM profiles WHERE id=$1",
      [a.id],
    );
    if (!ageRangeCanMeetMinimum(p.age_band, e.minimum_age))
      fail(
        "La edad declarada en tu perfil no cumple la edad mínima del evento",
      );
    if (p.gender || p.age_band)
      await tx.query(
        "UPDATE order_attendees SET gender=$2,age_band=$3,demographics_consent=true WHERE order_item_id=(SELECT id FROM order_items WHERE order_id=$1 AND ticket_type_id=$4 ORDER BY id LIMIT 1) AND ordinal=1",
        [o.id, p.gender, p.age_band, c.items[0].ticket_type_id],
      );
  }
  const payment = await one(
    tx,
    `INSERT INTO payments(order_id,provider,method,reference,amount_cop,status,verified_by,verified_at,cash_session_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [
      o.id,
      web ? "wompi" : "manual",
      web ? "checkout" : c.method,
      `PC-${o.id}`,
      total,
      web ? "pending" : "approved",
      web ? null : a.id,
      web ? null : new Date(),
      cash?.id ?? null,
    ],
  );
  if (web) {
    const { organizationPaymentAccount } = await import("./organization-wompi");
    const accountId = await organizationPaymentAccount(tx, e.organization_id);
    await tx.query("UPDATE payments SET wompi_account_id=$2 WHERE id=$1", [
      payment.id,
      accountId,
    ]);
  }
  if (cash)
    await tx.query(
      "INSERT INTO cash_movements(cash_session_id,payment_id,type,amount_cop,reason,created_by) VALUES($1,$2,'sale',$3,'Venta en efectivo',$4)",
      [cash.id, payment.id, total, a.id],
    );
  if (!web) {
    await tx.query("UPDATE orders SET confirmed_at=now() WHERE id=$1", [o.id]);
    await issue(tx, o, e, preprint);
    await audit(
      tx,
      a,
      complimentary ? "complimentary_issued" : "box_office_sale",
      "order",
      o.id,
      {
        method: c.method,
        reference: c.reference ?? null,
        reason: c.reason ?? null,
      },
    );
  } else await audit(tx, a, "reservation_created", "order", o.id);
  return { order_id: o.id };
}
async function recordWompiAttempt(
  tx: Tx,
  p: Row,
  transactionId: string,
  status: string,
) {
  const result = await tx.query(
    `INSERT INTO wompi_payment_attempts(transaction_id,payment_id,amount_cop,currency,status)
     VALUES($1,$2,$3,$4,$5) ON CONFLICT(transaction_id) DO UPDATE SET
     status=CASE WHEN wompi_payment_attempts.status='approved' THEN 'approved' ELSE EXCLUDED.status END,
     last_seen_at=now()
     WHERE wompi_payment_attempts.payment_id=EXCLUDED.payment_id
       AND wompi_payment_attempts.amount_cop=EXCLUDED.amount_cop
       AND wompi_payment_attempts.currency=EXCLUDED.currency RETURNING transaction_id`,
    [transactionId, p.id, p.amount_cop, p.currency, status],
  );
  if (!result.rows.length)
    fail(
      "La transacción ya pertenece a otro pago o tiene datos distintos",
      409,
    );
}
async function flagWompiReview(tx: Tx, orderId: string, transactionId: string) {
  const changed = await tx.query(
    "UPDATE wompi_payment_attempts SET requires_review=true WHERE transaction_id=$1 AND NOT requires_review RETURNING transaction_id",
    [transactionId],
  );
  if (changed.rows.length)
    await audit(tx, null, "payment_attempt_review", "order", orderId, {
      transactionId,
      reason:
        "Pago aprobado adicional o venta ya emitida: requiere revisión sin duplicar boletas",
    });
}
export async function settle(
  tx: Tx,
  input: {
    orderId: string;
    transactionId: string;
    amount: number;
    currency: string;
    status: string;
    provider?: string;
  },
) {
  const initial = await one(tx, "SELECT * FROM orders WHERE id=$1", [
    input.orderId,
  ]);
  const e = await lockEvent(tx, initial.event_id);
  const o = await one(tx, "SELECT * FROM orders WHERE id=$1 FOR UPDATE", [
    initial.id,
  ]);
  const p = await one(
    tx,
    "SELECT * FROM payments WHERE order_id=$1 FOR UPDATE",
    [o.id],
  );
  if (
    input.currency !== "COP" ||
    input.amount !== o.total_cop * 100 ||
    input.currency !== p.currency ||
    input.amount !== p.amount_cop * 100 ||
    o.channel !== "web"
  )
    fail("El pago no coincide con la orden", 409);
  if (
    !["APPROVED", "DECLINED", "ERROR", "VOIDED", "PENDING"].includes(
      input.status,
    )
  )
    fail("Estado de pago desconocido");
  // Backfill a payment created by the previous app version during rollout.
  if (
    p.provider_transaction_id &&
    p.provider_transaction_id !== input.transactionId
  )
    await recordWompiAttempt(tx, p, p.provider_transaction_id, p.status);
  await recordWompiAttempt(
    tx,
    p,
    input.transactionId,
    input.status.toLowerCase(),
  );
  if (p.status === "approved") {
    if (
      input.status === "APPROVED" &&
      p.provider_transaction_id !== input.transactionId
    ) {
      await flagWompiReview(tx, o.id, input.transactionId);
      return { status: o.status, payment_review: true };
    }
    return { status: o.status };
  }
  if (input.status === "PENDING") return { status: o.status };
  if (
    input.status === "APPROVED" &&
    (["confirmed", "partially_refunded", "refunded"].includes(o.status) ||
      (
        await tx.query(
          "SELECT 1 FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1 LIMIT 1",
          [o.id],
        )
      ).rows.length)
  ) {
    await flagWompiReview(tx, o.id, input.transactionId);
    return { status: o.status, payment_review: true };
  }
  // A failed retry never displaces another recorded attempt; an approved retry may.
  if (
    input.status !== "APPROVED" &&
    p.provider_transaction_id &&
    p.provider_transaction_id !== input.transactionId
  )
    return { status: o.status };
  await tx.query(
    "UPDATE payments SET provider_transaction_id=$2,status=$3,verified_at=now() WHERE id=$1",
    [p.id, input.transactionId, input.status.toLowerCase()],
  );
  if (input.status !== "APPROVED") {
    await tx.query(
      "UPDATE orders SET status='cancelled' WHERE id=$1 AND status IN ('pending_payment','expired')",
      [o.id],
    );
    return { status: "cancelled" };
  }
  await expire(tx, e.id);
  const expired =
    o.status !== "pending_payment" ||
    new Date(o.reservation_expires_at).getTime() <= Date.now();
  if (expired) {
    await tx.query("UPDATE orders SET status='expired' WHERE id=$1", [o.id]);
    const items = (
      await tx.query(
        "SELECT ticket_type_id,quantity FROM order_items WHERE order_id=$1",
        [o.id],
      )
    ).rows as { ticket_type_id: string; quantity: number }[];
    try {
      await enough(tx, e, items);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      await tx.query("UPDATE orders SET status='needs_review' WHERE id=$1", [
        o.id,
      ]);
      await audit(tx, null, "late_payment_no_capacity", "order", o.id);
      return { status: "needs_review" };
    }
  }
  if (e.status === "cancelled" || e.status === "finished") {
    await tx.query("UPDATE orders SET status='needs_review' WHERE id=$1", [
      o.id,
    ]);
    return { status: "needs_review" };
  }
  try {
    const quantity = await one(
      tx,
      "SELECT coalesce(sum(quantity),0)::int AS n FROM order_items WHERE order_id=$1",
      [o.id],
    );
    await enforceAccountLimit(tx, e, o.buyer_user_id, quantity.n, o.id);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    await tx.query("UPDATE orders SET status='needs_review' WHERE id=$1", [
      o.id,
    ]);
    await audit(tx, null, "payment_customer_limit_review", "order", o.id);
    return { status: "needs_review" };
  }
  await tx.query(
    "UPDATE orders SET status='confirmed',confirmed_at=coalesce(confirmed_at,now()) WHERE id=$1",
    [o.id],
  );
  await issue(tx, o, e);
  await audit(tx, null, "payment_approved", "order", o.id, {
    transactionId: input.transactionId,
  });
  return { status: "confirmed" };
}
async function checkin(
  tx: Tx,
  a: Actor,
  c: Extract<Command, { action: "checkin" | "manual_checkin" }>,
) {
  const authorized = await can(tx, a, c.event_id, "access");
  // Event lock serializes expiry, capacity and access transitions across all app instances.
  const e = await lockEvent(tx, c.event_id);
  const prior = (
    await tx.query(
      "SELECT result,ticket_id,operator_id,event_id FROM check_in_attempts WHERE request_id=$1",
      [c.request_id],
    )
  ).rows[0];
  if (prior) {
    if (prior.operator_id !== a.id || prior.event_id !== c.event_id)
      fail("Intento ajeno", 403);
    if (!authorized) return { result: "unauthorized" };
    return { result: prior.result, ticket_id: prior.ticket_id };
  }
  const t = (
    await tx.query(
      c.action === "manual_checkin"
        ? "SELECT * FROM tickets WHERE id=$1 FOR UPDATE"
        : "SELECT * FROM tickets WHERE credential_hash=$1 FOR UPDATE",
      [
        c.action === "manual_checkin"
          ? c.ticket_id
          : hash(c.credential.replace(/^pc:/, "")),
      ],
    )
  ).rows[0];
  const preprint =
    !t && c.action === "checkin"
      ? (
          await tx.query(
            "SELECT event_id,status,visible_number FROM preprinted_tickets WHERE credential_hash=$1",
            [hash(c.credential.replace(/^pc:/, ""))],
          )
        ).rows[0]
      : undefined;
  const now = Date.now();
  const held =
    t &&
    (
      await tx.query(
        "SELECT 1 FROM ticket_transfer_items i JOIN ticket_transfers r ON r.id=i.transfer_id WHERE i.ticket_id=$1 AND r.status='pending' AND r.expires_at>now()",
        [t.id],
      )
    ).rows.length > 0;
  const result = !authorized
    ? "unauthorized"
    : !t
      ? preprint
        ? preprint.event_id !== e.id
          ? "wrong_event"
          : preprint.status === "blocked" || e.status === "cancelled"
            ? "cancelled"
            : preprint.status === "stock"
              ? "not_activated"
              : "cancelled"
        : "unknown_ticket"
      : t.event_id !== e.id
        ? "wrong_event"
        : held
          ? "pending_transfer"
          : t.status === "cancelled" || e.status === "cancelled"
            ? "cancelled"
            : t.status === "used"
              ? "already_used"
              : now < new Date(e.admission_starts_at).getTime() ||
                  ((e.admission_ends_at ?? e.ends_at) != null &&
                    now >=
                      new Date(e.admission_ends_at ?? e.ends_at).getTime()) ||
                  e.status === "finished"
                ? "outside_admission_window"
                : "accepted";
  if (result === "accepted")
    await tx.query(
      "UPDATE tickets SET status='used',used_at=now() WHERE id=$1",
      [t.id],
    );
  await tx.query(
    "INSERT INTO check_in_attempts(event_id,ticket_id,operator_id,device_id,gate_label,result,request_id,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
    [
      e.id,
      authorized ? (t?.id ?? null) : null,
      a.id,
      c.device_id,
      c.gate_label,
      result,
      c.request_id,
      c.action === "manual_checkin" ? c.reason : null,
    ],
  );
  if (c.action === "manual_checkin")
    await audit(tx, a, "manual_checkin", "event", e.id, {
      result,
      reason: c.reason,
    });
  return {
    result,
    ticket_id: authorized ? (t?.id ?? null) : null,
    visible_number: authorized
      ? (t?.visible_number ?? preprint?.visible_number ?? null)
      : null,
  };
}
export async function execute(db: DB, a: Actor, input: unknown): Promise<Row> {
  const c = commands.parse(input);
  const { expireTransfers } = await import("./transfers");
  await expireTransfers(db);
  return db.transaction(async (tx) => {
    const actorProfile = await one(
      tx,
      "SELECT deleted_at,suspended_at FROM profiles WHERE id=$1 FOR KEY SHARE",
      [a.id],
    );
    if (actorProfile.deleted_at) fail("Esta cuenta fue eliminada", 401);
    if (actorProfile.suspended_at) fail("Esta cuenta está suspendida", 401);
    if (
      !["profile_update", "invite_accept", "invite_accept_pending"].includes(
        c.action,
      ) &&
      (await dataViewerOnly(tx, a))
    )
      fail(
        "Visual de datos solo permite consultar indicadores y editar tu perfil",
        403,
      );
    switch (c.action) {
      case "order_test_classification": {
        if (!(await admin(tx, a)))
          fail(
            "Solo el administrador global puede clasificar compras de prueba",
            403,
          );
        const order = await one(
          tx,
          "SELECT id,is_test FROM orders WHERE id=$1 FOR UPDATE",
          [c.order_id],
        );
        if (order.is_test === c.is_test)
          return { order_id: order.id, is_test: c.is_test, unchanged: true };
        await tx.query("UPDATE orders SET is_test=$2 WHERE id=$1", [
          order.id,
          c.is_test,
        ]);
        await audit(
          tx,
          a,
          c.is_test ? "order_marked_test" : "order_restored_commercial",
          "order",
          order.id,
          { reason: c.reason },
        );
        return { order_id: order.id, is_test: c.is_test };
      }
      case "organization_save": {
        if (!(await admin(tx, a)))
          fail(
            "Solo el administrador puede crear o modificar organizaciones",
            403,
          );
        const org = c.organization_id
          ? await one(
              tx,
              "UPDATE organizations SET name=$2 WHERE id=$1 RETURNING id",
              [c.organization_id, c.name],
            )
          : await one(
              tx,
              "INSERT INTO organizations(name) VALUES($1) RETURNING id",
              [c.name],
            );
        await audit(
          tx,
          a,
          c.organization_id ? "organization_updated" : "organization_created",
          "organization",
          org.id,
        );
        return org;
      }
      case "admin_gift_assign":
      case "admin_gift_correct":
      case "admin_gift_cancel":
      case "admin_gift_resend": {
        const { adminGiftCommand } = await import("./admin-tickets");
        return adminGiftCommand(tx, a, c);
      }
      case "transfer_create":
      case "transfer_resolve":
      case "transfer_cancel": {
        const { transferTickets, resolveTransfer } =
          await import("./transfers");
        return c.action === "transfer_create"
          ? transferTickets(tx, a, c.ticket_ids, c.recipient_email)
          : resolveTransfer(
              tx,
              a,
              c.transfer_id,
              c.action === "transfer_resolve" && c.accept,
              c.action === "transfer_cancel",
              c.action === "transfer_resolve" && c.admission_age_confirmed,
            );
      }
      case "profile_update": {
        await tx.query(
          "UPDATE profiles SET name=$2,phone=$3,bio=$4,gender=CASE WHEN $5 THEN $6 ELSE gender END,age_band=CASE WHEN $7 THEN $8 ELSE age_band END,updated_at=now() WHERE id=$1",
          [
            a.id,
            c.name,
            c.phone || null,
            c.bio,
            c.gender !== undefined,
            c.gender ?? null,
            c.age_band !== undefined,
            c.age_band ?? null,
          ],
        );
        await audit(tx, a, "profile_updated", "profile", a.id);
        return {};
      }
      case "invite_create":
      case "invite_resend":
      case "invite_revoke":
      case "invite_accept":
      case "invite_accept_pending": {
        const { invitationCommand } = await import("./invitations");
        return invitationCommand(tx, a, c);
      }
      case "create_event": {
        if (
          new Date(new Date(c.starts_at).getTime() - 5 * 3600000)
            .toISOString()
            .slice(0, 10) !==
          new Date(new Date(c.admission_starts_at).getTime() - 5 * 3600000)
            .toISOString()
            .slice(0, 10)
        )
          fail(
            "La apertura de puertas debe estar en la fecha de inicio del evento",
          );
        if (
          (c.ends_at !== null &&
            new Date(c.ends_at) <= new Date(c.starts_at)) ||
          (c.admission_ends_at !== null &&
            new Date(c.admission_ends_at) <= new Date(c.admission_starts_at))
        )
          fail(
            "El fin del evento y el cierre de puertas deben ser posteriores a sus inicios",
          );
        if (
          !(await admin(tx, a)) &&
          !(
            await tx.query(
              "SELECT 1 FROM organization_members WHERE organization_id=$1 AND user_id=$2",
              [c.organization_id, a.id],
            )
          ).rows.length
        )
          fail("Organización no autorizada", 403);
        const { action: _action, ...data } = c;
        void _action;
        const keys = Object.keys(data);
        const e = await one(
          tx,
          `INSERT INTO events(${keys.join(",")},created_by) VALUES(${keys.map((_, i) => `$${i + 1}`).join(",")},$${keys.length + 1}) RETURNING id`,
          [...Object.values(data), a.id],
        );
        await audit(tx, a, "event_created", "event", e.id);
        return { event_id: e.id };
      }
      case "event_status": {
        await permit(tx, a, c.event_id, "manage");
        const e = await lockEvent(tx, c.event_id);
        if (e.archived_at)
          fail(
            "Restaura el evento desde Mantenimiento antes de cambiar su estado",
            409,
          );
        const transitions: Record<string, string[]> = {
          draft: ["published", "cancelled"],
          published: ["sales_closed", "cancelled"],
          sales_closed: ["published", "finished", "cancelled"],
          finished: [],
          cancelled: [],
        };
        if (!transitions[e.status].includes(c.status))
          fail("Transición de evento no permitida");
        if (c.status === "published") {
          const types = (
            await tx.query(
              "SELECT id FROM ticket_types WHERE event_id=$1 AND active",
              [e.id],
            )
          ).rows;
          if (!types.length) fail("Crea al menos una localidad y sus precios");
          for (const t of types)
            for (const ch of ["web", "box_office"])
              if (
                !(
                  await tx.query(
                    "SELECT 1 FROM pricing_phases WHERE ticket_type_id=$1 AND channel IN ($2,'both') AND active AND starts_at<=now() AND COALESCE(ends_at,(SELECT e.ends_at FROM events e JOIN ticket_types t ON t.event_id=e.id WHERE t.id=ticket_type_id),'infinity'::timestamptz)>now()",
                    [t.id, ch],
                  )
                ).rows.length
              )
                fail(
                  "Todas las localidades necesitan precios vigentes web y taquilla",
                );
        }
        await tx.query("UPDATE events SET status=$2 WHERE id=$1", [
          e.id,
          c.status,
        ]);
        if (c.status === "cancelled") {
          await tx.query(
            "UPDATE tickets SET status='cancelled' WHERE event_id=$1 AND status='valid'",
            [e.id],
          );
          await tx.query(
            "UPDATE orders SET status='cancelled' WHERE event_id=$1 AND status='pending_payment'",
            [e.id],
          );
        }
        await audit(tx, a, "event_status_changed", "event", e.id, {
          from: e.status,
          to: c.status,
        });
        return {};
      }
      case "update_event": {
        if (
          new Date(new Date(c.starts_at).getTime() - 5 * 3600000)
            .toISOString()
            .slice(0, 10) !==
          new Date(new Date(c.admission_starts_at).getTime() - 5 * 3600000)
            .toISOString()
            .slice(0, 10)
        )
          fail(
            "La apertura de puertas debe estar en la fecha de inicio del evento",
          );
        await permit(tx, a, c.event_id, "manage");
        const e = await lockEvent(tx, c.event_id);
        await expire(tx, e.id);
        if (
          (c.ends_at !== null &&
            new Date(c.ends_at) <= new Date(c.starts_at)) ||
          (c.admission_ends_at !== null &&
            new Date(c.admission_ends_at) <= new Date(c.admission_starts_at))
        )
          fail(
            "El fin del evento y el cierre de puertas deben ser posteriores a sus inicios",
          );
        if (c.capacity !== null && c.capacity < (await stock(tx, e.id)))
          fail("El aforo no puede ser menor que las entradas comprometidas");
        const largest = await one(
          tx,
          "SELECT coalesce(max(capacity),0)::int AS capacity,count(*) FILTER (WHERE capacity IS NULL)::int AS unlimited FROM ticket_types WHERE event_id=$1",
          [e.id],
        );
        if (c.capacity !== null && largest.unlimited > 0)
          fail(
            "Define primero un cupo para las localidades ilimitadas antes de limitar el aforo del evento",
          );
        if (c.capacity !== null && c.capacity < largest.capacity)
          fail(
            "Reduce primero el cupo de las localidades que superan el nuevo aforo",
          );
        const { action: _action, event_id: _id, ...data } = c;
        void _action;
        void _id;
        const keys = Object.keys(data);
        await tx.query(
          `UPDATE events SET ${keys.map((k, i) => `${k}=$${i + 2}`).join(",")} WHERE id=$1`,
          [e.id, ...Object.values(data)],
        );
        await audit(tx, a, "event_updated", "event", e.id, {
          fields: keys,
          capacity_before: e.capacity,
          capacity_after: c.capacity,
        });
        return {};
      }
      case "update_type": {
        await permit(tx, a, c.event_id, "manage");
        const e = await lockEvent(tx, c.event_id);
        await expire(tx, e.id);
        const t = await one(
          tx,
          "SELECT * FROM ticket_types WHERE id=$1 AND event_id=$2",
          [c.ticket_type_id, e.id],
        );
        if (c.capacity === null && e.capacity !== null)
          fail("El cupo ilimitado requiere un evento con aforo ilimitado");
        if (
          e.capacity !== null &&
          c.capacity !== null &&
          c.capacity > e.capacity
        )
          fail(
            "Cupo de localidad mayor al aforo; aumenta primero el aforo del evento",
          );
        if (c.capacity !== null && c.capacity < (await stock(tx, e.id, t.id)))
          fail(
            "El cupo no puede ser menor que las entradas comprometidas de esta localidad",
          );
        await tx.query(
          "UPDATE ticket_types SET name=$2,capacity=$3 WHERE id=$1",
          [t.id, c.name, c.capacity],
        );
        await audit(tx, a, "type_updated", "ticket_type", t.id, {
          capacity_before: t.capacity,
          capacity_after: c.capacity,
        });
        return {};
      }
      case "event_cover": {
        await permit(tx, a, c.event_id, "manage");
        await lockEvent(tx, c.event_id);
        const image = await one(
          tx,
          "SELECT path FROM event_images WHERE id=$1 AND event_id=$2",
          [c.image_id, c.event_id],
        );
        await tx.query("UPDATE events SET cover_path=$2 WHERE id=$1", [
          c.event_id,
          image.path,
        ]);
        await audit(tx, a, "event_cover_updated", "event", c.event_id, {
          image_id: c.image_id,
        });
        return {};
      }
      case "add_type": {
        await permit(tx, a, c.event_id, "manage");
        const e = await lockEvent(tx, c.event_id);
        if (c.capacity === null && e.capacity !== null)
          fail("El cupo ilimitado requiere un evento con aforo ilimitado");
        if (
          e.capacity !== null &&
          c.capacity !== null &&
          c.capacity > e.capacity
        )
          fail("Cupo de localidad mayor al aforo");
        const t = await one(
          tx,
          "INSERT INTO ticket_types(event_id,name,capacity) VALUES($1,$2,$3) RETURNING id",
          [e.id, c.name, c.capacity],
        );
        await audit(tx, a, "type_created", "ticket_type", t.id);
        return { ticket_type_id: t.id };
      }
      case "update_phase": {
        if (c.ends_at && new Date(c.ends_at) <= new Date(c.starts_at))
          fail("El fin de la fase debe ser posterior al inicio");
        await permit(tx, a, c.event_id, "manage");
        await lockEvent(tx, c.event_id);
        if (c.ends_at === null) {
          const event = await one(
            tx,
            "SELECT ends_at FROM events WHERE id=$1",
            [c.event_id],
          );
          if (event.ends_at && new Date(event.ends_at) <= new Date(c.starts_at))
            fail("El inicio de la fase debe ser anterior al final del evento");
        }
        const p = await one(
          tx,
          "SELECT p.id FROM pricing_phases p JOIN ticket_types t ON t.id=p.ticket_type_id WHERE p.id=$1 AND t.event_id=$2",
          [c.phase_id, c.event_id],
        );
        await tx.query(
          "UPDATE pricing_phases SET name=$2,channel=$3,price_cop=$4,starts_at=$5,ends_at=$6 WHERE id=$1",
          [p.id, c.name, c.channel, c.price_cop, c.starts_at, c.ends_at],
        );
        await audit(tx, a, "phase_updated", "pricing_phase", p.id);
        return {};
      }
      case "add_phase": {
        if (c.ends_at && new Date(c.ends_at) <= new Date(c.starts_at))
          fail("El fin de la fase debe ser posterior al inicio");
        await permit(tx, a, c.event_id, "manage");
        await lockEvent(tx, c.event_id);
        if (c.ends_at === null) {
          const event = await one(
            tx,
            "SELECT ends_at FROM events WHERE id=$1",
            [c.event_id],
          );
          if (event.ends_at && new Date(event.ends_at) <= new Date(c.starts_at))
            fail("El inicio de la fase debe ser anterior al final del evento");
        }
        await one(
          tx,
          "SELECT id FROM ticket_types WHERE id=$1 AND event_id=$2",
          [c.ticket_type_id, c.event_id],
        );
        const p = await one(
          tx,
          "INSERT INTO pricing_phases(ticket_type_id,channel,name,price_cop,starts_at,ends_at) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
          [
            c.ticket_type_id,
            c.channel,
            c.name,
            c.price_cop,
            c.starts_at,
            c.ends_at,
          ],
        );
        await audit(tx, a, "phase_created", "pricing_phase", p.id);
        return {};
      }
      case "phase_active": {
        await permit(tx, a, c.event_id, "manage");
        await lockEvent(tx, c.event_id);
        await one(
          tx,
          "SELECT p.id FROM pricing_phases p JOIN ticket_types t ON t.id=p.ticket_type_id WHERE p.id=$1 AND t.event_id=$2",
          [c.phase_id, c.event_id],
        );
        await tx.query("UPDATE pricing_phases SET active=$2 WHERE id=$1", [
          c.phase_id,
          c.active,
        ]);
        await audit(
          tx,
          a,
          "phase_active_changed",
          "pricing_phase",
          c.phase_id,
          { active: c.active },
        );
        return {};
      }
      case "team_update": {
        const { updateTeam } = await import("./team");
        return updateTeam(tx, a, c);
      }
      case "staff": {
        await one(
          tx,
          "SELECT id FROM profiles WHERE id=$1 AND deleted_at IS NULL FOR KEY SHARE",
          [c.user_id],
        );
        await one(tx, "SELECT id FROM events WHERE id=$1 FOR UPDATE", [
          c.event_id,
        ]);
        await permit(tx, a, c.event_id, "manage");
        if (c.active)
          await compatibleStaffRole(tx, c.user_id, c.event_id, c.role);
        await tx.query(
          "INSERT INTO event_staff(event_id,user_id,role,active) VALUES($1,$2,$3,$4) ON CONFLICT(event_id,user_id,role) DO UPDATE SET active=excluded.active",
          [c.event_id, c.user_id, c.role, c.active],
        );
        await audit(tx, a, "staff_assigned", "event", c.event_id, {
          user_id: c.user_id,
          role: c.role,
          active: c.active,
        });
        return {};
      }
      case "member": {
        if (!(await admin(tx, a))) fail("Solo administrador global", 403);
        if (c.active)
          await tx.query(
            "INSERT INTO organization_members VALUES($1,$2,'organizer') ON CONFLICT DO NOTHING",
            [c.organization_id, c.user_id],
          );
        else
          await tx.query(
            "DELETE FROM organization_members WHERE organization_id=$1 AND user_id=$2",
            [c.organization_id, c.user_id],
          );
        await audit(
          tx,
          a,
          "organization_membership",
          "organization",
          c.organization_id,
          { user_id: c.user_id, active: c.active },
        );
        return {};
      }
      case "reserve":
      case "sell":
        return createOrder(tx, a, c);
      case "preprint_create":
      case "preprint_lookup":
      case "preprint_activate":
      case "preprint_activate_selection":
      case "preprint_block":
      case "preprint_block_selection":
      case "preprint_delete":
      case "preprint_assign":
      case "preprint_print_request":
      case "preprint_print_results":
      case "preprint_print_result": {
        const { preprintCommand } = await import("./preprints");
        return preprintCommand(tx, a, c);
      }
      case "post_event_attendance": {
        const { recordAttendance } = await import("./attendance");
        return recordAttendance(tx, a, c);
      }
      case "checkin":
      case "manual_checkin":
        return checkin(tx, a, c);
      case "scan_auto": {
        // Resolve only from the secret credential; never trust an event supplied by a client.
        const t = (
          await tx.query(
            "SELECT event_id FROM tickets WHERE credential_hash=$1 UNION SELECT event_id FROM preprinted_tickets WHERE credential_hash=$1 LIMIT 1",
            [hash(c.credential.replace(/^pc:/, ""))],
          )
        ).rows[0];
        if (!t) {
          await audit(tx, a, "scan_unknown", "checkin", c.request_id, {
            device_id: c.device_id,
            gate_label: c.gate_label,
          });
          return { result: "unknown_ticket" };
        }
        const r = await checkin(tx, a, {
          ...c,
          action: "checkin",
          event_id: t.event_id,
        });
        if (r.result === "unauthorized") return { result: "unauthorized" };
        const e = await one(tx, "SELECT title FROM events WHERE id=$1", [
          t.event_id,
        ]);
        return { ...r, event_title: e.title, event_id: t.event_id };
      }
      case "demo_payment": {
        if (!demoMode()) fail("Pago simulado deshabilitado", 403);
        const o = await orderPermit(tx, a, c.order_id);
        return settle(tx, {
          orderId: o.id,
          transactionId: `DEMO-${o.id}`,
          amount: o.total_cop * 100,
          currency: "COP",
          status: "APPROVED",
        });
      }
      case "checkout": {
        const o = await orderPermit(tx, a, c.order_id);
        if (
          o.status !== "pending_payment" ||
          new Date(o.reservation_expires_at).getTime() <= Date.now()
        )
          fail("La reserva ya no está vigente");
        const { checkout } = await import("./wompi");
        const { orderWompi } = await import("./organization-wompi");
        return checkout(o, await orderWompi(tx, o.id));
      }
      case "reconcile": {
        const o = await orderPermit(tx, a, c.order_id, true);
        const { transaction } = await import("./wompi");
        const { orderWompi } = await import("./organization-wompi");
        const p = await transaction(
          c.transaction_id,
          await orderWompi(tx, o.id),
        );
        if (p.reference !== `PC-${o.id}`) fail("Referencia incorrecta");
        const result = await settle(tx, {
          orderId: o.id,
          transactionId: p.id,
          amount: p.amount_in_cents,
          currency: p.currency,
          status: p.status,
        });
        await audit(tx, a, "payment_reconciled", "order", o.id);
        return result;
      }
      case "cash_open": {
        await permit(tx, a, c.event_id, "sell");
        await lockEvent(tx, c.event_id);
        const existing = (
          await tx.query(
            "SELECT id FROM cash_sessions WHERE event_id=$1 AND operator_id=$2 AND closed_at IS NULL FOR UPDATE",
            [c.event_id, a.id],
          )
        ).rows[0];
        if (existing) return { session_id: existing.id, already_open: true };
        const s = await one(
          tx,
          "INSERT INTO cash_sessions(event_id,operator_id,opening_cash_cop) VALUES($1,$2,$3) RETURNING id",
          [c.event_id, a.id, c.opening_cash_cop],
        );
        await audit(tx, a, "cash_opened", "cash_session", s.id);
        return { session_id: s.id, already_open: false };
      }
      case "cash_move":
      case "cash_close": {
        await permit(tx, a, c.event_id, "sell");
        await lockEvent(tx, c.event_id);
        const s = await one(
          tx,
          "SELECT * FROM cash_sessions WHERE id=$1 AND event_id=$2 AND operator_id=$3 AND closed_at IS NULL FOR UPDATE",
          [c.session_id, c.event_id, a.id],
        );
        if (c.action === "cash_move") {
          await tx.query(
            "INSERT INTO cash_movements(cash_session_id,type,amount_cop,reason,created_by) VALUES($1,$2,$3,$4,$5)",
            [s.id, c.type, c.amount_cop, c.reason, a.id],
          );
          await audit(tx, a, "cash_movement", "cash_session", s.id, {
            type: c.type,
            amount: c.amount_cop,
          });
          return {};
        }
        const sums = await one(
          tx,
          "SELECT coalesce(sum(CASE WHEN type IN ('out','refund') THEN -amount_cop ELSE amount_cop END),0)::int AS amount FROM cash_movements WHERE cash_session_id=$1",
          [s.id],
        );
        const expected = s.opening_cash_cop + sums.amount;
        await tx.query(
          "UPDATE cash_sessions SET closed_at=now(),declared_cash_cop=$2,expected_cash_cop=$3,difference_cop=$2::int-$3::int,notes=$4 WHERE id=$1",
          [s.id, c.declared_cash_cop, expected, c.notes],
        );
        await audit(tx, a, "cash_closed", "cash_session", s.id, {
          expected,
          declared: c.declared_cash_cop,
        });
        return { expected, difference: c.declared_cash_cop - expected };
      }
      case "cancel_ticket":
      case "replace_ticket": {
        const initial = await one(tx, "SELECT * FROM tickets WHERE id=$1", [
          c.ticket_id,
        ]);
        await permit(tx, a, initial.event_id, "manage");
        await lockEvent(tx, initial.event_id);
        const t = await one(
          tx,
          "SELECT * FROM tickets WHERE id=$1 FOR UPDATE",
          [c.ticket_id],
        );
        if (t.status !== "valid") fail("Solo se modifica una entrada vigente");
        if (c.action === "cancel_ticket")
          await tx.query("UPDATE tickets SET status='cancelled' WHERE id=$1", [
            t.id,
          ]);
        else {
          const v = token();
          await tx.query(
            "UPDATE tickets SET credential_hash=$2,credential_encrypted=$3,credential_version=credential_version+1 WHERE id=$1",
            [t.id, hash(v), encrypt(v)],
          );
        }
        await audit(tx, a, c.action, "ticket", t.id, { reason: c.reason });
        return {};
      }
      case "refund": {
        const o = await orderPermit(tx, a, c.order_id, true);
        await lockEvent(tx, o.event_id);
        const locked = await one(
          tx,
          "SELECT * FROM orders WHERE id=$1 FOR UPDATE",
          [o.id],
        );
        if (
          !["confirmed", "partially_refunded", "needs_review"].includes(
            locked.status,
          )
        )
          fail("Orden no reembolsable");
        const payment = await one(
          tx,
          "SELECT * FROM payments WHERE order_id=$1 AND status='approved'",
          [o.id],
        );
        const prev = await one(
          tx,
          "SELECT coalesce(sum(amount_cop),0)::int AS amount FROM refunds WHERE order_id=$1",
          [o.id],
        );
        if (c.amount_cop + prev.amount > o.total_cop)
          fail("Devolución supera el cobro");
        if (
          !c.ticket_ids.length &&
          !["needs_review", "partially_refunded"].includes(locked.status)
        )
          fail("Selecciona las entradas afectadas");
        if (
          !c.ticket_ids.length &&
          (
            await tx.query(
              "SELECT 1 FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1",
              [o.id],
            )
          ).rows.length
        )
          fail("Selecciona las entradas afectadas");
        const selected = (
          await tx.query(
            "SELECT t.* FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1 AND t.id=ANY($2::uuid[]) AND t.refund_id IS NULL FOR UPDATE OF t",
            [o.id, c.ticket_ids],
          )
        ).rows;
        if (selected.length !== new Set(c.ticket_ids).size)
          fail("Entradas ajenas o ya reembolsadas");
        if (selected.some((t) => t.status === "used"))
          fail("Entrada utilizada: resolver fuera del flujo básico");
        const r = await one(
          tx,
          "INSERT INTO refunds(order_id,payment_id,amount_cop,status,reason,external_reference,created_by) VALUES($1,$2,$3,'completed',$4,$5,$6) RETURNING id",
          [
            o.id,
            payment.id,
            c.amount_cop,
            c.reason,
            c.external_reference,
            a.id,
          ],
        );
        await tx.query(
          "UPDATE tickets SET status='cancelled',refund_id=$2 WHERE id=ANY($1::uuid[])",
          [c.ticket_ids, r.id],
        );
        if (payment.method === "cash" && c.amount_cop > 0) {
          const session = (
            await tx.query(
              "SELECT id FROM cash_sessions WHERE event_id=$1 AND closed_at IS NULL AND (id=$2 OR operator_id=$3) ORDER BY (id=$2) DESC LIMIT 1 FOR UPDATE",
              [o.event_id, payment.cash_session_id, a.id],
            )
          ).rows[0];
          if (!session)
            fail(
              "Abre una caja para registrar la salida de efectivo de la devolución",
            );
          await tx.query(
            "INSERT INTO cash_movements(cash_session_id,type,amount_cop,reason,created_by) VALUES($1,'refund',$2,$3,$4)",
            [session.id, c.amount_cop, `Devolución ${r.id}`, a.id],
          );
        }
        await tx.query("UPDATE orders SET status=$2 WHERE id=$1", [
          o.id,
          c.amount_cop + prev.amount === o.total_cop
            ? "refunded"
            : "partially_refunded",
        ]);
        await audit(tx, a, "manual_refund_recorded", "refund", r.id, {
          amount: c.amount_cop,
          ticket_ids: c.ticket_ids,
        });
        return {};
      }
      case "resend":
      case "revoke_share": {
        const o = await orderPermit(tx, a, c.order_id);
        if (!["confirmed", "partially_refunded", "refunded"].includes(o.status))
          fail("Orden sin entradas emitidas");
        if (c.action === "revoke_share") {
          const t = token();
          await tx.query(
            "UPDATE orders SET share_hash=$2,share_encrypted=$3 WHERE id=$1",
            [o.id, hash(t), encrypt(t)],
          );
        } else {
          if (!o.buyer_email) fail("La orden no tiene email");
          await tx.query("INSERT INTO delivery_jobs(order_id) VALUES($1)", [
            o.id,
          ]);
        }
        await audit(tx, a, c.action, "order", o.id);
        return {};
      }
      case "print_batch_request": {
        const tickets = (
          await tx.query(
            "SELECT id,event_id,status FROM tickets WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE",
            [c.ticket_ids],
          )
        ).rows;
        if (tickets.length !== c.ticket_ids.length)
          fail("Una de las entradas no existe", 404);
        for (const eventId of new Set(tickets.map((t) => t.event_id)))
          await permit(tx, a, eventId, "sell");
        if (tickets.some((t) => t.status !== "valid"))
          fail(
            "Solo puedes imprimir entradas vigentes: hay entradas utilizadas o anuladas en la selección",
            409,
          );
        const jobs = (
          await tx.query(
            `INSERT INTO print_jobs(ticket_id,operator_id,status,is_reprint)
           SELECT t.id,$2,'requested',EXISTS(SELECT 1 FROM print_jobs p WHERE p.ticket_id=t.id)
           FROM tickets t WHERE t.id=ANY($1::uuid[])
           RETURNING id AS job_id,ticket_id,is_reprint`,
            [c.ticket_ids, a.id],
          )
        ).rows;
        await tx.query(
          `INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,safe_metadata)
           SELECT $2,CASE WHEN is_reprint THEN 'ticket_reprint' ELSE 'ticket_print' END,
             'ticket',ticket_id,'{}'::jsonb
           FROM print_jobs WHERE id=ANY($1::uuid[])`,
          [jobs.map((j) => j.job_id), a.id],
        );
        return { jobs };
      }
      case "print_request": {
        const t = await one(
          tx,
          "SELECT * FROM tickets WHERE id=$1 FOR UPDATE",
          [c.ticket_id],
        );
        await permit(tx, a, t.event_id, "sell");
        if (t.status !== "valid")
          fail(
            "Esta entrada está utilizada o anulada y no se puede imprimir",
            409,
          );
        const prior =
          (
            await tx.query("SELECT 1 FROM print_jobs WHERE ticket_id=$1", [
              t.id,
            ])
          ).rows.length > 0;
        const j = await one(
          tx,
          "INSERT INTO print_jobs(ticket_id,operator_id,status,is_reprint) VALUES($1,$2,'requested',$3) RETURNING id",
          [t.id, a.id, prior],
        );
        await audit(
          tx,
          a,
          prior ? "ticket_reprint" : "ticket_print",
          "ticket",
          t.id,
        );
        return { job_id: j.id };
      }
      case "print_results": {
        const jobs = (
          await tx.query(
            "SELECT j.id,j.status,t.event_id FROM print_jobs j JOIN tickets t ON t.id=j.ticket_id WHERE j.id=ANY($1::uuid[]) AND j.operator_id=$2 ORDER BY j.id FOR UPDATE OF j",
            [c.job_ids, a.id],
          )
        ).rows;
        if (jobs.length !== c.job_ids.length)
          fail("Hay trabajos de impresión que no pertenecen a tu sesión", 403);
        for (const eventId of [...new Set(jobs.map((j) => j.event_id))])
          await permit(tx, a, eventId, "sell");
        if (
          jobs.some(
            (j) =>
              ["confirmed", "failed"].includes(j.status) &&
              j.status !== c.status,
          )
        )
          fail("Hay trabajos de impresión terminados con otro resultado", 409);
        const changed = (
          await tx.query(
            "UPDATE print_jobs SET status=$2 WHERE id=ANY($1::uuid[]) AND status<>$2 RETURNING id",
            [c.job_ids, c.status],
          )
        ).rows;
        if (changed.length)
          await audit(tx, a, "print_results", "print_job", jobs[0].id, {
            quantity: changed.length,
            status: c.status,
            job_ids: c.job_ids,
          });
        return { quantity: jobs.length };
      }
      case "print_result": {
        const j = await one(
          tx,
          "SELECT * FROM print_jobs WHERE id=$1 AND operator_id=$2 FOR UPDATE",
          [c.job_id, a.id],
        );
        if (j.status === "confirmed" || j.status === "failed")
          fail("Trabajo terminado");
        await tx.query("UPDATE print_jobs SET status=$2 WHERE id=$1", [
          j.id,
          c.status,
        ]);
        await audit(tx, a, "print_result", "print_job", j.id, {
          status: c.status,
        });
        return {};
      }
    }
  });
}
export async function ticketDocument(
  db: DB,
  a: Actor | null,
  orderId: string,
  share?: string,
  ownerOnly = false,
) {
  const { expireTransfers } = await import("./transfers");
  await expireTransfers(db);
  return db.transaction(async (tx) => {
    await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    const o = await one(tx, "SELECT * FROM orders WHERE id=$1", [orderId]);
    const shared =
      !ownerOnly && !!(share && o.share_hash && hash(share) === o.share_hash);
    // Delivery to a ticket owner must not inherit their separate staff privileges.
    const staff =
      a && !ownerOnly ? await can(tx, a, o.event_id, "sell") : false;
    const owner =
      a &&
      (
        await tx.query(
          "SELECT 1 FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1 AND t.owner_user_id=$2",
          [orderId, a.id],
        )
      ).rows.length > 0;
    if (!shared && !staff && o.buyer_user_id !== a?.id && !owner)
      fail(
        "No tienes permiso: inicia sesión con la cuenta titular para ver tus entradas",
        a ? 403 : 401,
      );
    const e = await one(tx, "SELECT * FROM events WHERE id=$1", [o.event_id]);
    const art = (
      await tx.query(
        "SELECT image_png,caption FROM event_ticket_art WHERE event_id=$1",
        [e.id],
      )
    ).rows[0];
    e.ticket_art_caption = art?.caption;
    e.ticket_art_data_url = art
      ? `data:image/png;base64,${Buffer.from(art.image_png).toString("base64")}`
      : null;
    const tickets = (
      await tx.query(
        "SELECT t.*,i.type_name,i.phase_name,i.unit_price_cop FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1 AND ($2::boolean OR t.owner_user_id=$3 OR ($4::boolean AND (t.owner_user_id=$5 OR t.owner_user_id IS NULL))) AND NOT EXISTS(SELECT 1 FROM ticket_transfer_items ti JOIN ticket_transfers r ON r.id=ti.transfer_id WHERE ti.ticket_id=t.id AND r.status='pending') ORDER BY t.event_sequence",
        [o.id, staff, a?.id ?? null, shared, o.buyer_user_id],
      )
    ).rows.map((t) => ({
      id: t.id,
      visible_number: t.visible_number,
      event_sequence: t.event_sequence,
      security_serial: t.security_serial,
      status: t.status,
      type_name: t.type_name,
      phase_name: t.phase_name,
      unit_price_cop: t.unit_price_cop,
      complimentary: o.channel === "complimentary",
      credential: `pc:${decrypt(t.credential_encrypted)}`,
    }));
    return {
      order: {
        id: o.id,
        status: o.status,
        total_cop:
          staff || shared || o.buyer_user_id === a?.id ? o.total_cop : null,
        buyer_name:
          staff || o.buyer_user_id === a?.id || shared
            ? o.buyer_name
            : "Titular de entradas",
      },
      event: e,
      tickets,
      share:
        !staff && a && o.buyer_user_id !== a.id
          ? ""
          : decrypt(
              o.share_encrypted ??
                fail("Las entradas aún no se han emitido", 409),
            ),
    };
  });
}
export async function rateLimit(
  db: DB,
  key: string,
  limit = 60,
  windowSeconds = 60,
) {
  const r = await one(
    db,
    `INSERT INTO rate_limits(key) VALUES($1) ON CONFLICT(key) DO UPDATE SET requests=CASE WHEN rate_limits.window_start<now()-($2 * interval '1 second') THEN 1 ELSE rate_limits.requests+1 END,window_start=CASE WHEN rate_limits.window_start<now()-($2 * interval '1 second') THEN now() ELSE rate_limits.window_start END RETURNING requests`,
    [key, windowSeconds],
  );
  if (r.requests > limit)
    throw new AppError(
      "Demasiadas solicitudes. Espera antes de intentarlo nuevamente.",
      429,
      windowSeconds,
    );
}
export const newId = () => randomUUID();
