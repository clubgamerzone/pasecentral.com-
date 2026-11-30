import { beforeAll, beforeEach, afterAll, it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
const mocks = vi.hoisted(() => ({ database: vi.fn() }));
vi.mock("../src/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/db")>()),
  database: mocks.database,
}));
import { memoryDb, type DB, type Tx, type Row } from "../src/lib/db";
import { seed, USERS } from "../src/lib/seed";
import { execute, one, ticketDocument } from "../src/lib/service";
import {
  maintenanceList,
  maintenanceSelectionList,
  maintenancePreview,
  maintenanceConfirm,
  maintenanceBackup,
} from "../src/lib/maintenance";
import { decrypt } from "../src/lib/crypto";
import { state } from "../src/lib/state";
import { receiveWompi } from "../src/lib/wompi-webhook";
const e1 = "00000000-0000-4000-8000-000000000002",
  e2 = "00000000-0000-4000-8000-000000000003",
  owner = USERS[0],
  customer = USERS[4];
let db: DB;
beforeAll(async () => {
  db = await memoryDb();
  mocks.database.mockResolvedValue(db);
});
beforeEach(async () => {
  await db.query("TRUNCATE organizations,profiles CASCADE");
  await seed(db);
});
afterAll(() => (db as DB & { close(): Promise<void> }).close());
async function sale(event = e1, actor = owner) {
  const t = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [event],
  );
  const c = {
    action: "sell",
    event_id: event,
    items: [{ ticket_type_id: t.id, quantity: 1 }],
    method: "transfer",
    verified: true,
    reference: "ENSAYO",
    idempotency_key: randomUUID(),
  };
  return { order: await execute(db, actor, c), command: c };
}
async function act(operation: string, id = e1) {
  const p = await maintenancePreview(db, owner, operation, id);
  return maintenanceConfirm(
    db,
    owner,
    p.id,
    p.confirmation,
    "Ensayo privado del propietario",
  );
}
async function paper() {
  const t = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [e1],
  );
  const phase = await one(
    db,
    "SELECT id FROM pricing_phases WHERE ticket_type_id=$1 AND channel='box_office'",
    [t.id],
  );
  const c = {
    action: "preprint_create",
    event_id: e1,
    ticket_type_id: t.id,
    phase_id: phase.id,
    quantity: 2,
    name: "Ensayo",
    idempotency_key: randomUUID(),
  };
  await execute(db, owner, c);
  return c;
}
it("solo propietario verificado y global, no otro global, puede operar o leer respaldos", async () => {
  await db.query("INSERT INTO platform_admins VALUES($1)", [USERS[1].id]);
  for (const actor of [
    USERS[1],
    USERS[2],
    customer,
    { ...owner, email_verified: false },
  ]) {
    await expect(maintenanceList(db, actor)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      maintenancePreview(db, actor, "reset_event", e1),
    ).rejects.toMatchObject({ status: 403 });
  }
  const r = await act("reset_event");
  await expect(
    maintenanceBackup(db, USERS[1], r.backup_id),
  ).rejects.toMatchObject({ status: 403 });
  await db.transaction(async (tx) => {
    await tx.query("SET LOCAL ROLE authenticated");
    await expect(
      tx.query("SELECT * FROM maintenance_backups"),
    ).rejects.toMatchObject({ code: "42501" });
  });
});
it("reset borra solo operacion seleccionada, respaldo verificable, cupos libres y numeros no reutilizados", async () => {
  const a = await sale(),
    other = await sale(e2);
  const paperCommand = await paper();
  const original = await ticketDocument(db, owner, a.order.order_id);
  const before = await one(db, "SELECT * FROM events WHERE id=$1", [e1]);
  const config = (
    await db.query("SELECT * FROM ticket_types WHERE event_id=$1 ORDER BY id", [
      e1,
    ])
  ).rows;
  const otherPayment = await one(
    db,
    "SELECT * FROM payments WHERE order_id=$1",
    [other.order.order_id],
  );
  const plan = await maintenancePreview(db, owner, "reset_event", e1);
  expect(plan.counts.orders).toBe(1);
  expect(plan.counts.preprinted_tickets).toBe(2);
  const result = await maintenanceConfirm(
    db,
    owner,
    plan.id,
    plan.confirmation,
    "Limpiar ensayo del evento",
  );
  expect(
    await maintenanceConfirm(
      db,
      owner,
      plan.id,
      plan.confirmation,
      "Reintento de red perdido",
    ),
  ).toEqual(result);
  expect(
    (
      await one(db, "SELECT count(*)::int AS n FROM orders WHERE event_id=$1", [
        e1,
      ])
    ).n,
  ).toBe(0);
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM preprinted_tickets WHERE event_id=$1",
        [e1],
      )
    ).n,
  ).toBe(0);
  expect(await one(db, "SELECT * FROM events WHERE id=$1", [e1])).toEqual(
    before,
  );
  expect(
    (
      await db.query(
        "SELECT * FROM ticket_types WHERE event_id=$1 ORDER BY id",
        [e1],
      )
    ).rows,
  ).toEqual(config);
  expect(
    await one(db, "SELECT * FROM payments WHERE order_id=$1", [
      other.order.order_id,
    ]),
  ).toEqual(otherPayment);
  const backup = await maintenanceBackup(db, owner, result.backup_id);
  expect(backup.payload_encrypted).not.toContain(
    original.tickets[0].credential,
  );
  expect(
    JSON.parse(decrypt(backup.payload_encrypted)).snapshot.rows.orders,
  ).toHaveLength(1);
  await expect(execute(db, owner, a.command)).rejects.toMatchObject({
    status: 410,
  });
  await expect(execute(db, owner, paperCommand)).rejects.toMatchObject({
    status: 410,
  });
  const scan = await execute(db, owner, {
    action: "scan_auto",
    credential: original.tickets[0].credential,
    request_id: randomUUID(),
    device_id: "QA",
    gate_label: "QA",
  });
  expect(scan.result).toBe("unknown_ticket");
  const next = await sale();
  const t = await one(
    db,
    "SELECT event_sequence FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1",
    [next.order.order_id],
  );
  expect(t.event_sequence).toBe(before.next_sequence);
  expect(
    (await one(db, "SELECT count(*)::int AS n FROM maintenance_backups")).n,
  ).toBe(1);
});
it("frase, vencimiento y compras nuevas impiden ejecutar una vista previa obsoleta", async () => {
  await sale();
  let p = await maintenancePreview(db, owner, "reset_event", e1);
  await expect(
    maintenanceConfirm(db, owner, p.id, "BORRAR TODO", "Ensayo incorrecto"),
  ).rejects.toMatchObject({ status: 400 });
  await sale();
  await expect(
    maintenanceConfirm(db, owner, p.id, p.confirmation, "Cambios concurrentes"),
  ).rejects.toMatchObject({ status: 409 });
  p = await maintenancePreview(db, owner, "reset_event", e1);
  await db.query(
    "UPDATE maintenance_plans SET expires_at=now()-interval '1 minute' WHERE id=$1",
    [p.id],
  );
  await expect(
    maintenanceConfirm(db, owner, p.id, p.confirmation, "Vista previa vencida"),
  ).rejects.toMatchObject({ status: 409 });
  expect(
    (
      await one(db, "SELECT count(*)::int AS n FROM orders WHERE event_id=$1", [
        e1,
      ])
    ).n,
  ).toBe(2);
  expect(
    (await one(db, "SELECT count(*)::int AS n FROM maintenance_backups")).n,
  ).toBe(0);
});
it("fallo al guardar respaldo revierte todos los cambios", async () => {
  await sale();
  const p = await maintenancePreview(db, owner, "reset_event", e1);
  const broken: DB = {
    query: db.query.bind(db),
    transaction: (fn) =>
      db.transaction((tx) =>
        fn({
          query: (sql: string, params?: unknown[]) => {
            if (sql.startsWith("INSERT INTO maintenance_backups"))
              throw Error("Backup unavailable");
            return tx.query(sql, params);
          },
        } as Tx),
      ),
  };
  await expect(
    maintenanceConfirm(
      broken,
      owner,
      p.id,
      p.confirmation,
      "Fallo de almacenamiento",
    ),
  ).rejects.toThrow("Backup unavailable");
  expect(
    (
      await one(db, "SELECT count(*)::int AS n FROM orders WHERE event_id=$1", [
        e1,
      ])
    ).n,
  ).toBe(1);
});
it("anular bloquea QR y stock sin borrar ventas, pagos o intentos", async () => {
  const a = await sale();
  await paper();
  const doc = await ticketDocument(db, owner, a.order.order_id);
  await act("cancel_tickets");
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM payments WHERE order_id=$1",
        [a.order.order_id],
      )
    ).n,
  ).toBe(1);
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM preprinted_tickets WHERE event_id=$1 AND status='stock'",
        [e1],
      )
    ).n,
  ).toBe(0);
  expect(
    (
      await execute(db, owner, {
        action: "scan_auto",
        credential: doc.tickets[0].credential,
        request_id: randomUUID(),
        device_id: "QA",
        gate_label: "QA",
      })
    ).result,
  ).toBe("cancelled");
});
it("archivar impide vender y reabrir por el flujo normal; restaurar conserva ventas cerradas", async () => {
  await act("archive_event");
  const s = await state(db, owner);
  expect(s.permissions.sell).not.toContain(e1);
  expect(s.permissions.access).not.toContain(e1);
  await expect(
    execute(db, owner, {
      action: "event_status",
      event_id: e1,
      status: "published",
    }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(sale()).rejects.toThrow("ventas abiertas");
  await act("restore_event");
  expect(
    (await one(db, "SELECT status FROM events WHERE id=$1", [e1])).status,
  ).toBe("sales_closed");
});
it("borrar evento conserva el otro evento y conserva auditoria/respaldo", async () => {
  await sale();
  await paper();
  await act("delete_event");
  expect(
    (await db.query("SELECT id FROM events WHERE id=$1", [e1])).rows,
  ).toEqual([]);
  expect(
    (await db.query("SELECT id FROM events WHERE id=$1", [e2])).rows,
  ).toHaveLength(1);
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM maintenance_backups WHERE target_id=$1",
        [e1],
      )
    ).n,
  ).toBe(1);
});
it("nadie puede borrar/suspender la cuenta principal ni otro global retirarle privilegios", async () => {
  await db.query("INSERT INTO platform_admins VALUES($1)", [USERS[1].id]);
  for (const op of ["delete_user", "suspend_user"])
    await expect(
      maintenancePreview(db, owner, op, owner.id),
    ).rejects.toMatchObject({ status: 409 });
  await expect(
    execute(db, USERS[1], {
      action: "team_update",
      user_id: owner.id,
      platform_admin: false,
      assignments: [],
    }),
  ).rejects.toMatchObject({ status: 403 });
});
it("suspender bloquea comandos y reactivar devuelve acceso sin cambiar entradas", async () => {
  await act("suspend_user", customer.id);
  await expect(
    execute(db, customer, {
      action: "profile_update",
      name: "Otro nombre",
      phone: "",
      bio: "",
      gender: "female",
      age_band: null,
      terms_accepted: true,
    }),
  ).rejects.toMatchObject({ status: 401 });
  await act("restore_user", customer.id);
  expect(
    (
      await one(db, "SELECT suspended_at FROM profiles WHERE id=$1", [
        customer.id,
      ])
    ).suspended_at,
  ).toBeNull();
});
it("eliminar cuenta retira Auth y permisos, cancela entradas y conserva actor anonimo", async () => {
  await db.query(
    "CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY,email text)",
  );
  await db.query("INSERT INTO auth.users VALUES($1,$2)", [
    customer.id,
    customer.email,
  ]);
  const t = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [e1],
  );
  const r = await execute(db, customer, {
    action: "reserve",
    event_id: e1,
    items: [{ ticket_type_id: t.id, quantity: 1 }],
    buyer_name: customer.name,
    buyer_email: customer.email,
    admission_age_confirmed: true,
    idempotency_key: randomUUID(),
  });
  await execute(db, customer, { action: "demo_payment", order_id: r.order_id });
  await act("delete_user", customer.id);
  expect(
    (await db.query("SELECT id FROM auth.users WHERE id=$1", [customer.id]))
      .rows,
  ).toEqual([]);
  const p = await one(db, "SELECT * FROM profiles WHERE id=$1", [customer.id]);
  expect(p.deleted_at).toBeTruthy();
  expect(p.email).toBeNull();
  expect(p.auth_user_id).toBeNull();
  expect(
    (
      await one(
        db,
        "SELECT status FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1",
        [r.order_id],
      )
    ).status,
  ).toBe("cancelled");
});
it("webhook de referencia retirada se reconoce sin emitir nuevas entradas", async () => {
  const a = await sale();
  const p = await one(db, "SELECT reference FROM payments WHERE order_id=$1", [
    a.order.order_id,
  ]);
  await act("reset_event");
  const result = await receiveWompi(
    new Request("http://localhost/api/webhooks/wompi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data: { transaction: { reference: p.reference } },
      }),
    }),
  );
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({ received: true });
  expect((await one(db, "SELECT count(*)::int AS n FROM tickets")).n).toBe(0);
});

