import { beforeAll, beforeEach, afterAll, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { memoryDb, type DB } from "../src/lib/db";
import { seed, USERS } from "../src/lib/seed";
import { execute, one, settle } from "../src/lib/service";
import { state } from "../src/lib/state";
import { commands } from "../src/lib/validation";
const e1 = "00000000-0000-4000-8000-000000000002",
  e2 = "00000000-0000-4000-8000-000000000003",
  admin = USERS[0],
  buyer = USERS[4],
  recipient = USERS[3];
let db: DB;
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
afterAll(() => (db as DB & { close(): Promise<void> }).close());
async function policy(
  perOrder: number | null = 5,
  perUser: number | null = 5,
  actor = admin,
) {
  const e = await one(db, "SELECT * FROM events WHERE id=$1", [e1]);
  return execute(db, actor, {
    ...JSON.parse(JSON.stringify(e)),
    action: "update_event",
    event_id: e1,
    max_tickets_per_order: perOrder,
    max_active_tickets_per_user: perUser,
  });
}
async function reserve(qty: number, actor = buyer, event = e1, extra = {}) {
  const t = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [event],
  );
  const command = {
    action: "reserve",
    event_id: event,
    items: [{ ticket_type_id: t.id, quantity: qty }],
    buyer_name: actor.name,
    buyer_email: actor.email,
    admission_age_confirmed: true,
    idempotency_key: randomUUID(),
    ...extra,
  };
  return { order: await execute(db, actor, command), command };
}
async function pay(orderId: string) {
  const o = await one(db, "SELECT total_cop FROM orders WHERE id=$1", [
    orderId,
  ]);
  return db.transaction((tx) =>
    settle(tx, {
      orderId,
      transactionId: randomUUID(),
      amount: o.total_cop * 100,
      currency: "COP",
      status: "APPROVED",
    }),
  );
}
async function tickets(orderId: string) {
  return (
    await db.query(
      "SELECT t.* FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1 ORDER BY t.id",
      [orderId],
    )
  ).rows;
}
it("solo gestores del evento editan limites; validacion y omision conservan valores", async () => {
  await policy();
  for (const a of [buyer, USERS[2], recipient])
    await expect(policy(6, 6, a)).rejects.toMatchObject({ status: 403 });
  await policy(4, 6, USERS[1]);
  const e = await one(db, "SELECT * FROM events WHERE id=$1", [e1]);
  await execute(db, admin, {
    action: "update_event",
    event_id: e1,
    title: e.title,
    description: e.description,
    venue_name: e.venue_name,
    address: e.address,
    starts_at: new Date(e.starts_at).toISOString(),
    ends_at: new Date(e.ends_at).toISOString(),
    admission_starts_at: new Date(e.admission_starts_at).toISOString(),
    admission_ends_at: new Date(e.admission_ends_at).toISOString(),
    capacity: e.capacity,
  });
  expect(
    (
      await one(db, "SELECT max_tickets_per_order FROM events WHERE id=$1", [
        e1,
      ])
    ).max_tickets_per_order,
  ).toBe(4);
  for (const n of [0, -1, 1.5, 1000001])
    expect(
      commands.safeParse({
        ...JSON.parse(JSON.stringify(e)),
        action: "update_event",
        event_id: e1,
        max_tickets_per_order: n,
      }).success,
    ).toBe(false);
  await db.transaction(async (tx) => {
    await tx.query("SET LOCAL ROLE authenticated");
    await expect(
      tx.query("UPDATE events SET max_tickets_per_order=100 WHERE id=$1", [e1]),
    ).rejects.toMatchObject({ code: "42501" });
  });
});
it("limite por compra suma localidades y aplica a taquilla y cortesia", async () => {
  await policy(5, null);
  const types = (
    await db.query(
      "SELECT id FROM ticket_types WHERE event_id=$1 ORDER BY id",
      [e1],
    )
  ).rows;
  for (const mode of ["reserve", "sell", "complimentary"])
    await expect(
      execute(db, mode === "reserve" ? buyer : admin, {
        action: mode === "reserve" ? "reserve" : "sell",
        event_id: e1,
        items: types.map((t) => ({ ticket_type_id: t.id, quantity: 3 })),
        method: mode === "complimentary" ? "complimentary" : "transfer",
        buyer_email: buyer.email,
        buyer_name: buyer.name,
        reason: "Ensayo",
        reference: "ENSAYO",
        verified: true,
        admission_age_confirmed: true,
        idempotency_key: randomUUID(),
      }),
    ).rejects.toMatchObject({ status: 409 });
  expect((await one(db, "SELECT count(*)::int AS n FROM orders")).n).toBe(0);
});
it("5 activas incluye reserva pendiente; confirmar no la cuenta dos veces y repetir no duplica", async () => {
  await policy();
  const first = await reserve(2);
  await pay(first.order.order_id);
  const next = await reserve(3);
  await expect(reserve(1)).rejects.toMatchObject({ status: 409 });
  await pay(next.order.order_id);
  expect((await execute(db, buyer, next.command)).order_id).toBe(
    next.order.order_id,
  );
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM tickets WHERE owner_user_id=$1 AND status='valid'",
        [buyer.id],
      )
    ).n,
  ).toBe(5);
  const s = await state(db, buyer);
  expect(s.purchase_usage.find((u) => u.event_id === e1)).toMatchObject({
    active: 5,
    reserved: 0,
  });
  expect((await state(db, null)).purchase_usage).toEqual([]);
});
it("reservas vencidas no consumen limite y evento distinto es independiente", async () => {
  await policy();
  const old = await reserve(5);
  await db.query(
    "UPDATE orders SET reservation_expires_at=now()-interval '1 minute' WHERE id=$1",
    [old.order.order_id],
  );
  const next = await reserve(5);
  await pay(next.order.order_id);
  const other = await reserve(5, buyer, e2);
  await pay(other.order.order_id);
  expect(await tickets(other.order.order_id)).toHaveLength(5);
});
it("dos reservas simultaneas respetan el limite sin excederlo", async () => {
  await policy();
  const r = await Promise.allSettled([reserve(3), reserve(3)]);
  expect(r.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(r.filter((r) => r.status === "rejected")).toHaveLength(1);
  const s = await state(db, buyer);
  expect(s.purchase_usage.find((u) => u.event_id === e1)?.reserved).toBe(3);
});
it("usadas y anuladas no cuentan; reducir limite no anula entradas existentes", async () => {
  await policy();
  const o = await reserve(5);
  await pay(o.order.order_id);
  await policy(2, 3);
  expect(
    (await tickets(o.order.order_id)).filter((t) => t.status === "valid"),
  ).toHaveLength(5);
  await expect(reserve(1)).rejects.toMatchObject({ status: 409 });
  const ts = await tickets(o.order.order_id);
  await db.query(
    "UPDATE tickets SET status='used',used_at=now() WHERE id=ANY($1::uuid[])",
    [ts.slice(0, 2).map((t) => t.id)],
  );
  await db.query("UPDATE tickets SET status='cancelled' WHERE id=$1", [
    ts[2].id,
  ]);
  await expect(reserve(1)).resolves.toBeDefined();
});
it("pago tardio sobre limite queda aprobado en revision sin emitir boletas", async () => {
  await policy();
  const late = await reserve(3);
  await db.query(
    "UPDATE orders SET reservation_expires_at=now()-interval '1 minute' WHERE id=$1",
    [late.order.order_id],
  );
  const fresh = await reserve(5);
  await pay(fresh.order.order_id);
  expect(await pay(late.order.order_id)).toMatchObject({
    status: "needs_review",
  });
  expect(await tickets(late.order.order_id)).toHaveLength(0);
  expect(
    (
      await one(db, "SELECT status FROM payments WHERE order_id=$1", [
        late.order.order_id,
      ])
    ).status,
  ).toBe("approved");
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM audit_logs WHERE action='payment_customer_limit_review'",
      )
    ).n,
  ).toBe(1);
});
it("regalos pendientes cuentan al comprador y aceptacion verifica limite del destinatario sin perder el regalo", async () => {
  await policy();
  const r = await reserve(4, recipient);
  await pay(r.order.order_id);
  const gift = await reserve(2, buyer, e1, {
    is_gift: true,
    gift_email: recipient.email,
  });
  await pay(gift.order.order_id);
  const transfer = await one(
    db,
    "SELECT * FROM ticket_transfers WHERE status='pending'",
  );
  await expect(
    execute(db, recipient, {
      action: "transfer_resolve",
      transfer_id: transfer.id,
      accept: true,
      admission_age_confirmed: true,
    }),
  ).rejects.toMatchObject({ status: 409 });
  expect(
    (
      await one(db, "SELECT status FROM ticket_transfers WHERE id=$1", [
        transfer.id,
      ])
    ).status,
  ).toBe("pending");
  expect(
    (await tickets(gift.order.order_id)).every(
      (t) => t.owner_user_id === buyer.id,
    ),
  ).toBe(true);
  await expect(reserve(4)).rejects.toMatchObject({ status: 409 });
  const existing = await tickets(r.order.order_id);
  await db.query("UPDATE tickets SET status='used',used_at=now() WHERE id=$1", [
    existing[0].id,
  ]);
  await execute(db, recipient, {
    action: "transfer_resolve",
    transfer_id: transfer.id,
    accept: true,
    admission_age_confirmed: true,
  });
  expect(
    (await tickets(gift.order.order_id)).every(
      (t) => t.owner_user_id === recipient.id,
    ),
  ).toBe(true);
  await expect(reserve(5)).resolves.toBeDefined();
});
it("sin limites configurados se conserva el comportamiento existente", async () => {
  const o = await reserve(6);
  await pay(o.order.order_id);
  expect(await tickets(o.order.order_id)).toHaveLength(6);
  await policy(null, null);
  await expect(reserve(6)).resolves.toBeDefined();
});
