import { beforeAll, beforeEach, afterAll, describe, it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { memoryDb, type DB } from "../src/lib/db";
import { seed, USERS } from "../src/lib/seed";
import { execute, one, settle } from "../src/lib/service";
import { state } from "../src/lib/state";
import {
  analytics,
  buildAnalytics,
  parseAnalyticsFilters,
  type AnalyticsDataset,
} from "../src/lib/analytics";
import { csv } from "../src/lib/csv";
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
async function item(event = e1) {
  return (
    await one(
      db,
      "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
      [event],
    )
  ).id;
}
describe("Audiencia individual, consentimiento y permisos", () => {
  it("vincula tres asistentes diferentes, no duplica en reintentos y entrega solo agregados", async () => {
    const command = {
      action: "sell",
      event_id: e1,
      items: [
        {
          ticket_type_id: await item(),
          quantity: 3,
          attendees: [
            { gender: "female", age_band: "25_34" },
            { gender: "male", age_band: "6_12" },
            { gender: null, age_band: null },
          ],
        },
      ],
      demographics_consent: true,
      method: "transfer",
      verified: true,
      reference: "TEST",
      idempotency_key: randomUUID(),
    };
    const order = await execute(db, USERS[2], command);
    await execute(db, USERS[2], command);
    const tickets = (
      await db.query(
        "SELECT t.attendee_id,a.gender,a.age_band FROM tickets t JOIN order_attendees a ON a.id=t.attendee_id",
      )
    ).rows;
    expect(tickets).toHaveLength(3);
    expect(new Set(tickets.map((t) => t.attendee_id)).size).toBe(3);
    const r = await analytics(db, USERS[0]);
    expect(r.summary.sold_tickets).toBe(3);
    expect(r.summary.children).toBe(1);
    expect(r.summary.gender_provided).toBe(2);
    expect(r.gender.find((g) => g.key === "unknown")?.count).toBe(1);
    expect(r.phases[0].quantity).toBe(3);
    expect(r.operators[0].label).toBe(USERS[2].name);
    const wire = JSON.stringify(r);
    expect(wire).not.toContain("attendee_id");
    expect(wire).not.toContain("credential");
    expect(wire).not.toContain("@");
    const s = await state(db, USERS[0]);
    expect(s.tickets[0]).not.toHaveProperty("gender");
    expect(s.tickets[0]).not.toHaveProperty("attendee_id");
    expect(
      (
        await one(db, "SELECT confirmed_at FROM orders WHERE id=$1", [
          order.order_id,
        ])
      ).confirmed_at,
    ).toBeTruthy();
  });
  it("rechaza datos sin consentimiento, cantidades inconsistentes y rangos no admitidos sin crear ventas", async () => {
    const command = {
      action: "sell",
      event_id: e1,
      items: [
        {
          ticket_type_id: await item(),
          quantity: 1,
          attendees: [{ gender: "female" }],
        },
      ],
      method: "transfer",
      verified: true,
      reference: "TEST",
      idempotency_key: randomUUID(),
    };
    await expect(execute(db, USERS[2], command)).rejects.toThrow(
      "autorización",
    );
    await expect(
      execute(db, USERS[2], {
        ...command,
        demographics_consent: true,
        items: [
          {
            ticket_type_id: await item(),
            quantity: 2,
            attendees: [{ gender: "female" }],
          },
        ],
      }),
    ).rejects.toThrow("por cada entrada");
    await expect(
      execute(db, USERS[2], {
        ...command,
        demographics_consent: true,
        items: [
          {
            ticket_type_id: await item(),
            quantity: 1,
            attendees: [{ age_band: "99" }],
          },
        ],
      }),
    ).rejects.toThrow();
    expect((await db.query("SELECT id FROM orders")).rows).toHaveLength(0);
  });
  it("preserva datos al confirmar web repetido y admite omitirlos completamente", async () => {
    const reserve = await execute(db, USERS[4], {
      action: "reserve",
      event_id: e1,
      items: [
        {
          ticket_type_id: await item(),
          quantity: 1,
          attendees: [{ gender: "prefer_not_to_say", age_band: "18_24" }],
        },
      ],
      demographics_consent: true,
      buyer_name: "Ficticio",
      buyer_email: "test@example.test",
      idempotency_key: randomUUID(),
    });
    const pay = {
      orderId: reserve.order_id,
      transactionId: "TEST-APPROVED",
      amount:
        (
          await one(db, "SELECT total_cop FROM orders WHERE id=$1", [
            reserve.order_id,
          ])
        ).total_cop * 100,
      currency: "COP",
      status: "APPROVED",
    };
    await db.transaction((tx) => settle(tx, pay));
    await db.transaction((tx) => settle(tx, pay));
    await execute(db, USERS[2], {
      action: "sell",
      event_id: e1,
      items: [{ ticket_type_id: await item(), quantity: 1 }],
      method: "transfer",
      verified: true,
      reference: "TEST",
      idempotency_key: randomUUID(),
    });
    const r = await analytics(db, USERS[0]);
    expect(r.summary.sold_tickets).toBe(2);
    expect(r.summary.age_provided).toBe(1);
    expect(r.gender.find((g) => g.key === "prefer_not_to_say")?.count).toBe(1);
    expect(r.gender.find((g) => g.key === "unknown")?.count).toBe(1);
    expect(
      (await db.query("SELECT id FROM order_attendees")).rows,
    ).toHaveLength(2);
    expect(r.operators.find((o) => o.key === "online")?.label).toBe(
      "Venta online",
    );
  });
  it("deniega caja, acceso y comprador; limita organizador por evento", async () => {
    for (const actor of USERS.slice(2))
      await expect(analytics(db, actor)).rejects.toThrow("permiso");
    await db.query(
      "UPDATE event_staff SET role='organizer' WHERE user_id=$1 AND event_id=$2",
      [USERS[2].id, e1],
    );
    expect(
      (await analytics(db, USERS[2])).events.map((e) => e.event_id),
    ).toEqual([e1]);
    await expect(analytics(db, USERS[2], { event_ids: [e2] })).rejects.toThrow(
      "permiso",
    );
    expect((await analytics(db, USERS[1])).events).toHaveLength(2);
  });
  it("RLS impide acceso directo a demografía individual incluso como administrador autenticado", async () => {
    for (const role of ["anon", "authenticated"])
      await expect(
        db.transaction(async (tx) => {
          await tx.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [
            USERS[0].id,
          ]);
          await tx.query(`SET LOCAL ROLE ${role}`);
          await tx.query("SELECT * FROM order_attendees");
        }),
      ).rejects.toThrow("permission denied");
  });
});
function fixture(): AnalyticsDataset {
  const confirmed_at = "2026-01-02T05:30:00Z",
    old = "2025-12-31T22:00:00Z";
  return {
    events: [
      { id: e1, title: "A", starts_at: "2026-01-01T03:00:00Z", capacity: 20 },
      { id: e2, title: "B", starts_at: "2026-01-02T12:00:00Z", capacity: 10 },
    ],
    orders: [
      {
        id: "a",
        event_id: e1,
        status: "partially_refunded",
        channel: "web",
        total_cop: 30000,
        created_at: old,
        confirmed_at,
        buyer_user_id: "buyer",
      },
      {
        id: "b",
        event_id: e2,
        status: "confirmed",
        channel: "box_office",
        total_cop: 50000,
        created_at: old,
        confirmed_at,
      },
      {
        id: "c",
        event_id: e2,
        status: "confirmed",
        channel: "complimentary",
        total_cop: 0,
        created_at: old,
        confirmed_at,
      },
      {
        id: "d",
        event_id: e2,
        status: "needs_review",
        channel: "web",
        total_cop: 90000,
        created_at: confirmed_at,
        confirmed_at: null,
      },
      {
        id: "pending",
        event_id: e1,
        status: "pending_payment",
        channel: "web",
        created_at: confirmed_at,
        reservation_expires_at: "2026-01-04T10:00:00Z",
      },
    ],
    items: [
      {
        id: "ia",
        order_id: "a",
        event_id: e1,
        quantity: 2,
        line_total_cop: 30000,
        phase_name: "Preventa",
        type_name: "General",
        pricing_phase_id: "pa",
        ticket_type_id: "ta",
      },
      {
        id: "ib",
        order_id: "b",
        event_id: e2,
        quantity: 1,
        line_total_cop: 50000,
        phase_name: "Preventa",
        type_name: "General",
        pricing_phase_id: "pb",
        ticket_type_id: "tb",
      },
      { id: "ic", order_id: "c", event_id: e2, quantity: 1, line_total_cop: 0 },
      { id: "ip", order_id: "pending", event_id: e1, quantity: 3 },
    ],
    tickets: [
      {
        id: "1",
        order_id: "a",
        event_id: e1,
        order_item_id: "ia",
        status: "used",
        used_at: confirmed_at,
        gender: "female",
        age_band: "25_34",
      },
      {
        id: "2",
        order_id: "a",
        event_id: e1,
        order_item_id: "ia",
        status: "cancelled",
        used_at: confirmed_at,
        gender: "male",
        age_band: "6_12",
      },
      {
        id: "3",
        order_id: "b",
        event_id: e2,
        order_item_id: "ib",
        status: "valid",
      },
      {
        id: "4",
        order_id: "c",
        event_id: e2,
        order_item_id: "ic",
        status: "valid",
        gender: "other",
        age_band: "13_17",
      },
    ],
    payments: [
      {
        order_id: "a",
        status: "approved",
        method: "checkout",
        amount_cop: 30000,
        verified_at: confirmed_at,
      },
      {
        order_id: "b",
        status: "approved",
        method: "transfer",
        amount_cop: 50000,
        verified_at: confirmed_at,
      },
      {
        order_id: "d",
        status: "approved",
        method: "checkout",
        amount_cop: 90000,
        verified_at: confirmed_at,
      },
    ],
    refunds: [{ order_id: "a", amount_cop: 15000, status: "completed" }],
    people: [],
    attempts: [],
    cash: [],
  };
}
describe("Cálculos históricos, filtros y audiencia sin inferencias", () => {
  it("incluye cortesías en el total de canales, eventos y agrupaciones sin sumarlas a ventas", () => {
    const r = buildAnalytics(fixture(), {
      from: "2026-01-02",
      to: "2026-01-02",
    });
    expect(r.channels.find((c) => c.key === "complimentary")).toMatchObject({
      quantity: 0,
      complimentary: 1,
      total_tickets: 1,
      orders: 0,
      gross_cop: 0,
      net_cop: 0,
    });
    for (const rows of [
      r.channels,
      r.operators,
      r.categories,
      r.years,
      r.timeline,
      r.events,
    ]) {
      expect(rows.reduce((n, row) => n + row.total_tickets, 0)).toBe(4);
      for (const row of rows)
        expect(row.total_tickets).toBe(row.quantity + row.complimentary);
    }
    expect(r.summary).toMatchObject({
      sold_tickets: 3,
      complimentary_tickets: 1,
      gross_cop: 80000,
      approved_cop: 170000,
    });
  });
  it("representa un evento de solo cortesías sin inventar cobros y respeta filtros/pruebas", () => {
    const d = fixture();
    d.orders = d.orders.filter((o) => o.id === "c");
    const r = buildAnalytics(d);
    expect(r.channels).toHaveLength(1);
    expect(r.channels[0]).toMatchObject({
      total_tickets: 1,
      complimentary: 1,
      quantity: 0,
      gross_cop: 0,
    });
    expect(r.summary).toMatchObject({
      sold_tickets: 0,
      complimentary_tickets: 1,
      gross_cop: 0,
      approved_cop: 0,
    });
    expect(buildAnalytics(d, { event_ids: [e1] }).channels).toEqual([]);
    expect(buildAnalytics(d, { from: "2026-02-01" }).channels).toEqual([]);
    d.orders = d.orders.map((o) => ({ ...o, is_test: true }));
    expect(buildAnalytics(d).channels).toEqual([]);
  });
  it("separa ventas, cortesías, devoluciones y cobros sin entradas; usa confirmación en Bogotá", () => {
    const r = buildAnalytics(
      fixture(),
      { from: "2026-01-02", to: "2026-01-02" },
      new Date("2026-01-03"),
    );
    expect(r.summary).toMatchObject({
      gross_cop: 80000,
      net_cop: 65000,
      approved_cop: 170000,
      sold_tickets: 3,
      complimentary_tickets: 1,
      used: 2,
      attendance_percent: 50,
      available: 23,
      pending_tickets: 3,
    });
    expect(r.timeline[0].label).toBe("2026-01-02");
    expect(r.events[0].label).toBe("A");
    expect(r.years.map((y) => y.label)).toEqual(["2025", "2026"]);
    expect(r.years[1].change_percent).toBe(233.3);
    expect(r.phases).toHaveLength(2);
    expect(r.global_types[0].quantity).toBe(3);
    expect(r.global_phases).toHaveLength(2);
    expect(
      buildAnalytics(fixture(), { from: "2025-12-31", to: "2025-12-31" })
        .summary.sold_tickets,
    ).toBe(0);
  });
  it("no aplica género del comprador al grupo, excluye anulados salvo ingresos históricos", () => {
    const active = buildAnalytics(fixture());
    expect(active.summary).toMatchObject({
      population: 3,
      children: 0,
      teenagers: 1,
      gender_provided: 2,
      age_provided: 2,
    });
    expect(active.gender.find((g) => g.key === "unknown")?.count).toBe(1);
    const used = buildAnalytics(fixture(), { audience: "used" });
    expect(used.summary).toMatchObject({
      population: 2,
      children: 1,
      teenagers: 0,
      age_provided: 2,
    });
  });
  it("filtra año del evento con zona horaria y permite comparación de dos eventos", () => {
    expect(
      buildAnalytics(fixture(), { year: 2025 }).events.map((e) => e.label),
    ).toEqual(["A"]);
    expect(
      buildAnalytics(fixture(), { event_ids: [e2] }).summary.sold_tickets,
    ).toBe(1);
    expect(
      parseAnalyticsFilters(
        new URL(
          `https://example.test/api/analytics?events=${e1},${e2}&year=2026`,
        ),
      ).event_ids,
    ).toEqual([e1, e2]);
    expect(() =>
      buildAnalytics(fixture(), { from: "2026-02-02", to: "2026-01-01" }),
    ).toThrow();
  });
  it("vacío muestra ceros y porcentajes cero; CSV mantiene encabezados y previene fórmulas", () => {
    const empty = buildAnalytics({
      ...fixture(),
      orders: [],
      tickets: [],
      items: [],
      payments: [],
      refunds: [],
    });
    expect(empty.summary.sold_tickets).toBe(0);
    expect(empty.summary.attendance_percent).toBe(0);
    expect(empty.summary.available).toBe(30);
    expect(csv([], { label: "Nombre", quantity: "Entradas" })).toContain(
      '"Nombre","Entradas"',
    );
    expect(
      csv([{ label: "=cmd", quantity: 1 }], {
        label: "Nombre",
        quantity: "Entradas",
      }),
    ).toContain("'=cmd");
  });
});

