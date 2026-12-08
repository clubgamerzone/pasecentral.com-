import type { DB, Tx, Row } from "./db";
import { admin, audit, fail, one, type Actor } from "./service";
import { decrypt } from "./crypto";
import { notifyAccount, revokeOrderLinks, rotate } from "./transfers";
import type { Command } from "./validation";
import { demoMode } from "./config";
import { ageRangeCanMeetMinimum } from "./account-rules";
import { enforceAccountLimit } from "./purchase-limits";

export async function requireGlobalAdmin(
  tx: Tx,
  a: Actor | null,
): Promise<Actor> {
  if (!a || !(await admin(tx, a)))
    fail(
      "Solo el administrador global puede gestionar entregas ajenas",
      a ? 403 : 401,
    );
  const profile = await one(
    tx,
    "SELECT deleted_at,suspended_at FROM profiles WHERE id=$1",
    [a.id],
  );
  if (profile.deleted_at || profile.suspended_at)
    fail("La cuenta administrativa no está activa", 403);
  return a;
}

export async function adminOrderDetails(
  db: DB,
  actor: Actor | null,
  orderId: string,
) {
  return db.transaction(async (tx) => {
    await requireGlobalAdmin(tx, actor);
    const order = await one(
      tx,
      "SELECT id,event_id,buyer_user_id,buyer_name,buyer_email,status,total_cop,channel,created_at FROM orders WHERE id=$1",
      [orderId],
    );
    const tickets = (
      await tx.query(
        "SELECT t.id,t.visible_number,t.security_serial,t.owner_user_id,p.name AS owner_name,p.email AS owner_email,t.status,t.used_at,t.credential_version,i.type_name,(SELECT r.recipient_email FROM ticket_transfer_items ti JOIN ticket_transfers r ON r.id=ti.transfer_id WHERE ti.ticket_id=t.id AND r.status='pending' ORDER BY r.created_at DESC LIMIT 1) AS pending_recipient_email FROM tickets t JOIN order_items i ON i.id=t.order_item_id LEFT JOIN profiles p ON p.id=t.owner_user_id WHERE i.order_id=$1 ORDER BY t.event_sequence",
        [orderId],
      )
    ).rows;
    const transfers = (
      await tx.query(
        "SELECT r.id,r.from_user_id,p.name AS from_name,r.recipient_email,r.to_user_id,r.kind,r.status,r.created_at,r.expires_at,r.resolved_at,ARRAY(SELECT ti.ticket_id FROM ticket_transfer_items ti WHERE ti.transfer_id=r.id ORDER BY ti.ticket_id) AS ticket_ids FROM ticket_transfers r JOIN profiles p ON p.id=r.from_user_id WHERE EXISTS(SELECT 1 FROM ticket_transfer_items ti JOIN tickets t ON t.id=ti.ticket_id JOIN order_items oi ON oi.id=t.order_item_id WHERE ti.transfer_id=r.id AND oi.order_id=$1) ORDER BY r.created_at DESC,r.id",
        [orderId],
      )
    ).rows;
    const payments = (
      await tx.query(
        "SELECT id,provider,method,reference,provider_transaction_id,amount_cop,currency,status,verified_at,created_at FROM payments WHERE order_id=$1 ORDER BY created_at",
        [orderId],
      )
    ).rows;
    const refunds = (
      await tx.query(
        "SELECT id,amount_cop,status,reason,external_reference,completed_at FROM refunds WHERE order_id=$1 ORDER BY completed_at",
        [orderId],
      )
    ).rows;
    const paymentAttempts = (
      await tx.query(
        "SELECT a.transaction_id,a.status,a.amount_cop,a.currency,a.requires_review,a.first_seen_at,a.last_seen_at FROM wompi_payment_attempts a JOIN payments p ON p.id=a.payment_id WHERE p.order_id=$1 ORDER BY a.first_seen_at,a.transaction_id",
        [orderId],
      )
    ).rows;
    const jobs = (
      await tx.query(
        "SELECT id,recipient_email,status,attempts,last_error,created_at FROM delivery_jobs WHERE order_id=$1 ORDER BY created_at DESC LIMIT 100",
        [orderId],
      )
    ).rows;
    const notifications = (
      await tx.query(
        "SELECT id,transfer_id,recipient_email,status,attempts,last_error,created_at FROM account_notifications WHERE transfer_id=ANY($1::uuid[]) ORDER BY created_at DESC LIMIT 100",
        [transfers.map((t) => t.id)],
      )
    ).rows;
    const history = (
      await tx.query(
        "SELECT id,actor_id,action,entity_type,entity_id,safe_metadata,created_at FROM audit_logs WHERE entity_id=ANY($1::uuid[]) ORDER BY created_at DESC LIMIT 200",
        [
          [
            orderId,
            ...tickets.map((t) => t.id),
            ...transfers.map((t) => t.id),
            ...payments.map((p) => p.id),
            ...refunds.map((r) => r.id),
          ],
        ],
      )
    ).rows;
    return {
      order,
      tickets,
      transfers,
      payments,
      paymentAttempts,
      refunds,
      jobs,
      notifications,
      history,
    };
  });
}

