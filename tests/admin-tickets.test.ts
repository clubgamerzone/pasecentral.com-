import {
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  expect,
  it,
  vi,
} from "vitest";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { memoryDb, type DB } from "../src/lib/db";
import { seed, USERS } from "../src/lib/seed";
import { execute, one, ticketDocument } from "../src/lib/service";
import { adminOrderDetails, adminTicketQr } from "../src/lib/admin-tickets";
import { decrypt, hash } from "../src/lib/crypto";
import { state } from "../src/lib/state";
let db: DB;
const [admin, organizer, recipient, newRecipient, buyer] = USERS;
const event = "00000000-0000-4000-8000-000000000002";
beforeAll(async () => {
  db = await memoryDb();
});
beforeEach(async () => {
  await db.query("TRUNCATE organizations,profiles CASCADE");
  await seed(db);
  await db.query(
    "UPDATE profiles SET gender='prefer_not_to_say',age_band='25_34'",
  );
});
afterAll(async () => {
  await (db as DB & { close(): Promise<void> }).close();
});
afterEach(() => vi.unstubAllEnvs());
async function gift() {
  const type = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [event],
  );
  const o = await execute(db, buyer, {
    action: "reserve",
    event_id: event,
    items: [{ ticket_type_id: type.id, quantity: 2 }],
    buyer_name: "Comprador ficticio",
    buyer_email: buyer.email,
    is_gift: true,
    gift_email: recipient.email,
    idempotency_key: randomUUID(),
  });
  await execute(db, buyer, { action: "demo_payment", order_id: o.order_id });
  const details = await adminOrderDetails(db, admin, o.order_id);
  return {
    o: details.order,
    r: details.transfers[0],
    tickets: details.tickets,
  };
}
const reason = "Corrección solicitada por soporte";
const assign = (transfer_id: string, recipient_user_id = newRecipient.id) => ({
  action: "admin_gift_assign",
  transfer_id,
  recipient_user_id,
  admission_age_confirmed: true,
  reason,
});

it("assigns an unaccepted gift directly as owned tickets, with no acceptance or new purchase", async () => {
  const { o, r, tickets } = await gift();
  const old = (await adminTicketQr(db, admin, tickets[0].id)).credential;
  const paymentBefore = (await adminOrderDetails(db, admin, o.id)).payments;
  for (const actor of [buyer, organizer, recipient, newRecipient])
    await expect(execute(db, actor, assign(r.id))).rejects.toMatchObject({
      status: 403,
    });
  const assigned = await execute(db, admin, assign(r.id));
  expect(assigned.assigned).toBe(2);
  expect(
    (await one(db, "SELECT status FROM ticket_transfers WHERE id=$1", [r.id]))
      .status,
  ).toBe("cancelled");
  const owned = await ticketDocument(db, newRecipient, o.id, undefined, true);
  expect(owned.tickets).toHaveLength(2);
  expect(owned.tickets[0].credential).not.toBe(old);
  const wallet = await state(db, newRecipient);
  expect(
    wallet.tickets
      .filter((t) => tickets.some((old) => old.id === t.id))
      .every((t) => !t.transfer_pending && t.status === "valid"),
  ).toBe(true);
  expect(wallet.transfers.filter((t) => t.status === "pending")).toHaveLength(
    0,
  );
  const after = await adminOrderDetails(db, admin, o.id);
  expect(after.payments).toEqual(paymentBefore);
  expect(after.order.buyer_user_id).toBe(o.buyer_user_id);
  expect(after.order.total_cop).toBe(o.total_cop);
  expect((await one(db, "SELECT count(*)::int AS n FROM orders")).n).toBe(1);
  expect(
    (
      await db.query(
        "SELECT id FROM account_notifications WHERE transfer_id=$1 AND attempts<6",
        [r.id],
      )
    ).rows,
  ).toHaveLength(0);
  expect(
    (
      await db.query(
        "SELECT id FROM delivery_jobs WHERE order_id=$1 AND recipient_user_id=$2 AND status='pending'",
        [o.id, newRecipient.id],
      )
    ).rows,
  ).toHaveLength(1);
  const audit = await one(
    db,
    "SELECT safe_metadata FROM audit_logs WHERE action='admin_gift_assign'",
  );
  expect(audit.safe_metadata.recipient_user_id).toBe(newRecipient.id);
  await expect(execute(db, admin, assign(r.id))).rejects.toMatchObject({
    status: 409,
  });
});

