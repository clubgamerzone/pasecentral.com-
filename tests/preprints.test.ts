import { beforeAll, beforeEach, afterAll, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { memoryDb, type DB } from "../src/lib/db";
import { seed, USERS } from "../src/lib/seed";
import { execute, one, ticketDocument } from "../src/lib/service";
import { preprintDocument, preprintInventory } from "../src/lib/preprints";
import { state } from "../src/lib/state";
import { analytics } from "../src/lib/analytics";
import { commands } from "../src/lib/validation";
const e1 = "00000000-0000-4000-8000-000000000002",
  e2 = "00000000-0000-4000-8000-000000000003";
const admin = USERS[0],
  box = USERS[2],
  access = USERS[3],
  customer = USERS[4];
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
async function batch(quantity = 2, extra: Record<string, unknown> = {}) {
  const t = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [e1],
  );
  const p = await one(
    db,
    "SELECT id FROM pricing_phases WHERE ticket_type_id=$1 AND channel='box_office' AND active",
    [t.id],
  );
  const c = {
    action: "preprint_create",
    event_id: e1,
    ticket_type_id: t.id,
    phase_id: p.id,
    quantity,
    name: "Lote prueba",
    idempotency_key: randomUUID(),
    ...extra,
  };
  const r = await execute(db, admin, c);
  return {
    batch_id: r.batch_id,
    c,
    doc: await preprintDocument(db, admin, r.batch_id),
  };
}
const activate = (credential: string, extra: Record<string, unknown> = {}) =>
  execute(db, box, {
    action: "preprint_activate",
    credential,
    method: "transfer",
    verified: true,
    reference: "VERIFICADA",
    idempotency_key: randomUUID(),
    ...extra,
  });

it("prepara y activa cortesías sin fase, caja ni cobro; conserva QR y controla permisos", async () => {
  const { batch_id, doc } = await batch(3, {
    complimentary: true,
    phase_id: undefined,
  });
  expect(doc.tickets[0]).toMatchObject({
    complimentary: true,
    phase_name: "Cortesía",
    unit_price_cop: 0,
  });
  expect(
    (await preprintInventory(db, admin, e1)).batches.find(
      (b) => b.id === batch_id,
    )?.complimentary,
  ).toBe(true);
  await expect(
    activate(doc.tickets[0].credential, { method: "complimentary" }),
  ).rejects.toThrow();
  await expect(
    execute(db, admin, {
      action: "preprint_activate",
      credential: doc.tickets[0].credential,
      method: "cash",
      idempotency_key: randomUUID(),
    }),
  ).rejects.toThrow(/medio de activación/);
  const key = randomUUID();
  const command = {
    action: "preprint_activate_selection",
    event_id: e1,
    batch_id,
    ticket_ids: doc.tickets.slice(0, 2).map((t) => t.id),
    method: "complimentary",
    confirmed: true,
    idempotency_key: key,
  };
  const r = await execute(db, admin, command);
  expect((await execute(db, admin, command)).already_processed).toBe(true);
  expect(
    await one(db, "SELECT channel,total_cop,status FROM orders WHERE id=$1", [
      r.order_id,
    ]),
  ).toMatchObject({
    channel: "complimentary",
    total_cop: 0,
    status: "confirmed",
  });
  expect(
    await one(db, "SELECT method,amount_cop FROM payments WHERE order_id=$1", [
      r.order_id,
    ]),
  ).toMatchObject({ method: "complimentary", amount_cop: 0 });
  expect(
    (await one(db, "SELECT count(*)::int AS n FROM cash_movements")).n,
  ).toBe(0);
  const issued = await ticketDocument(db, admin, r.order_id);
  expect(issued.tickets.map((t) => t.credential).sort()).toEqual(
    doc.tickets
      .slice(0, 2)
      .map((t) => t.credential)
      .sort(),
  );
  const single = await execute(db, admin, {
    action: "preprint_activate",
    credential: doc.tickets[2].credential,
    method: "complimentary",
    idempotency_key: randomUUID(),
  });
  expect(single.complimentary).toBe(true);
  expect((await scan(doc.tickets[2].credential)).result).toBe("accepted");
});

it("activa 300 cortesías una sola vez en órdenes limitadas sin movimiento de dinero", async () => {
  await db.query(
    "UPDATE events SET capacity=500,max_tickets_per_order=80 WHERE id=$1",
    [e1],
  );
  await db.query("UPDATE ticket_types SET capacity=500 WHERE event_id=$1", [
    e1,
  ]);
  const b = await batch(300, { complimentary: true, phase_id: undefined });
  const command = {
    action: "preprint_activate_selection",
    event_id: e1,
    batch_id: b.batch_id,
    ticket_ids: b.doc.tickets.map((t) => t.id),
    method: "complimentary",
    confirmed: true,
    idempotency_key: randomUUID(),
  };
  const result = await execute(db, admin, command);
  expect(result.order_ids).toHaveLength(4);
  const report = await analytics(db, admin, { event_ids: [e1] });
  expect(report.channels.find((c) => c.key === "complimentary")).toMatchObject({
    total_tickets: 300,
    complimentary: 300,
    quantity: 0,
    gross_cop: 0,
  });
  expect((await execute(db, admin, command)).order_ids).toEqual(
    result.order_ids,
  );
  expect(
    await one(
      db,
      "SELECT sum(quantity)::int AS n,max(quantity)::int AS largest,sum(line_total_cop)::int AS total FROM order_items WHERE order_id=ANY($1::uuid[])",
      [result.order_ids],
    ),
  ).toMatchObject({ n: 300, largest: 80, total: 0 });
  expect(
    (await one(db, "SELECT count(*)::int AS n FROM cash_movements")).n,
  ).toBe(0);
});