export async function adminTicketQr(
  db: DB,
  actor: Actor | null,
  ticketId: string,
) {
  return db.transaction(async (tx) => {
    const a = await requireGlobalAdmin(tx, actor);
    const t = await one(
      tx,
      "SELECT id,visible_number,status,credential_encrypted,EXISTS(SELECT 1 FROM ticket_transfer_items ti JOIN ticket_transfers r ON r.id=ti.transfer_id WHERE ti.ticket_id=t.id AND r.status='pending') AS pending FROM tickets t WHERE id=$1",
      [ticketId],
    );
    await audit(tx, a, "admin_ticket_qr_viewed", "ticket", t.id);
    return {
      id: t.id,
      visible_number: t.visible_number,
      status: t.status,
      pending: t.pending,
      credential: `pc:${decrypt(t.credential_encrypted)}`,
    };
  });
}

type GiftCommand = Extract<
  Command,
  {
    action:
      | "admin_gift_assign"
      | "admin_gift_correct"
      | "admin_gift_cancel"
      | "admin_gift_resend";
  }
>;

// Called inside execute's transaction. Match event -> ticket -> transfer lock order used by acceptance/check-in.
export async function adminGiftCommand(tx: Tx, actor: Actor, c: GiftCommand) {
  const a = await requireGlobalAdmin(tx, actor);
  await tx.query(
    "SELECT id FROM events WHERE id IN(SELECT t.event_id FROM tickets t JOIN ticket_transfer_items ti ON ti.ticket_id=t.id WHERE ti.transfer_id=$1) ORDER BY id FOR UPDATE",
    [c.transfer_id],
  );
  const tickets = (
    await tx.query(
      "SELECT t.*,oi.order_id,e.ends_at,e.minimum_age,ti.previous_gender,ti.previous_age_band,ti.previous_consent FROM tickets t JOIN order_items oi ON oi.id=t.order_item_id JOIN events e ON e.id=t.event_id JOIN ticket_transfer_items ti ON ti.ticket_id=t.id WHERE ti.transfer_id=$1 ORDER BY t.id FOR UPDATE OF t",
      [c.transfer_id],
    )
  ).rows;
  const r = await one(
    tx,
    "SELECT * FROM ticket_transfers WHERE id=$1 FOR UPDATE",
    [c.transfer_id],
  );
  const direct = c.action === "admin_gift_assign";
  if (
    direct &&
    (r.kind !== "gift" || !["pending", "expired"].includes(r.status))
  )
    fail(
      "La asignación directa solo permite regalos pendientes o vencidos que no fueron aceptados",
      409,
    );
  if (
    !tickets.length ||
    !(direct ? ["pending", "expired"] : ["pending", "accepted"]).includes(
      r.status,
    )
  )
    fail("Esta entrega ya no se puede modificar; consulta su historial", 409);
  if (!direct && r.status === "pending" && new Date(r.expires_at) <= new Date())
    fail("La entrega venció; consulta su estado actualizado", 409);
  if (
    tickets.some(
      (t) =>
        t.status !== "valid" ||
        t.used_at ||
        (t.ends_at && new Date(t.ends_at) <= new Date()),
    )
  )
    fail(
      "Solo se gestionan entregas con todas sus entradas vigentes y sin usar",
      409,
    );
  const expectedOwner = r.status === "accepted" ? r.to_user_id : r.from_user_id;
  if (!expectedOwner || tickets.some((t) => t.owner_user_id !== expectedOwner))
    fail("La titularidad cambió; gestiona la entrega más reciente", 409);
  if (
    (
      await tx.query(
        "SELECT 1 FROM ticket_transfer_items ti JOIN ticket_transfers newer ON newer.id=ti.transfer_id WHERE ti.ticket_id=ANY($1::uuid[]) AND newer.id<>$2 AND (newer.status='pending' OR newer.created_at>$3) LIMIT 1",
        [tickets.map((t) => t.id), r.id, r.created_at],
      )
    ).rows.length
  )
    fail("Existe una entrega posterior; gestiona la entrega más reciente", 409);
  const orderIds = [...new Set(tickets.map((t) => t.order_id))];
  // Lock queue records as well: either the worker has already claimed a message (retry later), or this operation prevents its claim.
  const notices = (
    await tx.query(
      "SELECT id,status FROM account_notifications WHERE (transfer_id=$1 OR ($2::boolean AND order_id=ANY($3::uuid[]) AND transfer_id IS NULL AND subject='Tu compra para regalo fue confirmada')) AND status IN('pending','failed','processing') ORDER BY id FOR UPDATE",
      [r.id, direct, orderIds],
    )
  ).rows;
  const jobs = (
    await tx.query(
      "SELECT id,status FROM delivery_jobs WHERE order_id=ANY($1::uuid[]) AND status IN('pending','failed','processing') ORDER BY id FOR UPDATE",
      [orderIds],
    )
  ).rows;
  if ([...notices, ...jobs].some((j) => j.status === "processing"))
    fail(
      "Hay un correo en proceso. Espera a que termine y vuelve a intentar",
      409,
    );
  if (c.action === "admin_gift_assign") {
    const recipient = await one(
      tx,
      "SELECT id,auth_user_id,name,email,age_band FROM profiles WHERE id=$1 AND deleted_at IS NULL AND suspended_at IS NULL FOR UPDATE",
      [c.recipient_user_id],
    );
    if (!recipient.email)
      fail("La cuenta seleccionada no tiene un correo de entrega", 409);
    if (!demoMode()) {
      const authTable = await one(
        tx,
        "SELECT to_regclass('auth.users') AS name",
      );
      if (!authTable.name)
        fail(
          "No se puede comprobar la identidad de la cuenta seleccionada",
          409,
        );
      const verified =
        (
          await tx.query(
            "SELECT 1 FROM auth.users WHERE id=$1 AND lower(email)=lower($2) AND email_confirmed_at IS NOT NULL AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until<now())",
            [recipient.auth_user_id ?? recipient.id, recipient.email],
          )
        ).rows.length > 0;
      if (!verified)
        fail(
          "El usuario debe confirmar el correo de su cuenta antes de recibir entradas directamente",
          409,
        );
    }
    if (
      tickets.some(
        (t) => !ageRangeCanMeetMinimum(recipient.age_band, t.minimum_age),
      )
    )
      fail(
        "La edad declarada de la cuenta no cumple la edad mínima del evento",
        409,
      );
    for (const eventId of new Set(tickets.map((t) => t.event_id))) {
      const event = await one(tx, "SELECT * FROM events WHERE id=$1", [
        eventId,
      ]);
      await enforceAccountLimit(
        tx,
        event,
        recipient.id,
        tickets.filter(
          (t) => t.event_id === eventId && t.owner_user_id !== recipient.id,
        ).length,
      );
    }
    await tx.query(
      "UPDATE account_notifications SET status='failed',attempts=6,last_error='Regalo asignado directamente por administración' WHERE id=ANY($1::uuid[])",
      [notices.map((n) => n.id)],
    );
    await tx.query(
      "UPDATE ticket_transfers SET status='cancelled',resolved_at=now() WHERE id=$1",
      [r.id],
    );
    for (const t of tickets) {
      await rotate(tx, t, recipient.id);
      // The admin attests eligibility, not demographic consent on someone else's behalf.
      if (t.attendee_id)
        await tx.query(
          "UPDATE order_attendees SET gender=NULL,age_band=NULL,demographics_consent=false WHERE id=$1",
          [t.attendee_id],
        );
    }
    await revokeOrderLinks(tx, tickets);
    await refreshDeliveries(tx, orderIds);
    await audit(tx, a, c.action, "ticket_transfer", r.id, {
      reason: c.reason,
      recipient_user_id: recipient.id,
      previous_status: r.status,
      quantity: tickets.length,
      admission_age_confirmed: c.admission_age_confirmed,
    });
    return {
      transfer_id: r.id,
      recipient_user_id: recipient.id,
      queued: "ticket_email",
      assigned: tickets.length,
    };
  }
  if (c.action === "admin_gift_resend" && r.status === "pending") {
    if (c.renew_qr)
      fail(
        "El destinatario debe aceptar antes de recibir un QR de ingreso",
        409,
      );
    await tx.query(
      "UPDATE account_notifications SET status='failed',attempts=6,last_error='Aviso reemplazado por reenvío administrativo' WHERE id=ANY($1::uuid[])",
      [notices.map((n) => n.id)],
    );
    await pendingNotice(tx, r.id, r.recipient_email, tickets.length);
    await audit(tx, a, c.action, "ticket_transfer", r.id, {
      reason: c.reason,
      status: r.status,
      quantity: tickets.length,
      renewed: false,
    });
    return { transfer_id: r.id, queued: "acceptance_notice" };
  }
  if (c.action === "admin_gift_resend") {
    const recipient = await one(
      tx,
      "SELECT id,email FROM profiles WHERE id=$1 AND deleted_at IS NULL",
      [r.to_user_id],
    );
    if (
      !recipient.email ||
      recipient.email.toLowerCase() !== r.recipient_email.toLowerCase()
    )
      fail(
        "La cuenta destinataria cambió de correo; corrige primero la entrega",
        409,
      );
    if (c.renew_qr) {
      for (const t of tickets) await rotate(tx, t);
      await revokeOrderLinks(tx, tickets);
    }
    // Suppress old cached messages before queuing fresh owner-scoped documents.
    await refreshDeliveries(tx, orderIds);
    await audit(tx, a, c.action, "ticket_transfer", r.id, {
      reason: c.reason,
      status: r.status,
      quantity: tickets.length,
      renewed: c.renew_qr,
    });
    return { transfer_id: r.id, queued: "ticket_email" };
  }
  const sender = await one(
    tx,
    "SELECT id,email FROM profiles WHERE id=$1 AND deleted_at IS NULL",
    [r.from_user_id],
  );
  const email =
    c.action === "admin_gift_correct"
      ? c.recipient_email.trim().toLowerCase()
      : null;
  if (
    email &&
    (email === r.recipient_email.toLowerCase() ||
      email === sender.email?.toLowerCase())
  )
    fail(
      "Indica un destinatario diferente; para devolverlas al remitente, cancela la entrega",
    );
  await tx.query(
    "UPDATE account_notifications SET status='failed',attempts=6,last_error='Entrega revocada por administrador' WHERE id=ANY($1::uuid[])",
    [notices.map((n) => n.id)],
  );
  await tx.query(
    "UPDATE ticket_transfers SET status='cancelled',resolved_at=now() WHERE id=$1",
    [r.id],
  );
  // Reclaim to the original sender; never impersonate recipient acceptance or invent a new owner.
  for (const t of tickets) {
    await rotate(tx, t, r.from_user_id);
    if (t.attendee_id)
      await tx.query(
        "UPDATE order_attendees SET gender=$2,age_band=$3,demographics_consent=$4 WHERE id=$1",
        [
          t.attendee_id,
          t.previous_gender,
          t.previous_age_band,
          t.previous_consent,
        ],
      );
  }
  await revokeOrderLinks(tx, tickets);
  let replacement: Row | undefined;
  if (email) {
    const recipient = (
      await tx.query(
        "SELECT id FROM profiles WHERE lower(email)=$1 AND deleted_at IS NULL FOR KEY SHARE",
        [email],
      )
    ).rows[0];
    replacement = await one(
      tx,
      "INSERT INTO ticket_transfers(from_user_id,to_user_id,recipient_email,kind) VALUES($1,$2,$3,$4) RETURNING id",
      [r.from_user_id, recipient?.id ?? null, email, r.kind],
    );
    await tx.query(
      "INSERT INTO ticket_transfer_items(transfer_id,ticket_id,previous_gender,previous_age_band,previous_consent) SELECT $2,ticket_id,previous_gender,previous_age_band,previous_consent FROM ticket_transfer_items WHERE transfer_id=$1",
      [r.id, replacement.id],
    );
    await pendingNotice(tx, replacement.id, email, tickets.length);
  }
  await refreshDeliveries(tx, orderIds);
  if (sender.email)
    await notifyAccount(
      tx,
      sender.email,
      email
        ? "Destinatario de entrega corregido"
        : "Entrega cancelada por administración",
      email
        ? "Administración corrigió una entrega. Los QR anteriores fueron invalidados; el nuevo destinatario debe aceptar desde Mis entradas."
        : "Administración canceló una entrega. Las entradas vigentes vuelven a tu cuenta con QR actualizados. No se realiza un reembolso automático.",
      { transfer_id: r.id },
    );
  if (r.status === "accepted")
    await notifyAccount(
      tx,
      r.recipient_email,
      "Entrega de entradas revocada",
      "Administración revocó esta entrega. Sus QR anteriores ya no permiten el ingreso. Contacta al organizador para resolver cualquier duda.",
      { transfer_id: r.id },
    );
  await audit(tx, a, c.action, "ticket_transfer", r.id, {
    reason: c.reason,
    previous_status: r.status,
    quantity: tickets.length,
    replacement_transfer_id: replacement?.id ?? null,
  });
  return {
    transfer_id: replacement?.id ?? r.id,
    queued: email ? "acceptance_notice" : "sender_ticket_email",
  };
}

