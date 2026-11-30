import { beforeAll, beforeEach, afterAll, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { memoryDb, type DB } from "../src/lib/db";
import { seed, USERS } from "../src/lib/seed";
import { execute, can, one, ticketDocument } from "../src/lib/service";
import { analytics } from "../src/lib/analytics";
import { state } from "../src/lib/state";
import { landingPage } from "../src/lib/landing-page";

let db: DB;
const manager = USERS[0],
  viewer = USERS[4];
const e1 = "00000000-0000-4000-8000-000000000002",
  e2 = "00000000-0000-4000-8000-000000000003";
beforeAll(async () => {
  db = await memoryDb();
});
beforeEach(async () => {
  await db.query("TRUNCATE organizations,profiles CASCADE");
  await seed(db);
  await execute(db, manager, {
    action: "team_update",
    user_id: viewer.id,
    assignments: [{ event_id: e1, roles: ["data_viewer"] }],
  });
});
afterAll(async () => {
  await (db as DB & { close(): Promise<void> }).close();
});

it("consulta indicadores reales de su evento, sin credenciales, datos operativos ni acceso a otra fiesta", async () => {
  const type = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 LIMIT 1",
    [e1],
  );
  await execute(db, manager, {
    action: "sell",
    idempotency_key: randomUUID(),
    event_id: e1,
    items: [{ ticket_type_id: type.id, quantity: 2 }],
    method: "transfer",
    verified: true,
    reference: "DEMO-VIEWER",
  });
  const actual = await analytics(db, viewer);
  const expected = await analytics(db, manager, { event_ids: [e1] });
  expect(actual.summary).toEqual(expected.summary);
  expect(actual.summary.sold_tickets).toBe(2);
  expect(actual.events.map((e) => e.key)).toEqual(
    expected.events.map((e) => e.key),
  );
  await expect(
    analytics(db, viewer, { event_ids: [e2] }),
  ).rejects.toMatchObject({ status: 403 });
  const snapshot = await state(db, viewer);
  expect(snapshot.permissions).toMatchObject({
    analytics: [e1],
    viewer_only: true,
    manage: [],
    sell: [],
    access: [],
    admin: false,
  });
  expect(snapshot.events.map((e) => e.id)).toEqual([e1]);
  for (const key of [
    "orders",
    "tickets",
    "payments",
    "jobs",
    "people",
    "staff",
    "audit",
    "sessions",
    "invitations",
  ] as const)
    expect(snapshot[key]).toEqual([]);
  expect(landingPage(snapshot.permissions)).toBe(`/admin?event=${e1}`);
  for (const permission of ["manage", "sell", "access", "view"] as const)
    expect(await can(db, viewer, e1, permission)).toBe(false);
  expect(await can(db, viewer, e1, "analytics")).toBe(true);
  const order = await one(
    db,
    "SELECT id FROM orders WHERE event_id=$1 LIMIT 1",
    [e1],
  );
  await expect(ticketDocument(db, viewer, order.id)).rejects.toMatchObject({
    status: 403,
  });
});

it("bloquea cambios y compras por API aunque se conozcan los identificadores; permite editar el perfil propio", async () => {
  const type = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 LIMIT 1",
    [e1],
  );
  const commands = [
    { action: "event_status", event_id: e1, status: "cancelled" },
    { action: "add_type", event_id: e1, name: "NO", capacity: 20 },
    { action: "cash_open", event_id: e1, opening_cash_cop: 0 },
    {
      action: "staff",
      event_id: e1,
      user_id: viewer.id,
      role: "organizer",
      active: true,
    },
    {
      action: "team_update",
      user_id: viewer.id,
      platform_admin: true,
      assignments: [],
    },
    {
      action: "invite_create",
      email: "viewer-test@example.test",
      name: "DEMO",
      role: "organizer",
      event_ids: [e1],
    },
    {
      action: "reserve",
      idempotency_key: randomUUID(),
      buyer_name: "Consulta DEMO",
      buyer_email: "customer@example.test",
      event_id: e1,
      items: [{ ticket_type_id: type.id, quantity: 1 }],
    },
    {
      action: "sell",
      idempotency_key: randomUUID(),
      event_id: e1,
      items: [{ ticket_type_id: type.id, quantity: 1 }],
      method: "transfer",
      verified: true,
      reference: "NO",
    },
  ];
  for (const command of commands)
    await expect(execute(db, viewer, command)).rejects.toMatchObject({
      status: 403,
    });
  expect((await one(db, "SELECT count(*)::int AS n FROM orders")).n).toBe(0);
  await execute(db, viewer, {
    action: "profile_update",
    name: "Consulta DEMO",
    phone: "",
    bio: "",
  });
  expect((await state(db, viewer)).profile?.name).toBe("Consulta DEMO");
});