describe("ventas netas despues de comision Wompi estimada", () => {
  it("concilia netos de eventos, canales, fases y localidades sin duplicar el cargo por compra", () => {
    const d = fixture();
    d.payments[0] = { ...d.payments[0], provider: "wompi" };
    d.items[0] = { ...d.items[0], quantity: 1, line_total_cop: 10000 };
    d.items.push({
      ...d.items[0],
      id: "ia2",
      line_total_cop: 20000,
      type_name: "VIP",
      phase_name: "Otra fase",
      ticket_type_id: "vip",
      pricing_phase_id: "other",
    });
    const r = buildAnalytics(d);
    for (const rows of [
      r.events,
      r.channels,
      r.operators,
      r.categories,
      r.years,
      r.timeline,
      r.phases,
      r.global_phases,
      r.types,
      r.global_types,
    ])
      expect(rows.reduce((n, row) => n + row.estimated_net_sales_cop, 0)).toBe(
        63221,
      );
    expect(
      r.types.find((row) => row.label === "VIP")?.estimated_net_sales_cop,
    ).toBe(8814);
    expect(r.payments.find((row) => row.key === "checkout")).toMatchObject({
      amount_cop: 120000,
      estimated_net_cop: 118221,
    });
    expect(
      r.payments.find((row) => row.key === "transfer")?.estimated_net_cop,
    ).toBe(50000);
    expect(r.summary.estimated_net_approved_cop).toBe(168221);
    expect(r.summary.estimated_average_order_cop).toBe(31611);
    expect(d.orders[0].total_cop).toBe(30000);
  });
  it("descuenta por transaccion de cobro incluso en revision, con cohorte de aprobacion separada", () => {
    const d = fixture();
    d.payments = d.payments.map((p) => ({
      ...p,
      provider: p.method === "checkout" ? "wompi" : "manual",
    }));
    const r = buildAnalytics(d);
    expect(
      r.payments.find((row) => row.key === "checkout")?.estimated_net_cop,
    ).toBe(114550);
    expect(r.summary.estimated_net_approved_cop).toBe(164550);
    expect(r.summary.estimated_net_sales_cop).toBe(63221);
    d.payments[0].verified_at = "2025-12-31T23:00:00Z";
    const filtered = buildAnalytics(d, {
      from: "2026-01-02",
      to: "2026-01-02",
    });
    expect(filtered.summary.estimated_net_approved_cop).toBe(136329);
    expect(filtered.summary.estimated_net_sales_cop).toBe(63221);
  });
  it("reparte el redondeo entero sin perder pesos y conserva netos negativos", () => {
    const d = fixture();
    d.orders = [d.orders[0]];
    d.orders[0].total_cop = 3;
    d.refunds = [];
    d.items = ["a", "b", "c"].map((id) => ({
      ...d.items[0],
      id,
      line_total_cop: 1,
      type_name: id,
      ticket_type_id: id,
      pricing_phase_id: id,
    }));
    d.payments = [{ ...d.payments[0], provider: "wompi", amount_cop: 3 }];
    const r = buildAnalytics(d);
    expect(r.summary.estimated_net_sales_cop).toBe(-830);
    expect(r.types.reduce((n, row) => n + row.estimated_net_sales_cop, 0)).toBe(
      -830,
    );
    expect(
      r.types.every((row) => Number.isInteger(row.estimated_net_sales_cop)),
    ).toBe(true);
    expect(r.payments[0].estimated_net_cop).toBe(-830);
  });
  it("descuenta solo Wompi aprobado de ventas confirmadas, conservando efectivo y otros medios", () => {
    const d = fixture();
    d.payments = d.payments.map((p) => ({
      ...p,
      provider: p.method === "checkout" ? "wompi" : "manual",
    }));
    const r = buildAnalytics(d);
    expect(r.summary).toMatchObject({
      gross_cop: 80000,
      net_cop: 65000,
      estimated_wompi_fees_cop: 1779,
      estimated_net_sales_cop: 63221,
      wompi_sales_transactions: 1,
    });
  });
  it("excluye pruebas y pagos pendientes/fallidos, no cobra por boleta ni inventa saldo bancario", () => {
    const d = fixture();
    d.payments = d.payments.map((p) => ({
      ...p,
      provider: "wompi",
      status: p.order_id === "a" ? "approved" : "declined",
    }));
    d.orders.find((o) => o.id === "a")!.is_test = true;
    const r = buildAnalytics(d);
    expect(r.summary).toMatchObject({
      gross_cop: 50000,
      estimated_wompi_fees_cop: 0,
      estimated_net_sales_cop: 50000,
      wompi_sales_transactions: 0,
    });
  });
  it("respeta evento y periodo de ventas: fecha de cobro no cambia cohorte de la comision", () => {
    const d = fixture();
    d.payments[0] = {
      ...d.payments[0],
      provider: "wompi",
      verified_at: "2025-12-31T23:00:00Z",
    };
    const a = buildAnalytics(d, {
      event_ids: [e1],
      from: "2026-01-02",
      to: "2026-01-02",
    });
    expect(a.summary).toMatchObject({
      estimated_wompi_fees_cop: 1779,
      estimated_net_sales_cop: 13221,
    });
    expect(
      buildAnalytics(d, { event_ids: [e2] }).summary.estimated_wompi_fees_cop,
    ).toBe(0);
    expect(
      buildAnalytics(d, { from: "2030-01-01" }).summary.estimated_net_sales_cop,
    ).toBe(0);
  });
  it("puede mostrar neto negativo despues de devolucion sin revertir comision original", () => {
    const d = fixture();
    d.payments[0] = { ...d.payments[0], provider: "wompi" };
    d.refunds = [{ order_id: "a", amount_cop: 30000, status: "completed" }];
    expect(
      buildAnalytics(d, { event_ids: [e1] }).summary.estimated_net_sales_cop,
    ).toBe(-1779);
  });
  it("consulta real incluye provider: compra de tres entradas aplica un cargo fijo y reintento no duplica", async () => {
    const t = await one(
      db,
      "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
      [e1],
    );
    const o = await execute(db, USERS[4], {
      action: "reserve",
      event_id: e1,
      items: [{ ticket_type_id: t.id, quantity: 3 }],
      buyer_name: "QA",
      buyer_email: USERS[4].email,
      admission_age_confirmed: true,
      idempotency_key: randomUUID(),
    });
    for (let n = 0; n < 2; n++)
      await execute(db, USERS[4], {
        action: "demo_payment",
        order_id: o.order_id,
      });
    const r = await analytics(db, USERS[0], { event_ids: [e1] });
    expect(r.summary).toMatchObject({
      gross_cop: 135000,
      estimated_wompi_fees_cop: 5090,
      estimated_net_sales_cop: 129910,
      wompi_sales_transactions: 1,
    });
  });
});