async function pendingNotice(
  tx: Tx,
  id: string,
  email: string,
  quantity: number,
) {
  await notifyAccount(
    tx,
    email,
    "Entrega de entradas pendiente · Pase Central",
    `Tienes ${quantity} entrada(s) pendientes. Inicia sesión con este correo, confírmalo y acepta en Mis entradas. Tienes 7 días desde la creación de la entrega; reenviar no amplía el plazo. Mientras esperen aceptación no autorizan ingreso.`,
    { transfer_id: id },
  );
}

async function refreshDeliveries(tx: Tx, orderIds: string[]) {
  await tx.query(
    "UPDATE delivery_jobs SET status='failed',attempts=6,email_payload_encrypted=NULL,last_error='Sustituido por entrega administrativa actualizada' WHERE order_id=ANY($1::uuid[]) AND status IN('pending','failed')",
    [orderIds],
  );
  await tx.query(
    "INSERT INTO delivery_jobs(order_id,recipient_user_id,recipient_email) SELECT DISTINCT oi.order_id,t.owner_user_id,p.email FROM tickets t JOIN order_items oi ON oi.id=t.order_item_id JOIN profiles p ON p.id=t.owner_user_id WHERE oi.order_id=ANY($1::uuid[]) AND t.status='valid' AND p.deleted_at IS NULL AND p.email IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ticket_transfer_items ti JOIN ticket_transfers r ON r.id=ti.transfer_id WHERE ti.ticket_id=t.id AND r.status='pending')",
    [orderIds],
  );
  await tx.query(
    "INSERT INTO delivery_jobs(order_id) SELECT DISTINCT o.id FROM orders o JOIN order_items oi ON oi.order_id=o.id JOIN tickets t ON t.order_item_id=oi.id WHERE o.id=ANY($1::uuid[]) AND t.owner_user_id IS NULL AND t.status='valid' AND o.buyer_email IS NOT NULL",
    [orderIds],
  );
}