it("expired unaccepted gifts can be assigned, accepted gifts cannot be silently reassigned", async () => {
  const { o, r } = await gift();
  await db.query(
    "UPDATE ticket_transfers SET expires_at=now()-interval '1 day' WHERE id=$1",
    [r.id],
  );
  await state(db, buyer);
  expect(
    (await one(db, "SELECT status FROM ticket_transfers WHERE id=$1", [r.id]))
      .status,
  ).toBe("expired");
  await execute(db, admin, assign(r.id));
  expect(
    (await ticketDocument(db, newRecipient, o.id, undefined, true)).tickets,
  ).toHaveLength(2);
  await db.query("TRUNCATE organizations,profiles CASCADE");
  await seed(db);
  await db.query("UPDATE profiles SET gender='prefer_not_to_say'");
  const second = await gift();
  await execute(db, recipient, {
    action: "transfer_resolve",
    transfer_id: second.r.id,
    accept: true,
    admission_age_confirmed: true,
  });
  await expect(execute(db, admin, assign(second.r.id))).rejects.toThrow(
    "no fueron aceptados",
  );
});

it("assignment rejects missing/inactive targets, missing attestation, age and account limits atomically", async () => {
  const { r, tickets } = await gift();
  const before = (await adminTicketQr(db, admin, tickets[0].id)).credential;
  await expect(
    execute(db, admin, assign(r.id, randomUUID())),
  ).rejects.toMatchObject({ status: 404 });
  await expect(
    execute(db, admin, { ...assign(r.id), admission_age_confirmed: false }),
  ).rejects.toBeTruthy();
  await db.query("UPDATE profiles SET suspended_at=now() WHERE id=$1", [
    newRecipient.id,
  ]);
  await expect(execute(db, admin, assign(r.id))).rejects.toMatchObject({
    status: 404,
  });
  await db.query(
    "UPDATE profiles SET suspended_at=NULL,age_band='13_17' WHERE id=$1",
    [newRecipient.id],
  );
  await db.query("UPDATE events SET minimum_age=18 WHERE id=$1", [event]);
  await expect(execute(db, admin, assign(r.id))).rejects.toThrow("edad mínima");
  await db.query(
    "UPDATE events SET minimum_age=0,max_active_tickets_per_user=1 WHERE id=$1",
    [event],
  );
  await expect(execute(db, admin, assign(r.id))).rejects.toThrow("máximo");
  expect((await adminTicketQr(db, admin, tickets[0].id)).credential).toBe(
    before,
  );
  expect(
    (await one(db, "SELECT status FROM ticket_transfers WHERE id=$1", [r.id]))
      .status,
  ).toBe("pending");
});

