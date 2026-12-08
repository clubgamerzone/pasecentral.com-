import { beforeAll, beforeEach, afterAll, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { memoryDb, type DB } from "../src/lib/db";
import { seed, USERS } from "../src/lib/seed";
import { execute, one, settle } from "../src/lib/service";
import { adminOrderDetails } from "../src/lib/admin-tickets";
const eventId = "00000000-0000-4000-8000-000000000002";
let db: DB;
beforeAll(async () => {
  db = await memoryDb();
});
beforeEach(async () => {
  await db.query("TRUNCATE organizations,profiles CASCADE");
  await seed(db);
});
afterAll(async () => {
  await (db as DB & { close(): Promise<void> }).close();
});
async function reserve() {
  const t = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [eventId],
  );
  return (
    await execute(db, USERS[4], {
      action: "reserve",
      event_id: eventId,
      items: [{ ticket_type_id: t.id, quantity: 2 }],
      idempotency_key: randomUUID(),
      buyer_email: USERS[4].email,
      buyer_name: "Comprador de prueba",
    })
  ).order_id as string;
}
async function pay(
  orderId: string,
  transactionId: string,
  status: string,
  amount?: number,
) {
  const o = await one(db, "SELECT total_cop FROM orders WHERE id=$1", [
    orderId,
  ]);
  return db.transaction((tx) =>
    settle(tx, {
      orderId,
      transactionId,
      status,
      amount: amount ?? o.total_cop * 100,
      currency: "COP",
    }),
  );
}
async function ticketCount(id: string) {
  return (
    await one(
      db,
      "SELECT count(*)::int AS n FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1",
      [id],
    )
  ).n;
}
it("recupera ERROR→APPROVED con otro ID, conserva ambos intentos y emite una sola vez", async () => {
  const id = await reserve();
  await pay(id, "ERROR-1", "ERROR");
  expect(
    (await one(db, "SELECT status FROM orders WHERE id=$1", [id])).status,
  ).toBe("cancelled");
  expect(await pay(id, "OK-2", "APPROVED")).toMatchObject({
    status: "confirmed",
  });
  await Promise.all([
    pay(id, "OK-2", "APPROVED"),
    pay(id, "ERROR-1", "ERROR"),
    pay(id, "OK-2", "DECLINED"),
  ]);
  expect(await ticketCount(id)).toBe(2);
  expect(
    await one(
      db,
      "SELECT status,provider_transaction_id FROM payments WHERE order_id=$1",
      [id],
    ),
  ).toMatchObject({ status: "approved", provider_transaction_id: "OK-2" });
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM delivery_jobs WHERE order_id=$1",
        [id],
      )
    ).n,
  ).toBe(1);
  const details = await adminOrderDetails(db, USERS[0], id);
  expect(details.paymentAttempts).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ transaction_id: "ERROR-1", status: "error" }),
      expect.objectContaining({ transaction_id: "OK-2", status: "approved" }),
    ]),
  );
});
it("dos aprobaciones distintas concurrentes producen una emisión y una incidencia idempotente", async () => {
  const id = await reserve();
  const results = await Promise.all([
    pay(id, "PAID-A", "APPROVED"),
    pay(id, "PAID-B", "APPROVED"),
  ]);
  expect(results.filter((r) => r.payment_review)).toHaveLength(1);
  const p = await one(
    db,
    "SELECT provider_transaction_id FROM payments WHERE order_id=$1",
    [id],
  );
  const extra = p.provider_transaction_id === "PAID-A" ? "PAID-B" : "PAID-A";
  await pay(id, extra, "APPROVED");
  expect(await ticketCount(id)).toBe(2);
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM audit_logs WHERE entity_id=$1 AND action='payment_attempt_review'",
        [id],
      )
    ).n,
  ).toBe(1);
  expect(
    (
      await one(
        db,
        "SELECT requires_review FROM wompi_payment_attempts WHERE transaction_id=$1",
        [extra],
      )
    ).requires_review,
  ).toBe(true);
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM payments WHERE order_id=$1",
        [id],
      )
    ).n,
  ).toBe(1);
});
it("no reutiliza una transacción en otra orden ni acepta un importe distinto", async () => {
  const a = await reserve(),
    b = await reserve();
  await pay(a, "UNIQUE-PAID", "APPROVED");
  await expect(pay(b, "UNIQUE-PAID", "APPROVED")).rejects.toThrow(/otro pago/);
  await expect(pay(b, "WRONG-AMOUNT", "APPROVED", 100)).rejects.toThrow(
    /no coincide/,
  );
  expect(await ticketCount(b)).toBe(0);
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM wompi_payment_attempts a JOIN payments p ON p.id=a.payment_id WHERE p.order_id=$1",
        [b],
      )
    ).n,
  ).toBe(0);
});
it("un pago nuevo sin cupo requiere revisión y no sobrevende", async () => {
  const id = await reserve();
  await pay(id, "FAILED", "DECLINED");
  await db.query("UPDATE events SET capacity=1 WHERE id=$1", [eventId]);
  expect(await pay(id, "LATE-APPROVED", "APPROVED")).toMatchObject({
    status: "needs_review",
  });
  expect(await ticketCount(id)).toBe(0);
  expect(
    (await one(db, "SELECT status FROM payments WHERE order_id=$1", [id]))
      .status,
  ).toBe("approved");
});

it("conserva el intento anterior de una instancia antigua y protege el historial con RLS", async () => {
  const id = await reserve();
  await pay(id, "OLD-INSTANCE", "ERROR");
  await db.query("DELETE FROM wompi_payment_attempts");
  await pay(id, "NEW-APPROVED", "APPROVED");
  expect(
    (await one(db, "SELECT count(*)::int AS n FROM wompi_payment_attempts")).n,
  ).toBe(2);
  for (const role of ["anon", "authenticated"])
    await expect(
      db.transaction(async (tx) => {
        await tx.query(`SET LOCAL ROLE ${role}`);
        await tx.query("SELECT * FROM wompi_payment_attempts");
      }),
    ).rejects.toThrow(/permission denied/);
});

it("no restaura una venta devuelta ni duplica boletas de una reparación manual", async () => {
  const id = await reserve();
  await pay(id, "ORIGINAL", "APPROVED");
  await db.query("UPDATE orders SET status='refunded' WHERE id=$1", [id]);
  expect(await pay(id, "SECOND-CHARGE", "APPROVED")).toMatchObject({
    status: "refunded",
    payment_review: true,
  });
  expect(await ticketCount(id)).toBe(2);
  await db.query("UPDATE payments SET status='error' WHERE order_id=$1", [id]);
  expect(await pay(id, "THIRD-CHARGE", "APPROVED")).toMatchObject({
    status: "refunded",
    payment_review: true,
  });
  expect(await ticketCount(id)).toBe(2);
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM delivery_jobs WHERE order_id=$1",
        [id],
      )
    ).n,
  ).toBe(1);
});