it("un fallo de Auth revierte tambien la baja del perfil y el respaldo", async () => {
  await db.query(
    "CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY,email text)",
  );
  await db.query("INSERT INTO auth.users VALUES($1,$2)", [
    customer.id,
    customer.email,
  ]);
  const p = await maintenancePreview(db, owner, "delete_user", customer.id);
  const broken: DB = {
    query: db.query.bind(db),
    transaction: (fn) =>
      db.transaction((tx) =>
        fn({
          query: (sql: string, params?: unknown[]) => {
            if (sql.startsWith("DELETE FROM auth.users"))
              throw Error("Auth unavailable");
            return tx.query(sql, params);
          },
        } as Tx),
      ),
  };
  await expect(
    maintenanceConfirm(
      broken,
      owner,
      p.id,
      p.confirmation,
      "Ensayo de fallo Auth",
    ),
  ).rejects.toThrow("Auth unavailable");
  expect(
    (
      await one(db, "SELECT deleted_at FROM profiles WHERE id=$1", [
        customer.id,
      ])
    ).deleted_at,
  ).toBeNull();
  expect(
    (await one(db, "SELECT count(*)::int AS n FROM maintenance_backups")).n,
  ).toBe(0);
  await db.query("DELETE FROM auth.users WHERE id=$1", [customer.id]);
});
it("cuenta sin operaciones se elimina fisicamente del perfil", async () => {
  await act("delete_user", customer.id);
  expect(
    (await db.query("SELECT id FROM profiles WHERE id=$1", [customer.id])).rows,
  ).toEqual([]);
});
it("un acceso cruzado desde otro evento bloquea reset sin alterar ninguno", async () => {
  const a = await sale();
  const doc = await ticketDocument(db, owner, a.order.order_id);
  await db.query(
    "INSERT INTO check_in_attempts(event_id,ticket_id,operator_id,device_id,gate_label,result,request_id) VALUES($1,$2,$3,'QA','QA','wrong_event',$4)",
    [e2, doc.tickets[0].id, owner.id, randomUUID()],
  );
  await expect(act("reset_event")).rejects.toMatchObject({ status: 409 });
  expect(
    (await db.query("SELECT id FROM tickets WHERE event_id=$1", [e1])).rows,
  ).toHaveLength(1);
  expect(
    (await one(db, "SELECT count(*)::int AS n FROM maintenance_backups")).n,
  ).toBe(0);
});
it("suspension tambien niega permisos RLS con JWT previo", async () => {
  await db.query(
    "INSERT INTO event_staff(event_id,user_id,role) VALUES($1,$2,'organizer')",
    [e1, customer.id],
  );
  await act("suspend_user", customer.id);
  const permitted = await db.transaction(async (tx) => {
    await tx.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [
      customer.id,
    ]);
    await tx.query("SET LOCAL ROLE authenticated");
    return (
      await tx.query("SELECT app_private.can_event($1,'manage') AS ok", [e1])
    ).rows[0].ok;
  });
  expect(permitted).toBe(false);
});