it("non-demo assignment verifies the existing auth email, not a supplied email or flag", async () => {
  const { r } = await gift();
  await db.query("CREATE SCHEMA IF NOT EXISTS auth");
  await db.query(
    "CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz)",
  );
  await db.query("INSERT INTO auth.users(id,email) VALUES($1,$2)", [
    newRecipient.id,
    newRecipient.email,
  ]);
  vi.stubEnv("APP_MODE", "staging");
  vi.stubEnv(
    "TICKET_ENCRYPTION_KEY",
    readFileSync(".local/server-key", "utf8").trim(),
  );
  await expect(execute(db, admin, assign(r.id))).rejects.toThrow(
    "confirmar el correo",
  );
  await db.query(
    "UPDATE auth.users SET email_confirmed_at=now(),email='other@example.test' WHERE id=$1",
    [newRecipient.id],
  );
  await expect(execute(db, admin, assign(r.id))).rejects.toThrow(
    "confirmar el correo",
  );
  await db.query("UPDATE auth.users SET email=$2 WHERE id=$1", [
    newRecipient.id,
    newRecipient.email,
  ]);
  expect((await execute(db, admin, assign(r.id))).assigned).toBe(2);
  await db.query("DROP TABLE auth.users");
});
it("global admin sees all transactions/history and pending QRs without inheriting personal ownership", async () => {
  const { o, r, tickets } = await gift();
  const detail = await adminOrderDetails(db, admin, o.id);
  expect(detail.payments).toHaveLength(1);
  expect(detail.transfers[0].id).toBe(r.id);
  expect(detail.tickets).toHaveLength(2);
  expect(detail.order.channel).toBe("web");
  expect(
    detail.tickets.every(
      (t) =>
        t.owner_email === buyer.email &&
        t.pending_recipient_email === recipient.email,
    ),
  ).toBe(true);
  expect(JSON.stringify(detail)).not.toMatch(
    /credential_encrypted|share_encrypted|credential_hash|pc:/,
  );
  expect((await ticketDocument(db, admin, o.id)).tickets).toHaveLength(0);
  await expect(
    ticketDocument(db, admin, o.id, undefined, true),
  ).rejects.toMatchObject({ status: 403 });
  const qr = await adminTicketQr(db, admin, tickets[0].id);
  expect(qr.pending).toBe(true);
  expect(qr.credential).toMatch(/^pc:/);
  const audit = await one(
    db,
    "SELECT safe_metadata FROM audit_logs WHERE action='admin_ticket_qr_viewed'",
  );
  expect(JSON.stringify(audit)).not.toContain(qr.credential);
});

it("taquilla contact email does not falsely appear as ownership of an existing account", async () => {
  const type = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [event],
  );
  const sale = await execute(db, admin, {
    action: "sell",
    event_id: event,
    items: [{ ticket_type_id: type.id, quantity: 1 }],
    buyer_name: "Compra física ficticia",
    buyer_email: newRecipient.email,
    method: "transfer",
    reference: "PRUEBA-EMAIL-CONTACTO",
    verified: true,
    idempotency_key: randomUUID(),
  });
  const detail = await adminOrderDetails(db, admin, sale.order_id);
  expect(detail.order.channel).toBe("box_office");
  expect(detail.order.buyer_email).toBe(newRecipient.email);
  expect(detail.tickets[0].owner_user_id).toBeNull();
  expect(detail.tickets[0].owner_email).toBeNull();
  expect(detail.tickets[0].pending_recipient_email).toBeNull();
});
it("non-global roles and unauthenticated actors cannot inspect or alter another gift", async () => {
  const { o, r, tickets } = await gift();
  for (const actor of [null, buyer, organizer, recipient, newRecipient]) {
    await expect(adminOrderDetails(db, actor, o.id)).rejects.toMatchObject({
      status: actor ? 403 : 401,
    });
    await expect(adminTicketQr(db, actor, tickets[0].id)).rejects.toMatchObject(
      { status: actor ? 403 : 401 },
    );
  }
  for (const actor of [buyer, organizer, recipient, newRecipient])
    for (const action of [
      "admin_gift_correct",
      "admin_gift_cancel",
      "admin_gift_resend",
    ]) {
      await expect(
        execute(db, actor, {
          action,
          transfer_id: r.id,
          recipient_email: newRecipient.email,
          reason,
        }),
      ).rejects.toMatchObject({ status: 403 });
    }
  expect(
    (await one(db, "SELECT status FROM ticket_transfers WHERE id=$1", [r.id]))
      .status,
  ).toBe("pending");
});

