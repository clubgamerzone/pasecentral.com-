import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { randomUUID } from "node:crypto";
const mocks = vi.hoisted(() => ({ database: vi.fn(), actor: vi.fn() }));
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("../src/lib/db")>()),
  database: mocks.database,
}));
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("../src/lib/auth")>()),
  requireActor: mocks.actor,
}));
import { memoryDb, type DB } from "../src/lib/db";
import { seed, USERS } from "../src/lib/seed";
import { execute, one, ticketDocument } from "../src/lib/service";
import { analytics } from "../src/lib/analytics";
import { GET as reports } from "../src/app/api/reports/route";
let db: DB;
const event = "00000000-0000-4000-8000-000000000002";
beforeAll(async () => {
  db = await memoryDb();
  mocks.database.mockResolvedValue(db);
});
beforeEach(async () => {
  await db.query("TRUNCATE organizations,profiles CASCADE");
  await seed(db);
  mocks.actor.mockResolvedValue(USERS[0]);
});
afterAll(() => (db as DB & { close(): Promise<void> }).close());
async function sell() {
  await execute(db, USERS[0], {
    action: "cash_open",
    event_id: event,
    opening_cash_cop: 0,
  });
  const type = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [event],
  );
  return execute(db, USERS[0], {
    action: "sell",
    event_id: event,
    items: [{ ticket_type_id: type.id, quantity: 1 }],
    method: "cash",
    idempotency_key: randomUUID(),
  });
}
function classify(orderId: string, isTest = true) {
  return execute(db, USERS[0], {
    action: "order_test_classification",
    order_id: orderId,
    is_test: isTest,
    reason: "Ensayo del propietario",
  });
}
describe("clasificación reversible de compras de prueba", () => {
  it("excluye ventas comerciales sin cambiar cobros, caja, boletas, QR ni disponibilidad", async () => {
    const order = await sell(),
      other = await sell();
    const before = await analytics(db, USERS[0]);
    const payment = await one(db, "SELECT * FROM payments WHERE order_id=$1", [
      order.order_id,
    ]);
    const session = await one(
      db,
      "SELECT * FROM cash_sessions WHERE event_id=$1",
      [event],
    );
    const doc = await ticketDocument(db, USERS[0], order.order_id);
    const movement = (
      await db.query("SELECT * FROM cash_movements ORDER BY id")
    ).rows;
    await classify(order.order_id);
    const after = await analytics(db, USERS[0]);
    expect(after.summary.paid_orders).toBe(1);
    expect(after.summary.sold_tickets).toBe(1);
    expect(after.summary.gross_cop).toBe(before.summary.gross_cop / 2);
    expect(after.summary.available).toBe(before.summary.available);
    expect(after.summary.test_orders).toBe(1);
    expect(after.summary.test_approved_cop).toBe(payment.amount_cop);
    expect(after.summary.total_approved_cop).toBe(before.summary.approved_cop);
    expect(
      await one(db, "SELECT * FROM payments WHERE order_id=$1", [
        order.order_id,
      ]),
    ).toEqual(payment);
    expect(
      await one(db, "SELECT * FROM cash_sessions WHERE event_id=$1", [event]),
    ).toEqual(session);
    expect(
      (await db.query("SELECT * FROM cash_movements ORDER BY id")).rows,
    ).toEqual(movement);
    const kept = await ticketDocument(db, USERS[0], order.order_id);
    expect(kept.tickets).toEqual(doc.tickets);
    const entered = await execute(db, USERS[0], {
      action: "scan_auto",
      device_id: "Equipo de ensayo",
      gate_label: "Puerta de ensayo",
      credential: kept.tickets[0].credential,
      request_id: randomUUID(),
    });
    expect(entered.result).toBe("accepted");
    expect(
      (await one(db, "SELECT status FROM orders WHERE id=$1", [other.order_id]))
        .status,
    ).toBe("confirmed");
    await classify(order.order_id, false);
    expect((await analytics(db, USERS[0])).summary.sold_tickets).toBe(2);
    expect((await one(db, "SELECT count(*)::int AS n FROM tickets")).n).toBe(2);
  });
  it("solo global clasifica, conserva auditoría e idempotencia y RLS no permite atajos", async () => {
    const order = await sell();
    for (const actor of USERS.slice(1))
      await expect(
        execute(db, actor, {
          action: "order_test_classification",
          order_id: order.order_id,
          is_test: true,
          reason: "Ensayo",
        }),
      ).rejects.toThrow("Solo el administrador global");
    await expect(
      db.transaction(async (tx) => {
        await tx.query("SET LOCAL ROLE authenticated");
        await tx.query("UPDATE orders SET is_test=true WHERE id=$1", [
          order.order_id,
        ]);
      }),
    ).rejects.toThrow(/permission denied/);
    await classify(order.order_id);
    expect(await classify(order.order_id)).toMatchObject({ unchanged: true });
    expect(
      (
        await db.query(
          "SELECT * FROM audit_logs WHERE action='order_marked_test' AND entity_id=$1",
          [order.order_id],
        )
      ).rows,
    ).toHaveLength(1);
    await classify(order.order_id, false);
    expect(
      (
        await db.query(
          "SELECT * FROM audit_logs WHERE action='order_restored_commercial' AND entity_id=$1",
          [order.order_id],
        )
      ).rows,
    ).toHaveLength(1);
  });
  it("CSV de ventas excluye pruebas, pero pagos y asistentes siguen completos", async () => {
    const order = await sell();
    await classify(order.order_id);
    const csv = async (kind: string, extra = "") =>
      (
        await reports(
          new Request(`https://example.test/api/reports?kind=${kind}${extra}`),
        )
      ).text();
    expect(await csv("sales")).not.toContain(order.order_id);
    expect(await csv("sales", "&include_tests=1")).toContain(order.order_id);
    expect(await csv("payments")).toContain(order.order_id);
    expect(await csv("payments")).toContain("is_test");
    expect(await csv("attendees")).toContain(order.order_id);
  });
});