it("RLS permite metadatos asignados, sin órdenes, boletas, cobros ni escrituras directas", async () => {
  for (const eventId of [e1, e2]) {
    const type = await one(
      db,
      "SELECT id FROM ticket_types WHERE event_id=$1 LIMIT 1",
      [eventId],
    );
    await execute(db, manager, {
      action: "sell",
      event_id: eventId,
      idempotency_key: randomUUID(),
      items: [{ ticket_type_id: type.id, quantity: 1 }],
      method: "transfer",
      verified: true,
      reference: "DEMO-RLS",
    });
  }
  expect((await one(db, "SELECT count(*)::int AS n FROM tickets")).n).toBe(2);
  await db.query("UPDATE events SET status='draft'");
  await db.transaction(async (tx) => {
    await tx.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [
      viewer.id,
    ]);
    await tx.query("SET LOCAL ROLE authenticated");
    expect(
      (await tx.query("SELECT id FROM events")).rows.map((e) => e.id),
    ).toEqual([e1]);
    for (const table of ["orders", "tickets", "payments"])
      expect((await tx.query(`SELECT id FROM ${table}`)).rows).toEqual([]);
    const p = await one(
      tx,
      "SELECT app_private.can_event($1,'analytics') AS analytics, app_private.can_event($1,'view') AS view, app_private.can_event($1,'manage') AS manage",
      [e1],
    );
    expect(p).toEqual({ analytics: true, view: false, manage: false });
  });
  await expect(
    db.transaction(async (tx) => {
      await tx.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [
        viewer.id,
      ]);
      await tx.query("SET LOCAL ROLE authenticated");
      await tx.query("UPDATE events SET title='NO' WHERE id=$1", [e1]);
    }),
  ).rejects.toThrow(/permission denied/i);
});

it("acepta invitaciones verificadas al nuevo rol y revoca el acceso sin caché de permisos", async () => {
  await execute(db, manager, {
    action: "team_update",
    user_id: viewer.id,
    assignments: [{ event_id: e1, roles: [] }],
  });
  const invitation = await execute(db, manager, {
    action: "invite_create",
    email: viewer.email,
    name: viewer.name,
    role: "data_viewer",
    event_ids: [e2],
  });
  expect((await state(db, viewer)).pending_invitation?.role).toBe(
    "data_viewer",
  );
  await expect(
    execute(
      db,
      { ...viewer, email_verified: false },
      {
        action: "invite_accept_pending",
        invitation_id: invitation.invitation_id,
      },
    ),
  ).rejects.toMatchObject({ status: 403 });
  await execute(db, viewer, {
    action: "invite_accept_pending",
    invitation_id: invitation.invitation_id,
  });
  expect((await state(db, viewer)).permissions.analytics).toEqual([e2]);
  await execute(db, manager, {
    action: "team_update",
    user_id: viewer.id,
    assignments: [{ event_id: e2, roles: [] }],
  });
  await expect(analytics(db, viewer)).rejects.toMatchObject({ status: 403 });
  expect((await state(db, viewer)).permissions.analytics).toEqual([]);
});

it("no mezcla visual de datos con operación en un evento y conserva acceso independiente entre eventos", async () => {
  await expect(
    execute(db, manager, {
      action: "team_update",
      user_id: viewer.id,
      assignments: [{ event_id: e1, roles: ["data_viewer", "organizer"] }],
    }),
  ).rejects.toThrow(/no se combina/);
  await expect(
    execute(db, manager, {
      action: "staff",
      user_id: viewer.id,
      event_id: e1,
      role: "organizer",
      active: true,
    }),
  ).rejects.toMatchObject({ status: 409 });
  await execute(db, manager, {
    action: "team_update",
    user_id: viewer.id,
    assignments: [{ event_id: e2, roles: ["box_office"] }],
  });
  expect(await can(db, viewer, e1, "manage")).toBe(false);
  expect(await can(db, viewer, e1, "sell")).toBe(false);
  expect(await can(db, viewer, e2, "sell")).toBe(true);
  expect((await analytics(db, viewer)).events).toHaveLength(1);
});