it("no permite convertir una boleta pagada, ni una fase gratuita, en cortesía", async () => {
  const paid = await batch(1);
  await expect(
    execute(db, admin, {
      action: "preprint_activate",
      credential: paid.doc.tickets[0].credential,
      method: "complimentary",
      idempotency_key: randomUUID(),
    }),
  ).rejects.toThrow(/medio de activación/);
  await db.query("UPDATE pricing_phases SET price_cop=0 WHERE id=$1", [
    paid.c.phase_id,
  ]);
  const free = await batch(1);
  expect(free.doc.tickets[0].complimentary).toBe(false);
  await expect(batch(1, { phase_id: undefined })).rejects.toThrow(
    /fase de taquilla/,
  );
});
const scan = (
  credential: string,
  extra: Record<string, unknown> = {},
  actor = access,
) =>
  execute(db, actor, {
    action: "scan_auto",
    credential,
    request_id: randomUUID(),
    device_id: "EDA prueba",
    gate_label: "Puerta",
    ...extra,
  });
it("desactiva solo una selección de varios lotes y libera únicamente su cupo sin crear ventas", async () => {
  const a = await batch(3),
    b = await batch(2);
  const ids = [a.doc.tickets[0].id, b.doc.tickets[1].id];
  const before = (await state(db, admin)).events.find(
    (e) => e.id === e1,
  )!.available;
  const result = await execute(db, admin, {
    action: "preprint_block_selection",
    event_id: e1,
    ticket_ids: ids,
    reason: "Selección de papel defectuoso",
    confirmed: true,
  });
  expect(result.blocked).toBe(2);
  const rows = (
    await db.query("SELECT id,status FROM preprinted_tickets ORDER BY id")
  ).rows;
  expect(
    rows
      .filter((p) => p.status === "blocked")
      .map((p) => p.id)
      .sort(),
  ).toEqual(ids.sort());
  expect(rows.filter((p) => p.status === "stock")).toHaveLength(3);
  expect(
    (await state(db, admin)).events.find((e) => e.id === e1)!.available,
  ).toBe(before + 2);
  expect((await one(db, "SELECT count(*)::int AS n FROM orders")).n).toBe(0);
  expect(
    (
      await db.query(
        "SELECT safe_metadata FROM audit_logs WHERE action='preprint_blocked'",
      )
    ).rows,
  ).toHaveLength(2);
  await expect(activate(a.doc.tickets[0].credential)).rejects.toThrow();
});
it("desactivación seleccionada rechaza vendedores, otro evento o filas inexistentes sin cambios parciales", async () => {
  const b = await batch(2);
  const command = {
    action: "preprint_block_selection",
    event_id: e1,
    ticket_ids: [b.doc.tickets[0].id],
    reason: "Motivo de control",
    confirmed: true,
  };
  for (const actor of [box, access, customer])
    await expect(execute(db, actor, command)).rejects.toMatchObject({
      status: 403,
    });
  await expect(
    execute(db, admin, { ...command, event_id: e2 }),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    execute(db, admin, {
      ...command,
      ticket_ids: [...command.ticket_ids, randomUUID()],
    }),
  ).rejects.toMatchObject({ status: 409 });
  expect(
    (await preprintInventory(db, admin, e1)).tickets.every(
      (t) => t.status === "stock",
    ),
  ).toBe(true);
  expect(
    (
      await db.query(
        "SELECT id FROM audit_logs WHERE action='preprint_blocked'",
      )
    ).rows,
  ).toHaveLength(0);
});
it("una boleta ya vendida en selección impide bloquear las demás y conserva pagos", async () => {
  const b = await batch(2);
  await activate(b.doc.tickets[0].credential);
  await expect(
    execute(db, admin, {
      action: "preprint_block_selection",
      event_id: e1,
      ticket_ids: b.doc.tickets.map((t) => t.id),
      reason: "Selección desactualizada",
      confirmed: true,
    }),
  ).rejects.toThrow("vendidas o desactivadas");
  expect(
    (
      await one(db, "SELECT status FROM preprinted_tickets WHERE id=$1", [
        b.doc.tickets[1].id,
      ])
    ).status,
  ).toBe("stock");
  expect((await one(db, "SELECT count(*)::int AS n FROM payments")).n).toBe(1);
});
it("desactivación seleccionada admite300 y exige selección única y confirmación", async () => {
  await db.query("UPDATE events SET capacity=500 WHERE id=$1", [e1]);
  await db.query("UPDATE ticket_types SET capacity=500 WHERE event_id=$1", [
    e1,
  ]);
  const b = await batch(300);
  const c = {
    action: "preprint_block_selection",
    event_id: e1,
    ticket_ids: b.doc.tickets.map((t) => t.id),
    reason: "Retiro de prueba",
    confirmed: true,
  };
  expect(
    commands.safeParse({ ...c, ticket_ids: [c.ticket_ids[0], c.ticket_ids[0]] })
      .success,
  ).toBe(false);
  expect(
    commands.safeParse({ ...c, ticket_ids: [...c.ticket_ids, randomUUID()] })
      .success,
  ).toBe(false);
  expect(commands.safeParse({ ...c, confirmed: false }).success).toBe(false);
  expect((await execute(db, admin, c)).blocked).toBe(300);
});
it("activación de una selección no consecutiva cobra solo esas boletas y conserva los QR", async () => {
  const b = await batch(5);
  const ids = [b.doc.tickets[0].id, b.doc.tickets[3].id];
  const before = (
    await db.query(
      "SELECT id,credential_hash FROM preprinted_tickets WHERE id=ANY($1::uuid[])",
      [ids],
    )
  ).rows;
  await execute(db, admin, {
    action: "preprint_activate_selection",
    event_id: e1,
    batch_id: b.batch_id,
    ticket_ids: ids,
    method: "transfer",
    verified: true,
    reference: "VENTA-SELECCIONADA",
    confirmed: true,
    idempotency_key: randomUUID(),
  });
  const rows = (await preprintInventory(db, admin, e1)).tickets;
  expect(
    rows
      .filter((t) => t.status === "activated")
      .map((t) => t.id)
      .sort(),
  ).toEqual(ids.sort());
  expect(rows.filter((t) => t.status === "stock")).toHaveLength(3);
  expect(
    (await one(db, "SELECT sum(amount_cop)::int AS amount FROM payments"))
      .amount,
  ).toBe(110000);
  for (const t of before)
    expect(
      (
        await one(
          db,
          "SELECT credential_hash FROM preprinted_tickets WHERE id=$1",
          [t.id],
        )
      ).credential_hash,
    ).toBe(t.credential_hash);
});
it("preparar lote aparta cupo y consecutivos, sin ventas/pagos/entradas; consultas no filtran QR", async () => {
  const before = (await state(db, admin)).events.find(
    (e) => e.id === e1,
  )!.available;
  const b = await batch(3);
  expect(b.doc.tickets.map((t) => t.event_sequence)).toEqual([1, 2, 3]);
  expect(
    (await one(db, "SELECT next_sequence FROM events WHERE id=$1", [e1]))
      .next_sequence,
  ).toBe(4);
  for (const table of ["orders", "payments", "tickets", "delivery_jobs"])
    expect((await one(db, `SELECT count(*)::int AS n FROM ${table}`)).n).toBe(
      0,
    );
  expect(
    (await state(db, admin)).events.find((e) => e.id === e1)!.available,
  ).toBe(before - 3);
  const inventory = await preprintInventory(db, box, e1);
  expect(inventory.batches[0].stock).toBe(3);
  expect(JSON.stringify(inventory)).not.toMatch(/credential|security_serial/);
  const retry = await execute(db, admin, b.c);
  expect(retry.batch_id).toBe(b.batch_id);
  expect(
    (await one(db, "SELECT count(*)::int AS n FROM preprinted_tickets")).n,
  ).toBe(3);
  const report = await analytics(db, admin, {});
  expect(
    report.events.find((e: { event_id: string }) => e.event_id === e1)!
      .quantity,
  ).toBe(0);
});
it("preimpresa no entra; pago activa exactamente el QR, serial y número y permite un solo ingreso", async () => {
  const b = await batch(1),
    paper = b.doc.tickets[0];
  const req = randomUUID();
  expect((await scan(paper.credential, { request_id: req })).result).toBe(
    "not_activated",
  );
  expect((await scan(paper.credential, {}, customer)).result).toBe(
    "unauthorized",
  );
  const key = randomUUID();
  const sale = await activate(paper.credential, { idempotency_key: key });
  expect(sale.visible_number).toBe(paper.visible_number);
  expect(sale.event_id).toBe(e1);
  expect(sale.unit_price_cop).toBe(paper.unit_price_cop);
  const doc = await ticketDocument(db, box, sale.order_id);
  for (const field of [
    "credential",
    "security_serial",
    "visible_number",
    "event_sequence",
  ] as const)
    expect(doc.tickets[0][field]).toBe(paper[field]);
  expect(
    (
      await execute(db, box, {
        action: "preprint_lookup",
        credential: paper.credential,
      })
    ).status,
  ).toBe("activated");
  expect((await scan(paper.credential, { request_id: req })).result).toBe(
    "not_activated",
  );
  expect((await scan(paper.credential)).result).toBe("accepted");
  expect((await scan(paper.credential)).result).toBe("already_used");
  const retry = await activate(paper.credential, { idempotency_key: key });
  expect(retry.visible_number).toBe(paper.visible_number);
  expect(retry.order_id).toBe(sale.order_id);
  await expect(activate(paper.credential)).rejects.toThrow("ya fue vendida");
  expect((await one(db, "SELECT count(*)::int AS n FROM payments")).n).toBe(1);
});
it("no acepta pago sin verificación/caja, no activa al consultar y el precio impreso permanece fijo", async () => {
  const b = await batch(1),
    p = b.doc.tickets[0];
  await execute(db, box, {
    action: "preprint_lookup",
    credential: p.credential,
  });
  await expect(activate(p.credential, { verified: false })).rejects.toThrow(
    "Verifica",
  );
  await expect(activate(p.credential, { method: "cash" })).rejects.toThrow();
  expect((await one(db, "SELECT count(*)::int AS n FROM orders")).n).toBe(0);
  expect(
    (await one(db, "SELECT status FROM preprinted_tickets WHERE id=$1", [p.id]))
      .status,
  ).toBe("stock");
  await db.query(
    "UPDATE pricing_phases SET price_cop=99000,active=false WHERE id=$1",
    [b.c.phase_id],
  );
  const sale = await activate(p.credential, {
    buyer_email: "comprador@example.com",
  });
  expect(
    (await one(db, "SELECT total_cop FROM orders WHERE id=$1", [sale.order_id]))
      .total_cop,
  ).toBe(p.unit_price_cop);
  expect(
    (await one(db, "SELECT count(*)::int AS n FROM delivery_jobs")).n,
  ).toBe(1);
});
it("reservas de papel compiten con venta normal sin sobreventa, activar no duplica cupo", async () => {
  await db.query("UPDATE events SET capacity=2 WHERE id=$1", [e1]);
  const b = await batch(2);
  const normal = {
    action: "sell",
    event_id: e1,
    items: [{ ticket_type_id: b.c.ticket_type_id, quantity: 1 }],
    method: "transfer",
    verified: true,
    reference: "TEST",
    idempotency_key: randomUUID(),
  };
  await expect(execute(db, box, normal)).rejects.toThrow("cupo");
  await expect(batch(1)).rejects.toThrow("cupo");
  await activate(b.doc.tickets[0].credential);
  expect(
    (await state(db, admin)).events.find((e) => e.id === e1)!.available,
  ).toBe(0);
  await activate(b.doc.tickets[1].credential);
  expect((await one(db, "SELECT count(*)::int AS n FROM tickets")).n).toBe(2);
});
it("bloqueo definitivo individual/lote libera solo pendientes y no anula una venta", async () => {
  const b = await batch(3),
    [first, second, third] = b.doc.tickets;
  await activate(first.credential);
  await execute(db, admin, {
    action: "preprint_block",
    event_id: e1,
    batch_id: b.batch_id,
    ticket_id: second.id,
    reason: "Perdida",
  });
  expect((await scan(second.credential)).result).toBe("cancelled");
  await expect(activate(second.credential)).rejects.toThrow("bloqueada");
  const r = await execute(db, admin, {
    action: "preprint_block",
    event_id: e1,
    batch_id: b.batch_id,
    reason: "Robo del resto",
  });
  expect(r.blocked).toBe(1);
  expect((await scan(third.credential)).result).toBe("cancelled");
  expect((await scan(first.credential)).result).toBe("accepted");
  expect((await preprintDocument(db, admin, b.batch_id)).tickets).toHaveLength(
    0,
  );
});
it("permisos/asignación y RLS rechazan acceso directo, evento ajeno y cliente", async () => {
  const b = await batch(1, { assigned_to: admin.id }),
    p = b.doc.tickets[0];
  await expect(activate(p.credential)).rejects.toThrow("otro vendedor");
  await expect(preprintDocument(db, box, b.batch_id)).rejects.toThrow(
    "otro vendedor",
  );
  await expect(
    execute(db, box, { ...b.c, idempotency_key: randomUUID() }),
  ).rejects.toThrow();
  await expect(preprintInventory(db, customer, e1)).rejects.toThrow();
  await expect(
    execute(db, admin, {
      action: "preprint_block",
      event_id: e2,
      batch_id: b.batch_id,
      reason: "Incorrecto",
    }),
  ).rejects.toThrow();
  await execute(db, admin, {
    action: "preprint_assign",
    event_id: e1,
    batch_id: b.batch_id,
    assigned_to: box.id,
  });
  expect((await preprintDocument(db, box, b.batch_id)).tickets).toHaveLength(1);
  await expect(
    execute(db, admin, {
      action: "preprint_assign",
      event_id: e1,
      batch_id: b.batch_id,
      assigned_to: customer.id,
    }),
  ).rejects.toThrow();
  for (const table of [
    "preprint_batches",
    "preprinted_tickets",
    "preprint_print_jobs",
  ])
    await expect(
      db.transaction(async (tx) => {
        await tx.query("SET LOCAL ROLE authenticated");
        await tx.query(`SELECT * FROM ${table}`);
      }),
    ).rejects.toThrow();
});
it("dos activaciones producen un único cobro; impresiones auditadas no activan", async () => {
  const b = await batch(1),
    p = b.doc.tickets[0];
  const print = await execute(db, box, {
    action: "preprint_print_request",
    ticket_ids: [p.id],
  });
  await execute(db, box, {
    action: "preprint_print_result",
    job_id: print.jobs[0].job_id,
    status: "confirmed",
  });
  expect((await scan(p.credential)).result).toBe("not_activated");
  const results = await Promise.allSettled([
    activate(p.credential),
    activate(p.credential),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect((await one(db, "SELECT count(*)::int AS n FROM payments")).n).toBe(1);
  await expect(
    execute(db, box, { action: "preprint_print_request", ticket_ids: [p.id] }),
  ).rejects.toThrow("Solo puedes imprimir");
});
it("una clave de otra venta no sirve para activar y un QR reemplazado no revive", async () => {
  const b = await batch(2),
    [p, q] = b.doc.tickets,
    key = randomUUID();
  const sale = await activate(p.credential, { idempotency_key: key });
  await expect(
    activate(q.credential, { idempotency_key: key }),
  ).rejects.toThrow("ya utilizada");
  const doc = await ticketDocument(db, box, sale.order_id);
  await execute(db, admin, {
    action: "replace_ticket",
    ticket_id: doc.tickets[0].id,
    reason: "Sustitución",
  });
  expect((await scan(p.credential)).result).toBe("cancelled");
});
it("la base también protege cupo frente a una aplicación antigua y un pago tardío", async () => {
  await db.query("UPDATE events SET capacity=2 WHERE id=$1", [e1]);
  const b = await batch(2);
  const oldOrder = randomUUID();
  await db.query(
    "INSERT INTO orders(id,event_id,channel,status,subtotal_cop,total_cop,created_by,idempotency_key) VALUES($1,$2,'web','expired',1,1,$3,$4)",
    [oldOrder, e1, box.id, randomUUID()],
  );
  await db.query(
    "INSERT INTO order_items(order_id,event_id,ticket_type_id,quantity,unit_price_cop,line_total_cop,type_name,phase_name) VALUES($1,$2,$3,1,1,1,'General','Anterior')",
    [oldOrder, e1, b.c.ticket_type_id],
  );
  await expect(
    db.query("UPDATE orders SET status='confirmed' WHERE id=$1", [oldOrder]),
  ).rejects.toThrow("Cupo reservado");
  await expect(
    db.transaction(async (tx) => {
      const o = await one(
        tx,
        "INSERT INTO orders(event_id,channel,status,subtotal_cop,total_cop,created_by,idempotency_key) VALUES($1,'box_office','confirmed',1,1,$2,$3) RETURNING id",
        [e1, box.id, randomUUID()],
      );
      await tx.query(
        "INSERT INTO order_items(order_id,event_id,ticket_type_id,quantity,unit_price_cop,line_total_cop,type_name,phase_name) VALUES($1,$2,$3,1,1,1,'General','Anterior')",
        [o.id, e1, b.c.ticket_type_id],
      );
    }),
  ).rejects.toThrow("Cupo reservado");
  expect(
    (
      await one(
        db,
        "SELECT count(*)::int AS n FROM orders WHERE status='confirmed'",
      )
    ).n,
  ).toBe(0);
});
it("activar en efectivo exige caja y registra exactamente un movimiento", async () => {
  const b = await batch(1),
    p = b.doc.tickets[0];
  await execute(db, box, {
    action: "cash_open",
    event_id: e1,
    opening_cash_cop: 10000,
  });
  const sale = await activate(p.credential, { method: "cash" });
  const payment = await one(db, "SELECT * FROM payments WHERE order_id=$1", [
    sale.order_id,
  ]);
  expect(payment.status).toBe("approved");
  expect(payment.cash_session_id).toBeTruthy();
  expect(
    (
      await one(
        db,
        "SELECT amount_cop FROM cash_movements WHERE payment_id=$1",
        [payment.id],
      )
    ).amount_cop,
  ).toBe(p.unit_price_cop);
});
it("elimina una preimpresa y su secreto, libera cupo y conserva impresión y número sin reciclar", async () => {
  const b = await batch(2),
    p = b.doc.tickets[0];
  const before = (await state(db, admin)).events.find(
    (e) => e.id === e1,
  )!.available;
  const job = await execute(db, box, {
    action: "preprint_print_request",
    ticket_ids: [p.id],
  });
  await execute(db, box, {
    action: "preprint_print_result",
    job_id: job.jobs[0].job_id,
    status: "confirmed",
  });
  const result = await execute(db, admin, {
    action: "preprint_delete",
    event_id: e1,
    batch_id: b.batch_id,
    ticket_id: p.id,
    reason: "Papel dañado",
    confirmed: true,
  });
  expect(result.deleted).toBe(1);
  expect(result.batch_deleted).toBe(false);
  expect(
    (await db.query("SELECT * FROM preprinted_tickets WHERE id=$1", [p.id]))
      .rows,
  ).toHaveLength(0);
  const history = await one(
    db,
    "SELECT * FROM preprint_print_jobs WHERE id=$1",
    [job.jobs[0].job_id],
  );
  expect(history.preprinted_ticket_id).toBeNull();
  expect(history.visible_number).toBe(p.visible_number);
  expect(history.status).toBe("confirmed");
  expect(
    (await state(db, admin)).events.find((e) => e.id === e1)!.available,
  ).toBe(before + 1);
  await expect(activate(p.credential)).rejects.toThrow();
  expect((await scan(p.credential)).result).toBe("unknown_ticket");
  const next = await batch(1);
  expect(next.doc.tickets[0].event_sequence).toBe(3);
  const inv = await preprintInventory(db, admin, e1);
  expect(inv.batches.find((x) => x.id === b.batch_id)!.deleted_count).toBe(1);
});
it("elimina lotes pendientes/desactivados y una solicitud antigua no los recrea", async () => {
  const b = await batch(2);
  await execute(db, admin, {
    action: "preprint_block",
    event_id: e1,
    batch_id: b.batch_id,
    reason: "Lote retirado",
  });
  const result = await execute(db, admin, {
    action: "preprint_delete",
    event_id: e1,
    batch_id: b.batch_id,
    reason: "Eliminar prueba",
    confirmed: true,
  });
  expect(result.deleted).toBe(2);
  expect(result.batch_deleted).toBe(true);
  expect(
    (await db.query("SELECT * FROM preprint_batches WHERE id=$1", [b.batch_id]))
      .rows,
  ).toHaveLength(0);
  expect((await preprintInventory(db, admin, e1)).batches).toHaveLength(0);
  expect(
    (await one(db, "SELECT next_sequence FROM events WHERE id=$1", [e1]))
      .next_sequence,
  ).toBe(3);
  await expect(execute(db, admin, b.c)).rejects.toThrow("fue eliminado");
  await expect(
    db.transaction(async (tx) => {
      await tx.query("SET LOCAL ROLE authenticated");
      await tx.query("SELECT * FROM preprint_batch_deletions");
    }),
  ).rejects.toThrow();
  const auditRow = await one(
    db,
    "SELECT safe_metadata FROM audit_logs WHERE action='preprint_deleted'",
  );
  expect(JSON.stringify(auditRow)).not.toContain(b.doc.tickets[0].credential);
});
it("no borra ventas ni parte de un lote mixto, valida gestor/evento y confirmación", async () => {
  const b = await batch(2),
    [sold, pending] = b.doc.tickets;
  const sale = await activate(sold.credential);
  const remove = {
    action: "preprint_delete",
    event_id: e1,
    batch_id: b.batch_id,
    reason: "Retirar",
    confirmed: true,
  };
  await expect(execute(db, admin, remove)).rejects.toThrow("vendidas");
  await expect(
    execute(db, box, { ...remove, ticket_id: pending.id }),
  ).rejects.toThrow();
  await expect(
    execute(db, admin, { ...remove, event_id: e2, ticket_id: pending.id }),
  ).rejects.toThrow();
  await expect(
    execute(db, admin, { ...remove, ticket_id: pending.id, confirmed: false }),
  ).rejects.toThrow();
  expect(
    (await one(db, "SELECT count(*)::int AS n FROM preprinted_tickets")).n,
  ).toBe(2);
  await execute(db, admin, { ...remove, ticket_id: pending.id });
  expect(
    (await one(db, "SELECT status FROM orders WHERE id=$1", [sale.order_id]))
      .status,
  ).toBe("confirmed");
  expect((await one(db, "SELECT count(*)::int AS n FROM payments")).n).toBe(1);
  expect((await scan(sold.credential)).result).toBe("accepted");
  expect((await preprintDocument(db, admin, b.batch_id)).can_delete_batch).toBe(
    false,
  );
});

it("crea300, rechaza301 y procesa impresión/activación del lote sin ampliar órdenes más allá de100", async () => {
  await db.query(
    "UPDATE events SET capacity=500,max_tickets_per_order=NULL WHERE id=$1",
    [e1],
  );
  await db.query("UPDATE ticket_types SET capacity=500 WHERE event_id=$1", [
    e1,
  ]);
  const b = await batch(300);
  expect(commands.safeParse({ ...b.c, quantity: 301 }).success).toBe(false);
  await expect(
    db.query("UPDATE preprint_batches SET quantity=301 WHERE id=$1", [
      b.batch_id,
    ]),
  ).rejects.toThrow();
  expect(b.doc.tickets).toHaveLength(300);
  const again = await execute(db, admin, b.c);
  expect(again.batch_id).toBe(b.batch_id);
  const ids = b.doc.tickets.map((t: { id: string }) => t.id);
  const jobs = await execute(db, box, {
    action: "preprint_print_request",
    ticket_ids: ids,
  });
  expect(jobs.jobs).toHaveLength(300);
  await execute(db, box, {
    action: "preprint_print_results",
    job_ids: jobs.jobs.map((j: { job_id: string }) => j.job_id),
    status: "submitted",
  });
  expect(
    (await preprintInventory(db, admin, e1)).batches.find(
      (v) => v.id === b.batch_id,
    )?.stock,
  ).toBe(300);
  const command = {
    action: "preprint_activate_selection",
    event_id: e1,
    batch_id: b.batch_id,
    ticket_ids: ids,
    method: "transfer",
    verified: true,
    confirmed: true,
    reference: "DEMO300",
    idempotency_key: randomUUID(),
  };
  const sale = await execute(db, box, command);
  expect(sale.order_ids).toHaveLength(3);
  expect((await execute(db, box, command)).already_processed).toBe(true);
  const issued = (
    await db.query(
      "SELECT t.credential_hash,p.credential_hash AS original FROM tickets t JOIN preprinted_tickets p ON p.activated_ticket_id=t.id WHERE p.batch_id=$1",
      [b.batch_id],
    )
  ).rows;
  expect(issued).toHaveLength(300);
  expect(issued.every((t) => t.credential_hash === t.original)).toBe(true);
  expect((await one(db, "SELECT count(*)::int AS n FROM payments")).n).toBe(3);
});

it("activa100 en una orden/cobro, conserva QR, cupo y consecutivos y reintenta sin duplicar", async () => {
  await db.query(
    "UPDATE events SET capacity=100,max_tickets_per_order=NULL WHERE id=$1",
    [e1],
  );
  await db.query("UPDATE ticket_types SET capacity=100 WHERE event_id=$1", [
    e1,
  ]);
  const b = await batch(100),
    next = (await one(db, "SELECT next_sequence FROM events WHERE id=$1", [e1]))
      .next_sequence;
  const ids = b.doc.tickets.map((t: Record<string, unknown>) => t.id);
  const command = {
    action: "preprint_activate_selection",
    event_id: e1,
    batch_id: b.batch_id,
    ticket_ids: ids,
    method: "transfer",
    verified: true,
    reference: "DEMO-BULK-100",
    confirmed: true,
    idempotency_key: randomUUID(),
  };
  const first = await execute(db, box, command),
    retry = await execute(db, box, command);
  expect(retry.order_id).toBe(first.order_id);
  expect(retry.already_processed).toBe(true);
  expect((await one(db, "SELECT count(*)::int AS n FROM orders")).n).toBe(1);
  expect((await one(db, "SELECT count(*)::int AS n FROM payments")).n).toBe(1);
  expect(
    (
      await one(db, "SELECT total_cop FROM orders WHERE id=$1", [
        first.order_id,
      ])
    ).total_cop,
  ).toBe(100 * b.doc.tickets[0].unit_price_cop);
  const issued = await ticketDocument(db, box, first.order_id);
  expect(issued.tickets).toHaveLength(100);
  const print = await execute(db, box, {
    action: "print_batch_request",
    ticket_ids: issued.tickets.map((t) => t.id),
  });
  await execute(db, box, {
    action: "print_results",
    job_ids: print.jobs.map((j: { job_id: string }) => j.job_id),
    status: "confirmed",
  });
  await expect(
    execute(db, admin, {
      action: "print_results",
      job_ids: print.jobs.map((j: { job_id: string }) => j.job_id),
      status: "confirmed",
    }),
  ).rejects.toMatchObject({ status: 403 });
  for (const paper of b.doc.tickets) {
    const t = issued.tickets.find(
      (t: Record<string, unknown>) => t.visible_number === paper.visible_number,
    )!;
    expect(t.credential).toBe(paper.credential);
    expect(t.security_serial).toBe(paper.security_serial);
  }
  expect(
    (await one(db, "SELECT next_sequence FROM events WHERE id=$1", [e1]))
      .next_sequence,
  ).toBe(next);
  expect(
    (await state(db, admin)).events.find((e) => e.id === e1)!.available,
  ).toBe(0);
  expect((await scan(b.doc.tickets[0].credential)).result).toBe("accepted");
  expect((await scan(b.doc.tickets[0].credential)).result).toBe("already_used");
  await expect(
    execute(db, box, { ...command, idempotency_key: randomUUID() }),
  ).rejects.toThrow("ya fue activada");
});
it("activación seleccionada es atómica: bloqueo, caja, transferencia y asignación no dejan ventas parciales", async () => {
  const b = await batch(3),
    ids = b.doc.tickets.map((t: Record<string, unknown>) => t.id);
  const base = {
    action: "preprint_activate_selection",
    event_id: e1,
    batch_id: b.batch_id,
    ticket_ids: ids,
    method: "transfer",
    verified: true,
    reference: "DEMO",
    confirmed: true,
    idempotency_key: randomUUID(),
  };
  await expect(execute(db, customer, base)).rejects.toMatchObject({
    status: 403,
  });
  await expect(execute(db, box, { ...base, verified: false })).rejects.toThrow(
    "Verifica",
  );
  await expect(execute(db, box, { ...base, method: "cash" })).rejects.toThrow(
    "caja",
  );
  await execute(db, admin, {
    action: "preprint_block",
    event_id: e1,
    batch_id: b.batch_id,
    ticket_id: ids[0],
    reason: "DEMO",
  });
  await expect(execute(db, box, base)).rejects.toThrow("desactivada");
  expect((await one(db, "SELECT count(*)::int AS n FROM orders")).n).toBe(0);
  const result = await execute(db, box, { ...base, ticket_ids: [ids[1]] });
  expect(result.quantity).toBe(1);
  expect((await preprintDocument(db, box, b.batch_id)).tickets).toHaveLength(1);
});
it("pagina100 pendientes por secuencia sin repetir ni omitir y limita consultas a su lote autorizado", async () => {
  const b = await batch(100);
  let after = 0;
  const ids: string[] = [];
  do {
    const doc = await preprintDocument(db, box, b.batch_id, {
      after,
      limit: 5,
    });
    expect(doc.tickets.length).toBeLessThanOrEqual(5);
    expect(doc.total_pending).toBe(100);
    ids.push(...doc.tickets.map((t) => t.id));
    if (!doc.has_more) break;
    expect(doc.next_after_sequence).toBeGreaterThan(after);
    after = doc.next_after_sequence;
  } while (true);
  expect(new Set(ids).size).toBe(100);
  expect(ids).toEqual(b.doc.tickets.map((t) => t.id));
  await expect(
    preprintDocument(db, customer, b.batch_id, { after: 0, limit: 5 }),
  ).rejects.toMatchObject({ status: 403 });
  await execute(db, admin, {
    action: "preprint_assign",
    event_id: e1,
    batch_id: b.batch_id,
    assigned_to: admin.id,
  });
  await expect(
    preprintDocument(db, box, b.batch_id, { after: 0, limit: 5 }),
  ).rejects.toMatchObject({ status: 403 });
});

it("registra100 resultados de impresión propios en una solicitud idempotente, sin vender ni admitir cambios ajenos", async () => {
  const b = await batch(100);
  const r = await execute(db, box, {
    action: "preprint_print_request",
    ticket_ids: b.doc.tickets.map((t) => t.id),
  });
  const job_ids = r.jobs.map((j: { job_id: string }) => j.job_id);
  await expect(
    execute(db, admin, {
      action: "preprint_print_results",
      job_ids,
      status: "confirmed",
    }),
  ).rejects.toMatchObject({ status: 403 });
  await execute(db, box, {
    action: "preprint_print_results",
    job_ids,
    status: "submitted",
  });
  await execute(db, box, {
    action: "preprint_print_results",
    job_ids,
    status: "confirmed",
  });
  await execute(db, box, {
    action: "preprint_print_results",
    job_ids,
    status: "confirmed",
  });
  await expect(
    execute(db, box, {
      action: "preprint_print_results",
      job_ids,
      status: "failed",
    }),
  ).rejects.toMatchObject({ status: 409 });
  expect((await one(db, "SELECT count(*)::int AS n FROM orders")).n).toBe(0);
  expect((await preprintDocument(db, box, b.batch_id)).tickets).toHaveLength(
    100,
  );
});

it("dos activaciones simultáneas del lote solo cobran una vez y respetan el límite por compra", async () => {
  const b = await batch(3);
  const c = {
    action: "preprint_activate_selection",
    event_id: e1,
    batch_id: b.batch_id,
    ticket_ids: b.doc.tickets.map((t) => t.id),
    method: "transfer",
    verified: true,
    reference: "DEMO",
    confirmed: true,
    idempotency_key: randomUUID(),
  };
  await db.query("UPDATE events SET max_tickets_per_order=2 WHERE id=$1", [e1]);
  const results = await Promise.allSettled([
    execute(db, box, c),
    execute(db, box, { ...c, idempotency_key: randomUUID() }),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect((await one(db, "SELECT count(*)::int AS n FROM orders")).n).toBe(2);
  expect((await one(db, "SELECT count(*)::int AS n FROM tickets")).n).toBe(3);
});

it("si falla la segunda orden del lote revierte ventas, pagos y activaciones anteriores", async () => {
  const b = await batch(3);
  await db.query("UPDATE events SET max_tickets_per_order=2 WHERE id=$1", [e1]);
  let payments = 0;
  const wrapped: DB = {
    query: db.query.bind(db),
    transaction: (fn) =>
      db.transaction((tx) =>
        fn({
          ...tx,
          query: async (sql, params) => {
            if (sql.includes("INSERT INTO payments") && ++payments === 2)
              throw new Error("Fallo controlado antes del segundo cobro");
            return tx.query(sql, params);
          },
        }),
      ),
  };
  const c = {
    action: "preprint_activate_selection",
    event_id: e1,
    batch_id: b.batch_id,
    ticket_ids: b.doc.tickets.map((t) => t.id),
    method: "transfer",
    verified: true,
    reference: "DEMO",
    confirmed: true,
    idempotency_key: randomUUID(),
  };
  await expect(execute(wrapped, box, c)).rejects.toThrow("Fallo controlado");
  expect((await one(db, "SELECT count(*)::int AS n FROM orders")).n).toBe(0);
  expect((await one(db, "SELECT count(*)::int AS n FROM payments")).n).toBe(0);
  expect((await preprintDocument(db, box, b.batch_id)).tickets).toHaveLength(3);
  const result = await execute(db, box, c),
    retry = await execute(db, box, c);
  expect(result.order_ids).toHaveLength(2);
  expect(retry.order_ids).toEqual(result.order_ids);
  expect((await one(db, "SELECT count(*)::int AS n FROM orders")).n).toBe(2);
});