describe("desglose de ventas por canal real de compra", () => {
  it("una fase compartida separa online y taquilla y concilia cada agrupacion con sus vendidas", () => {
    const d = fixture();
    d.orders[1].event_id = e1;
    d.items[1] = {
      ...d.items[1],
      event_id: e1,
      pricing_phase_id: "pa",
      ticket_type_id: "ta",
    };
    d.tickets[2].event_id = e1;
    const r = buildAnalytics(d);
    expect(r.phases).toHaveLength(1);
    expect(r.phases[0]).toMatchObject({
      quantity: 3,
      online_quantity: 2,
      box_office_quantity: 1,
      active_tickets: 2,
      channel: "Online y taquilla",
    });
    expect(r.summary).toMatchObject({
      sold_tickets: 3,
      online_quantity: 2,
      box_office_quantity: 1,
      complimentary_tickets: 1,
    });
    for (const rows of [
      r.events,
      r.years,
      r.timeline,
      r.channels,
      r.operators,
      r.categories,
      r.phases,
      r.types,
      r.global_phases,
      r.global_types,
    ]) {
      for (const row of rows)
        expect(row.online_quantity + row.box_office_quantity).toBe(
          row.quantity,
        );
      expect(rows.reduce((sum, row) => sum + row.online_quantity, 0)).toBe(2);
      expect(rows.reduce((sum, row) => sum + row.box_office_quantity, 0)).toBe(
        1,
      );
    }
    expect(r.summary).toMatchObject({ gross_cop: 80000, net_cop: 65000 });
  });
  it("usa el canal de la orden y no el medio de pago, entrega o impresion; conserva historico anulado", () => {
    const d = fixture();
    d.orders[0].channel = "box_office";
    d.payments[0].provider = "wompi";
    d.orders[0].buyer_email = "delivery@example.test";
    const r = buildAnalytics(d);
    expect(r.summary.online_quantity).toBe(0);
    expect(r.summary.box_office_quantity).toBe(3);
    expect(r.phases.find((x) => x.key.includes("pa"))).toMatchObject({
      quantity: 2,
      box_office_quantity: 2,
      online_quantity: 0,
      active_tickets: 1,
    });
    expect(r.channels.find((x) => x.key === "complimentary")).toMatchObject({
      online_quantity: 0,
      box_office_quantity: 0,
      quantity: 0,
      complimentary: 1,
    });
  });
  it("respeta filtros de eventos, periodo y pruebas con ceros explicitos", () => {
    const d = fixture();
    let r = buildAnalytics(d, { event_ids: [e2] });
    expect(r.summary).toMatchObject({
      online_quantity: 0,
      box_office_quantity: 1,
    });
    r = buildAnalytics(d, { from: "2026-02-01" });
    expect(r.summary).toMatchObject({
      online_quantity: 0,
      box_office_quantity: 0,
    });
    d.orders[0].is_test = true;
    r = buildAnalytics(d);
    expect(r.summary).toMatchObject({
      online_quantity: 0,
      box_office_quantity: 1,
    });
    expect(r.phases.every((x) => x.online_quantity === 0)).toBe(true);
  });
});