it("global sales and ticket list includes archived events without exposing them to unrelated customers", async () => {
  const { o, tickets } = await gift();
  await db.query(
    "UPDATE events SET archived_at=now(),status='finished' WHERE id=$1",
    [event],
  );
  const global = await state(db, admin);
  expect(global.orders.some((row) => row.id === o.id)).toBe(true);
  expect(global.tickets.some((row) => row.id === tickets[0].id)).toBe(true);
  await db.query("DELETE FROM event_staff WHERE user_id=$1", [newRecipient.id]);
  const unrelated = await state(db, newRecipient);
  expect(unrelated.orders.some((row) => row.id === o.id)).toBe(false);
  expect(unrelated.tickets.some((row) => row.id === tickets[0].id)).toBe(false);
});
it("corrects a pending email atomically, revokes QR/share, and only the new verified recipient can accept", async () => {
  const { o, r, tickets } = await gift();
  const old = (await adminTicketQr(db, admin, tickets[0].id)).credential;
  const oldShare = decrypt(
    (await one(db, "SELECT share_encrypted FROM orders WHERE id=$1", [o.id]))
      .share_encrypted,
  );
  const result = await execute(db, admin, {
    action: "admin_gift_correct",
    transfer_id: r.id,
    recipient_email: newRecipient.email.toUpperCase(),
    reason,
  });
  expect(result.transfer_id).not.toBe(r.id);
  const details = await adminOrderDetails(db, admin, o.id);
  expect(details.transfers.find((t) => t.id === r.id)?.status).toBe(
    "cancelled",
  );
  const updated = details.transfers.find((t) => t.id === result.transfer_id)!;
  expect(updated.recipient_email).toBe(newRecipient.email);
  expect(updated.from_user_id).toBe(buyer.id);
  expect(
    await db.query("SELECT id FROM tickets WHERE credential_hash=$1", [
      hash(old.slice(3)),
    ]),
  ).toMatchObject({ rows: [] });
  await expect(ticketDocument(db, null, o.id, oldShare)).rejects.toMatchObject({
    status: 401,
  });
  expect(
    (
      await db.query(
        "SELECT 1 FROM account_notifications WHERE transfer_id=$1 AND attempts<6 AND recipient_email=$2",
        [r.id, recipient.email],
      )
    ).rows,
  ).toHaveLength(0);
  for (const actor of [recipient, { ...newRecipient, email_verified: false }])
    await expect(
      execute(db, actor, {
        action: "transfer_resolve",
        transfer_id: result.transfer_id,
        accept: true,
        admission_age_confirmed: true,
      }),
    ).rejects.toMatchObject({ status: 403 });
  await execute(db, newRecipient, {
    action: "transfer_resolve",
    transfer_id: result.transfer_id,
    accept: true,
    admission_age_confirmed: true,
  });
  const doc = await ticketDocument(db, newRecipient, o.id, undefined, true);
  expect(doc.tickets).toHaveLength(2);
  expect((await ticketDocument(db, buyer, o.id)).tickets).toHaveLength(0);
  expect(doc.tickets[0].credential).not.toBe(old);
  expect(
    (await state(db, newRecipient)).transfers.some(
      (t) => t.id === result.transfer_id,
    ),
  ).toBe(true);
  const log = await one(
    db,
    "SELECT safe_metadata FROM audit_logs WHERE action='admin_gift_correct'",
  );
  expect(log.safe_metadata.reason).toBe(reason);
  expect(JSON.stringify(log)).not.toContain(newRecipient.email);
});
it("corrects an accepted gift, revokes the former recipient and queues a fresh acceptance without auto-accepting", async () => {
  const { o, r, tickets } = await gift();
  await execute(db, recipient, {
    action: "transfer_resolve",
    transfer_id: r.id,
    accept: true,
    admission_age_confirmed: true,
  });
  const before = (await ticketDocument(db, recipient, o.id, undefined, true))
    .tickets[0].credential;
  const corrected = await execute(db, admin, {
    action: "admin_gift_correct",
    transfer_id: r.id,
    recipient_email: newRecipient.email,
    reason,
  });
  await expect(
    ticketDocument(db, recipient, o.id, undefined, true),
  ).rejects.toMatchObject({ status: 403 });
  expect(
    (
      await one(db, "SELECT status FROM ticket_transfers WHERE id=$1", [
        corrected.transfer_id,
      ])
    ).status,
  ).toBe("pending");
  expect(
    (
      await one(
        db,
        "SELECT owner_user_id,credential_hash FROM tickets WHERE id=$1",
        [tickets[0].id],
      )
    ).owner_user_id,
  ).toBe(buyer.id);
  expect(
    (
      await db.query("SELECT id FROM tickets WHERE credential_hash=$1", [
        hash(before.slice(3)),
      ])
    ).rows,
  ).toHaveLength(0);
  expect(
    (
      await db.query(
        "SELECT id FROM delivery_jobs WHERE order_id=$1 AND recipient_user_id=$2 AND attempts<6",
        [o.id, recipient.id],
      )
    ).rows,
  ).toHaveLength(0);
});
it("cancels an accepted gift back to sender, preserving payments and ticket count", async () => {
  const { o, r } = await gift();
  await execute(db, recipient, {
    action: "transfer_resolve",
    transfer_id: r.id,
    accept: true,
    admission_age_confirmed: true,
  });
  await execute(db, admin, {
    action: "admin_gift_cancel",
    transfer_id: r.id,
    reason,
  });
  expect(
    (await ticketDocument(db, buyer, o.id, undefined, true)).tickets,
  ).toHaveLength(2);
  expect((await adminOrderDetails(db, admin, o.id)).payments[0].status).toBe(
    "approved",
  );
  expect((await adminOrderDetails(db, admin, o.id)).refunds).toHaveLength(0);
  expect((await adminOrderDetails(db, admin, o.id)).tickets).toHaveLength(2);
});
it("resends pending acceptance rather than a QR and renews accepted QRs only on explicit request", async () => {
  const { o, r, tickets } = await gift();
  let before = await adminTicketQr(db, admin, tickets[0].id);
  const resent = await execute(db, admin, {
    action: "admin_gift_resend",
    transfer_id: r.id,
    reason,
  });
  expect(resent.queued).toBe("acceptance_notice");
  expect((await adminTicketQr(db, admin, tickets[0].id)).credential).toBe(
    before.credential,
  );
  await expect(
    execute(db, admin, {
      action: "admin_gift_resend",
      transfer_id: r.id,
      reason,
      renew_qr: true,
    }),
  ).rejects.toMatchObject({ status: 409 });
  await execute(db, recipient, {
    action: "transfer_resolve",
    transfer_id: r.id,
    accept: true,
    admission_age_confirmed: true,
  });
  before = await adminTicketQr(db, admin, tickets[0].id);
  await execute(db, admin, {
    action: "admin_gift_resend",
    transfer_id: r.id,
    reason,
  });
  expect((await adminTicketQr(db, admin, tickets[0].id)).credential).toBe(
    before.credential,
  );
  await execute(db, admin, {
    action: "admin_gift_resend",
    transfer_id: r.id,
    reason,
    renew_qr: true,
  });
  expect((await adminTicketQr(db, admin, tickets[0].id)).credential).not.toBe(
    before.credential,
  );
  expect(
    (
      await db.query(
        "SELECT id FROM delivery_jobs WHERE order_id=$1 AND recipient_user_id=$2 AND status='pending'",
        [o.id, recipient.id],
      )
    ).rows,
  ).toHaveLength(1);
});
it("used ticket, stale ownership and in-flight mail reject without partial recipient/QR changes", async () => {
  const { o, r, tickets } = await gift();
  const before = (await adminTicketQr(db, admin, tickets[0].id)).credential;
  await db.query(
    "UPDATE account_notifications SET status='processing',locked_at=now() WHERE transfer_id=$1",
    [r.id],
  );
  await expect(
    execute(db, admin, {
      action: "admin_gift_correct",
      transfer_id: r.id,
      recipient_email: newRecipient.email,
      reason,
    }),
  ).rejects.toThrow("correo en proceso");
  await db.query(
    "UPDATE account_notifications SET status='pending' WHERE transfer_id=$1",
    [r.id],
  );
  await db.query("UPDATE tickets SET status='used',used_at=now() WHERE id=$1", [
    tickets[1].id,
  ]);
  await expect(
    execute(db, admin, {
      action: "admin_gift_cancel",
      transfer_id: r.id,
      reason,
    }),
  ).rejects.toThrow("sin usar");
  expect((await adminTicketQr(db, admin, tickets[0].id)).credential).toBe(
    before,
  );
  expect(
    (await adminOrderDetails(db, admin, o.id)).transfers[0].recipient_email,
  ).toBe(recipient.email);
  await db.query(
    "UPDATE tickets SET status='valid',used_at=NULL,owner_user_id=$2 WHERE id=$1",
    [tickets[1].id, newRecipient.id],
  );
  await expect(
    execute(db, admin, {
      action: "admin_gift_cancel",
      transfer_id: r.id,
      reason,
    }),
  ).rejects.toThrow("titularidad cambió");
});