it("respaldo de baja incluye orden de otro comprador cuando el usuario recibio su boleta", async () => {
  const t = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [e1],
  );
  const order = await execute(db, owner, {
    action: "reserve",
    event_id: e1,
    items: [{ ticket_type_id: t.id, quantity: 1 }],
    buyer_name: owner.name,
    buyer_email: owner.email,
    admission_age_confirmed: true,
    idempotency_key: randomUUID(),
  });
  await execute(db, owner, {
    action: "demo_payment",
    order_id: order.order_id,
  });
  const ticket = await one(
    db,
    "SELECT t.id FROM tickets t JOIN order_items i ON i.id=t.order_item_id WHERE i.order_id=$1",
    [order.order_id],
  );
  await db.query("UPDATE profiles SET gender='prefer_not_to_say' WHERE id=$1", [
    customer.id,
  ]);
  const transfer = await execute(db, owner, {
    action: "transfer_create",
    ticket_ids: [ticket.id],
    recipient_email: customer.email,
  });
  await execute(db, customer, {
    action: "transfer_resolve",
    transfer_id: transfer.id,
    accept: true,
    admission_age_confirmed: true,
  });
  const result = await act("delete_user", customer.id);
  const backup = await maintenanceBackup(db, owner, result.backup_id);
  expect(
    JSON.parse(decrypt(backup.payload_encrypted)).snapshot.rows.orders.some(
      (o: { id: string }) => o.id === order.order_id,
    ),
  ).toBe(true);
  expect(
    (
      await one(db, "SELECT buyer_user_id FROM orders WHERE id=$1", [
        order.order_id,
      ])
    ).buyer_user_id,
  ).toBe(owner.id);
});

