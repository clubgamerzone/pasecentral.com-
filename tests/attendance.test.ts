import { state as appState } from "../src/lib/state";
import { beforeAll, beforeEach, afterAll, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { memoryDb, type DB } from "../src/lib/db";
import { seed, USERS } from "../src/lib/seed";
import { execute, one } from "../src/lib/service";
import { attendanceList } from "../src/lib/attendance";
import { analytics } from "../src/lib/analytics";
import { postEventAvailable } from "../src/lib/attendance-rules";
const e1 = "00000000-0000-4000-8000-000000000002",
  e2 = "00000000-0000-4000-8000-000000000003";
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
async function sale(quantity = 2, event = e1) {
  const type = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [event],
  );
  const order = await execute(db, USERS[2], {
    action: "sell",
    event_id: event,
    items: [{ ticket_type_id: type.id, quantity }],
    method: "transfer",
    verified: true,
    reference: "UNIDAD",
    idempotency_key: randomUUID(),
  });
  return (
    await db.query(
      "SELECT t.id FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1 ORDER BY t.id",
      [order.order_id],
    )
  ).rows.map((t) => t.id as string);
}
async function finish(event = e1) {
  await db.query("UPDATE events SET status='finished' WHERE id=$1", [event]);
}
function command(ids: string[], event = e1) {
  return {
    action: "post_event_attendance",
    event_id: event,
    ticket_ids: ids,
    reason: "Confirmado con la lista física de ingreso",
    request_id: randomUUID(),
  };
}
it("registra lote atómico, conserva pagos, audita origen y reintenta sin duplicar", async () => {
  const ids = await sale();
  await finish();
  const payments = await db.query(
    "SELECT id,status,amount_cop FROM payments ORDER BY id",
  );
  const c = command(ids);
  const result = await execute(db, USERS[1], c);
  expect(result.recorded).toBe(2);
  expect(await execute(db, USERS[1], c)).toEqual(result);
  expect(
    (await db.query("SELECT * FROM check_in_attempts WHERE result='accepted'"))
      .rows,
  ).toHaveLength(2);
  expect(
    (await db.query("SELECT id,status,amount_cop FROM payments ORDER BY id"))
      .rows,
  ).toEqual(payments.rows);
  const list = await attendanceList(db, USERS[0], {
    event_id: e1,
    status: "used",
  });
  expect(list.rows).toHaveLength(2);
  expect(
    list.rows.every((t) => t.recorded_after_event && !t.eligible && t.used_at),
  ).toBe(true);
  expect(
    (
      await db.query(
        "SELECT * FROM audit_logs WHERE action='post_event_attendance'",
      )
    ).rows,
  ).toHaveLength(2);
  const a = await analytics(db, USERS[0], {});
  expect(a.rejections.find((r) => r.key === "accepted")?.count).toBe(2);
  expect(a.rejections.some((r) => r.key === "post_event")).toBe(false);
  expect(a.summary.used).toBe(2);
  const displayed = await appState(db, USERS[0]);
  expect(
    displayed.audit.some((l) => l.action.startsWith("post_event_attendance")),
  ).toBe(false);
  expect(displayed.audit.some((l) => l.action === "box_office_sale")).toBe(
    true,
  );
  await expect(
    execute(db, USERS[1], { ...c, reason: "Un motivo diferente al original" }),
  ).rejects.toThrow("identificador");
});
it("deniega comprador, taquilla, acceso y organizador de otro evento, sin filtrar datos", async () => {
  const ids = await sale();
  await finish();
  for (const user of USERS.slice(2)) {
    await expect(execute(db, user, command(ids))).rejects.toThrow("permiso");
    await expect(attendanceList(db, user, { event_id: e1 })).rejects.toThrow(
      "permiso",
    );
  }
  await db.query("DELETE FROM organization_members WHERE user_id=$1", [
    USERS[1].id,
  ]);
  await db.query(
    "INSERT INTO event_staff(event_id,user_id,role,active) VALUES($1,$2,'organizer',true)",
    [e2, USERS[1].id],
  );
  await expect(execute(db, USERS[1], command(ids))).rejects.toThrow("permiso");
  await expect(
    attendanceList(
      db,
      { ...USERS[0], email_verified: false },
      { event_id: e1 },
    ),
  ).rejects.toThrow("verificada");
});
it("no permite registrar mientras el evento sigue abierto ni adelantar la fecha", async () => {
  const ids = await sale();
  await expect(execute(db, USERS[0], command(ids))).rejects.toThrow(
    "finalizar",
  );
  expect(
    postEventAvailable({
      status: "finished",
      starts_at: new Date(Date.now() + 86400000).toISOString(),
    }),
  ).toBe(false);
  expect(
    postEventAvailable({ status: "cancelled", starts_at: "2020-01-01" }),
  ).toBe(false);
  expect(
    postEventAvailable({
      status: "published",
      starts_at: "2020-01-01",
      ends_at: "2020-01-02",
      admission_ends_at: "2099-01-01",
    }),
  ).toBe(false);
  expect(
    postEventAvailable({
      status: "published",
      starts_at: "2020-01-01",
      ends_at: null,
      admission_ends_at: null,
    }),
  ).toBe(true);
});
it("rechaza selección usada, anulada, ajena o incompleta sin modificar la otra boleta", async () => {
  const ids = await sale();
  const other = await sale(1, e2);
  await finish();
  await db.query("UPDATE tickets SET status='cancelled' WHERE id=$1", [ids[1]]);
  for (const bad of [ids, [ids[0], other[0]], [ids[0], randomUUID()]])
    await expect(execute(db, USERS[0], command(bad))).rejects.toThrow(
      "selección",
    );
  expect(
    (await one(db, "SELECT status FROM tickets WHERE id=$1", [ids[0]])).status,
  ).toBe("valid");
  expect((await db.query("SELECT * FROM check_in_attempts")).rows).toHaveLength(
    0,
  );
});
it("dos solicitudes concurrentes no registran dos veces la misma asistencia", async () => {
  const ids = await sale(1);
  await finish();
  const outcomes = await Promise.allSettled([
    execute(db, USERS[0], command(ids)),
    execute(db, USERS[0], command(ids)),
  ]);
  expect(outcomes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(
    (await db.query("SELECT * FROM check_in_attempts WHERE result='accepted'"))
      .rows,
  ).toHaveLength(1);
});
it("valida tamaño, duplicados y motivo; un fallo de auditoría revierte todo el lote", async () => {
  const ids = await sale();
  await finish();
  for (const bad of [
    { ...command(ids), ticket_ids: [ids[0], ids[0]] },
    {
      ...command(ids),
      ticket_ids: Array.from({ length: 201 }, () => randomUUID()),
    },
    { ...command(ids), reason: " " },
  ])
    await expect(execute(db, USERS[0], bad)).rejects.toThrow();
  const failing: DB = {
    ...db,
    query: (sql, params) => db.query(sql, params),
    transaction: (fn) =>
      db.transaction((tx) =>
        fn({
          ...tx,
          query: async (s, p) => {
            if (
              s.includes("INSERT INTO audit_logs") &&
              p?.includes("post_event_attendance")
            )
              throw Error("AUDIT_FAIL");
            return tx.query(s, p);
          },
        }),
      ),
  };
  await expect(execute(failing, USERS[0], command(ids))).rejects.toThrow(
    "AUDIT_FAIL",
  );
  expect(
    (await db.query("SELECT id FROM tickets WHERE status='used'")).rows,
  ).toHaveLength(0);
  expect((await db.query("SELECT * FROM check_in_attempts")).rows).toHaveLength(
    0,
  );
});
it("filtros y paginación no exponen QR y no seleccionan entradas fuera del evento", async () => {
  const ids = await sale();
  await sale(1, e2);
  await finish();
  const r = await attendanceList(db, USERS[0], {
    event_id: e1,
    channel: "box_office",
    method: "transfer",
    status: "valid",
  });
  expect(r.total).toBe(2);
  expect(r.rows.map((t) => t.id).sort()).toEqual(ids.sort());
  expect(JSON.stringify(r)).not.toMatch(/credential|encrypted|hash/);
  expect(
    (await attendanceList(db, USERS[0], { event_id: e1, channel: "web" }))
      .total,
  ).toBe(0);
  expect(
    (await attendanceList(db, USERS[0], { event_id: e1, search: ids[0] }))
      .total,
  ).toBe(0);
  expect(
    (
      await attendanceList(db, USERS[0], {
        event_id: e1,
        search: r.rows[0].visible_number,
      })
    ).total,
  ).toBe(1);
  expect(
    (await attendanceList(db, USERS[0], { event_id: e1, page: 1 })).rows,
  ).toHaveLength(0);
});
it("rechaza entradas de prueba", async () => {
  const ids = await sale();
  await finish();
  await db.query(
    "UPDATE orders SET is_test=true WHERE id=(SELECT order_id FROM order_items WHERE id=(SELECT order_item_id FROM tickets WHERE id=$1))",
    [ids[0]],
  );
  await expect(execute(db, USERS[0], command(ids))).rejects.toThrow(
    "selección",
  );
});
it("bloquea transferencias pendientes sin tocar el estado de las boletas", async () => {
  const ids = await sale();
  await finish();
  const transfer = await one(
    db,
    "INSERT INTO ticket_transfers(from_user_id,recipient_email,kind) VALUES($1,'pending@example.test','transfer') RETURNING id",
    [USERS[0].id],
  );
  await db.query(
    "INSERT INTO ticket_transfer_items(transfer_id,ticket_id) VALUES($1,$2)",
    [transfer.id, ids[0]],
  );
  await expect(execute(db, USERS[0], command(ids))).rejects.toThrow(
    "transferencia pendiente",
  );
  expect(
    (await attendanceList(db, USERS[0], { event_id: e1 })).rows.find(
      (t) => t.id === ids[0],
    )?.eligible,
  ).toBe(false);
  expect(
    (await db.query("SELECT * FROM tickets WHERE status='used'")).rows,
  ).toHaveLength(0);
});