describe("brutos, precios históricos y Wompi por fase", () => {
  it("separa canal y precio sin usar el nombre de la fase como tarifa", () => {
    const d = fixture();
    d.items[1] = {
      ...d.items[1],
      event_id: e1,
      pricing_phase_id: "pa",
      ticket_type_id: "ta",
    };
    d.orders[1].event_id = e1;
    d.items.push({
      ...d.items[0],
      id: "ia-old",
      quantity: 1,
      unit_price_cop: 10000,
      line_total_cop: 10000,
    });
    const r = buildAnalytics(d);
    const phase = r.phases.find((row) => row.event === "A")!;
    expect(phase).toMatchObject({
      quantity: 4,
      online_quantity: 3,
      box_office_quantity: 1,
      gross_cop: 90000,
      unit_price_min_cop: 10000,
      unit_price_max_cop: 50000,
    });
    expect(r.phase_channels).toHaveLength(3);
    expect(
      r.phase_channels.find((row) => row.unit_price_min_cop === 50000),
    ).toMatchObject({ channel: "Taquilla", quantity: 1, gross_cop: 50000 });
    expect(r.phase_channels.reduce((n, row) => n + row.gross_cop, 0)).toBe(
      90000,
    );
    expect(
      r.phase_channels.reduce((n, row) => n + row.estimated_net_sales_cop, 0),
    ).toBe(75000);
    expect(r.type_channels.reduce((n, row) => n + row.quantity, 0)).toBe(4);
  });
  it("Wompi cuenta boletas una vez y reparte cargo fijo entre fases sin restar devoluciones", () => {
    const d = fixture();
    d.payments[0].provider = "wompi";
    d.items[0] = {
      ...d.items[0],
      quantity: 1,
      unit_price_cop: 10000,
      line_total_cop: 10000,
    };
    d.items.push({
      ...d.items[0],
      id: "ia2",
      phase_name: "Día de evento",
      pricing_phase_id: "p2",
      unit_price_cop: 20000,
      line_total_cop: 20000,
    });
    const r = buildAnalytics(d);
    expect(r.summary).toMatchObject({
      wompi_approved_cop: 30000,
      wompi_estimated_fee_cop: 1779,
      wompi_estimated_net_cop: 28221,
      wompi_paid_tickets: 2,
      wompi_unassigned_cop: 0,
    });
    expect(
      r.wompi_phases.reduce((n, row) => n + row.estimated_fee_cop, 0),
    ).toBe(1779);
    expect(
      r.wompi_phases.find((row) => row.unit_price_min_cop === 10000),
    ).toMatchObject({
      quantity: 1,
      gross_cop: 10000,
      estimated_fee_cop: 593,
      estimated_net_cop: 9407,
    });
    expect(
      r.wompi_phases.reduce((n, row) => n + row.estimated_net_cop, 0),
    ).toBe(28221);
    expect(r.summary.estimated_net_sales_cop).toBe(63221);
    d.payments.push({ ...d.payments[0] });
    const two = buildAnalytics(d);
    expect(two.summary.wompi_paid_tickets).toBe(2);
    expect(two.summary.wompi_estimated_fee_cop).toBe(3558);
  });
  it("usa fecha del cobro Wompi, excluye pruebas/fallidos y conserva cobros sin emisión como incidencia", () => {
    const d = fixture();
    d.orders[0].confirmed_at = "2025-12-31T22:00:00Z";
    d.payments[0].provider = "wompi";
    d.payments[2].provider = "wompi";
    d.payments.push({
      ...d.payments[0],
      status: "declined",
      amount_cop: 900000,
    });
    const r = buildAnalytics(d, { from: "2026-01-02", to: "2026-01-02" });
    expect(r.summary).toMatchObject({
      wompi_approved_cop: 120000,
      wompi_estimated_net_cop: 114550,
      wompi_unassigned_cop: 90000,
      wompi_paid_tickets: 2,
    });
    expect(r.wompi_phases[0].gross_cop).toBe(30000);
    expect(r.summary.online_quantity).toBe(0);
    d.orders[0].is_test = true;
    expect(buildAnalytics(d).summary.wompi_paid_tickets).toBe(0);
    expect(buildAnalytics(d).summary.wompi_approved_cop).toBe(90000);
  });
  it("agrega asistencia posterior a aceptadas conservando fecha, sin duplicar conteos", () => {
    const d = fixture();
    d.attempts = [
      {
        event_id: e1,
        result: "accepted",
        attempted_at: "2026-01-02T15:00:00Z",
      },
      {
        event_id: e1,
        result: "accepted",
        recorded_after_event: true,
        attempted_at: "2026-01-02T16:00:00Z",
      },
      {
        event_id: e1,
        result: "already_used",
        attempted_at: "2026-01-02T17:00:00Z",
      },
    ];
    expect(buildAnalytics(d).rejections).toEqual([
      { key: "accepted", count: 2 },
      { key: "already_used", count: 1 },
    ]);
    expect(buildAnalytics(d, { from: "2026-01-03" }).rejections).toEqual([]);
  });
});