it("venta individual se borra sin afectar otra venta del mismo evento ni otro evento", async () => {
  const a = await sale(),
    b = await sale(),
    c = await sale(e2);
  const result = await act("delete_order", a.order.order_id);
  expect(
    (await db.query("SELECT id FROM orders WHERE id=$1", [a.order.order_id]))
      .rows,
  ).toHaveLength(0);
  for (const id of [b.order.order_id, c.order.order_id])
    expect((await ticketDocument(db, owner, id)).tickets).toHaveLength(1);
  const backup = await maintenanceBackup(db, owner, result.backup_id);
  const snap = JSON.parse(decrypt(backup.payload_encrypted)).snapshot;
  expect(snap.rows.orders.map((o: { id: string }) => o.id)).toEqual([
    a.order.order_id,
  ]);
  expect(snap.rows.tickets).toHaveLength(1);
  await expect(execute(db, owner, a.command)).rejects.toMatchObject({
    status: 410,
  });
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM ticket_types WHERE event_id=$1",
        [e1],
      )
    ).n,
  ).toBe(2);
});
async function multipleTickets() {
  const t = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [e1],
  );
  const o = await execute(db, owner, {
    action: "sell",
    event_id: e1,
    items: [{ ticket_type_id: t.id, quantity: 2 }],
    method: "transfer",
    verified: true,
    reference: "ENSAYO",
    idempotency_key: randomUUID(),
  });
  return {
    order: await one(db, "SELECT * FROM orders WHERE id=$1", [o.order_id]),
    doc: await ticketDocument(db, owner, o.order_id),
  };
}
it("anular una boleta mantiene intactas su hermana, la venta y el precio", async () => {
  const { order, doc } = await multipleTickets();
  await act("cancel_ticket", doc.tickets[0].id);
  expect(
    (
      await one(db, "SELECT status FROM tickets WHERE id=$1", [
        doc.tickets[0].id,
      ])
    ).status,
  ).toBe("cancelled");
  expect(
    (
      await one(db, "SELECT status FROM tickets WHERE id=$1", [
        doc.tickets[1].id,
      ])
    ).status,
  ).toBe("valid");
  expect(await one(db, "SELECT * FROM orders WHERE id=$1", [order.id])).toEqual(
    order,
  );
});
it("borrar una boleta conserva importe y cantidad comprada, otra boleta y documento actualizado", async () => {
  const { order, doc } = await multipleTickets();
  const item = await one(db, "SELECT * FROM order_items WHERE order_id=$1", [
    order.id,
  ]);
  await act("delete_ticket", doc.tickets[0].id);
  expect(
    (await ticketDocument(db, owner, order.id)).tickets.map((t: Row) => t.id),
  ).toEqual([doc.tickets[1].id]);
  expect(await one(db, "SELECT * FROM orders WHERE id=$1", [order.id])).toEqual(
    order,
  );
  expect(
    await one(db, "SELECT * FROM order_items WHERE order_id=$1", [order.id]),
  ).toEqual(item);
  expect(
    (await db.query("SELECT id FROM payments WHERE order_id=$1", [order.id]))
      .rows,
  ).toHaveLength(1);
});
it("busqueda individual denegada a otros roles y no expone QR; filtra por numero", async () => {
  const a = await sale(),
    b = await sale();
  const doc = await ticketDocument(db, owner, a.order.order_id);
  await expect(
    maintenanceSelectionList(db, USERS[1], e1),
  ).rejects.toMatchObject({ status: 403 });
  const result = await maintenanceSelectionList(
    db,
    owner,
    e1,
    doc.tickets[0].visible_number,
  );
  expect(result.orders.map((o) => o.id)).toEqual([a.order.order_id]);
  expect(result.tickets.map((t) => t.id)).toEqual([doc.tickets[0].id]);
  expect(JSON.stringify(result)).not.toContain("credential");
  expect((await maintenanceSelectionList(db, owner, e2)).orders).toHaveLength(
    0,
  );
  expect(
    (await maintenanceSelectionList(db, owner, e1, "%", 0)).orders,
  ).toHaveLength(0);
  expect(
    (await maintenanceSelectionList(db, owner, e1, "", 1)).orders,
  ).toHaveLength(0);
  await expect(
    maintenancePreview(db, USERS[1], "delete_order", b.order.order_id),
  ).rejects.toMatchObject({ status: 403 });
});
it("borrado individual aborta por entrega en curso y cambio de boleta tras vista previa", async () => {
  const { order, doc } = await multipleTickets();
  await db.query(
    "INSERT INTO delivery_jobs(order_id,status) VALUES($1,'processing')",
    [order.id],
  );
  await expect(act("delete_order", order.id)).rejects.toMatchObject({
    status: 409,
  });
  expect((await ticketDocument(db, owner, order.id)).tickets).toHaveLength(2);
  const plan = await maintenancePreview(
    db,
    owner,
    "delete_ticket",
    doc.tickets[0].id,
  );
  await db.query("UPDATE tickets SET status='used',used_at=now() WHERE id=$1", [
    doc.tickets[0].id,
  ]);
  await expect(
    maintenanceConfirm(
      db,
      owner,
      plan.id,
      plan.confirmation,
      "Ensayo sin efectos",
    ),
  ).rejects.toMatchObject({ status: 409 });
  expect(
    (await one(db, "SELECT count(*)::int AS n FROM maintenance_backups")).n,
  ).toBe(0);
});
it("borrar venta de preimpresa activada conserva lote y boleta sin activar", async () => {
  await paper();
  const before = (
    await db.query("SELECT * FROM preprinted_tickets ORDER BY event_sequence")
  ).rows;
  const o = await execute(db, owner, {
    action: "preprint_activate",
    credential: decrypt(before[0].credential_encrypted),
    method: "transfer",
    verified: true,
    reference: "ENSAYO",
    idempotency_key: randomUUID(),
  });
  await act("delete_order", o.order_id);
  expect(
    (
      await db.query(
        "SELECT id FROM preprinted_tickets ORDER BY event_sequence",
      )
    ).rows.map((p) => p.id),
  ).toEqual([before[1].id]);
  expect(
    (await one(db, "SELECT count(*)::int AS n FROM preprint_batches")).n,
  ).toBe(1);
  await expect(
    execute(db, owner, {
      action: "preprint_lookup",
      credential: decrypt(before[0].credential_encrypted),
    }),
  ).rejects.toBeDefined();
});
it("borrar venta de efectivo conserva caja abierta y elimina solo su movimiento, caja cerrada se protege", async () => {
  const t = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [e1],
  );
  await execute(db, owner, {
    action: "cash_open",
    event_id: e1,
    opening_cash_cop: 1000,
  });
  async function cashSale() {
    return execute(db, owner, {
      action: "sell",
      event_id: e1,
      items: [{ ticket_type_id: t.id, quantity: 1 }],
      method: "cash",
      idempotency_key: randomUUID(),
    });
  }
  const a = await cashSale(),
    b = await cashSale();
  await act("delete_order", a.order_id);
  const session = await one(
    db,
    "SELECT * FROM cash_sessions WHERE event_id=$1",
    [e1],
  );
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM cash_movements WHERE cash_session_id=$1",
        [session.id],
      )
    ).n,
  ).toBe(1);
  expect((await ticketDocument(db, owner, b.order_id)).tickets).toHaveLength(1);
  await execute(db, owner, {
    action: "cash_close",
    event_id: e1,
    session_id: session.id,
    declared_cash_cop: 16000,
    notes: "Ensayo",
  });
  await expect(act("delete_order", b.order_id)).rejects.toMatchObject({
    status: 409,
  });
  expect(
    (await db.query("SELECT id FROM orders WHERE id=$1", [b.order_id])).rows,
  ).toHaveLength(1);
});
it("no borra otras boletas de una transferencia compartida; anular una sigue disponible", async () => {
  const { doc } = await multipleTickets();
  await db.query(
    "UPDATE tickets SET owner_user_id=$2 WHERE id=ANY($1::uuid[])",
    [doc.tickets.map((t: Row) => t.id), owner.id],
  );
  await execute(db, owner, {
    action: "transfer_create",
    ticket_ids: doc.tickets.map((t: Row) => t.id),
    recipient_email: customer.email,
  });
  await expect(act("delete_ticket", doc.tickets[0].id)).rejects.toMatchObject({
    status: 409,
  });
  expect(
    (
      await db.query("SELECT id FROM tickets WHERE id=ANY($1::uuid[])", [
        doc.tickets.map((t: Row) => t.id),
      ])
    ).rows,
  ).toHaveLength(2);
  await act("cancel_ticket", doc.tickets[0].id);
  expect(
    (
      await one(db, "SELECT status FROM tickets WHERE id=$1", [
        doc.tickets[1].id,
      ])
    ).status,
  ).toBe("valid");
});
