import {
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { randomUUID } from "node:crypto";
const mocks = vi.hoisted(() => ({ database: vi.fn() }));
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("../src/lib/db")>()),
  database: mocks.database,
}));
import { memoryDb, type DB } from "../src/lib/db";
import { seed, USERS, DEMO_ORG } from "../src/lib/seed";
import { execute, one } from "../src/lib/service";
import { state } from "../src/lib/state";
import { hash } from "../src/lib/crypto";
import {
  saveOrganizationWompi,
  accountCredentials,
  orderWompi,
  organizationPaymentAccount,
} from "../src/lib/organization-wompi";
import { receiveWompi } from "../src/lib/wompi-webhook";
import { checkout } from "../src/lib/wompi";
let db: DB;
const e1 = "00000000-0000-4000-8000-000000000002",
  e2 = "00000000-0000-4000-8000-000000000003";
const org2 = "00000000-0000-4000-8000-000000000099";
function keys(name: string) {
  return {
    publicKey: `pub_test_${name}_only`,
    privateKey: `prv_test_${name}_only`,
    eventsSecret: `test_events_${name}_only`,
    integritySecret: `test_integrity_${name}_only`,
  };
}
async function save(org: string, name: string) {
  await db.transaction((tx) =>
    saveOrganizationWompi(tx, USERS[0], org, {
      action: "save",
      display_name: name,
      ...keys(name),
    }),
  );
  return (
    await one(
      db,
      "SELECT account_id FROM organization_wompi_settings WHERE organization_id=$1",
      [org],
    )
  ).account_id as string;
}
async function enable(org: string, accountId: string) {
  await db.transaction((tx) =>
    saveOrganizationWompi(tx, USERS[0], org, {
      action: "enable",
      account_id: accountId,
      webhook_configured: true,
    }),
  );
}
async function reserve(event: string) {
  const type = await one(
    db,
    "SELECT id FROM ticket_types WHERE event_id=$1 AND name='General'",
    [event],
  );
  return execute(db, USERS[4], {
    action: "reserve",
    event_id: event,
    items: [{ ticket_type_id: type.id, quantity: 1 }],
    buyer_name: "Ensayo",
    buyer_email: USERS[4].email,
    idempotency_key: randomUUID(),
  });
}
beforeAll(async () => {
  db = await memoryDb();
  mocks.database.mockResolvedValue(db);
});
beforeEach(async () => {
  vi.stubEnv("WOMPI_ENV", "sandbox");
  vi.stubEnv("PASE_CONFIG_PROFILE", "default");
  vi.stubEnv("WOMPI_PUBLIC_KEY", "pub_test_platform_only");
  vi.stubEnv("WOMPI_PRIVATE_KEY", "prv_test_platform_only");
  vi.stubEnv("WOMPI_INTEGRITY_SECRET", "test_integrity_platform_only");
  vi.stubEnv("WOMPI_EVENTS_SECRET", "test_events_platform_only");
  await db.query("TRUNCATE organizations,profiles CASCADE");
  await seed(db);
  await db.query(
    "INSERT INTO organizations(id,name) VALUES($1,'Organización B')",
    [org2],
  );
  await db.query("UPDATE events SET organization_id=$2 WHERE id=$1", [
    e2,
    org2,
  ]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(() => (db as unknown as { close(): Promise<void> }).close());
describe("Wompi aislado por organización", () => {
  it("cifra secretos, limita gestión a la organización y pausa hasta confirmar webhook", async () => {
    const id = await save(DEMO_ORG, "comercioA");
    const row = await one(
      db,
      "SELECT * FROM organization_wompi_accounts WHERE id=$1",
      [id],
    );
    expect(JSON.stringify(row)).not.toContain(keys("comercioA").privateKey);
    expect((await accountCredentials(db, id)).privateKey).toBe(
      keys("comercioA").privateKey,
    );
    expect(JSON.stringify(await state(db, USERS[0]))).not.toContain(
      "encrypted_credentials",
    );
    for (const role of ["anon", "authenticated"]) {
      await expect(
        db.transaction(async (tx) => {
          await tx.query(`SET LOCAL ROLE ${role}`);
          await tx.query(
            "SELECT encrypted_credentials FROM organization_wompi_accounts",
          );
        }),
      ).rejects.toThrow(/permission denied/);
    }
    const before = await one(db, "SELECT count(*)::int AS n FROM orders");
    await expect(reserve(e1)).rejects.toThrow("no tiene habilitados");
    expect((await one(db, "SELECT count(*)::int AS n FROM orders")).n).toBe(
      before.n,
    );
    await expect(
      db.transaction((tx) =>
        saveOrganizationWompi(tx, USERS[2], DEMO_ORG, { action: "pause" }),
      ),
    ).rejects.toThrow("Solo administradores");
    await expect(
      db.transaction((tx) =>
        saveOrganizationWompi(tx, USERS[1], org2, { action: "pause" }),
      ),
    ).rejects.toThrow("Solo administradores");
    await expect(
      db.transaction((tx) =>
        saveOrganizationWompi(tx, USERS[0], DEMO_ORG, {
          action: "enable",
          account_id: id,
        }),
      ),
    ).rejects.toThrow();
    await enable(DEMO_ORG, id);
    expect(
      await db.transaction((tx) => organizationPaymentAccount(tx, DEMO_ORG)),
    ).toBe(id);
  });
  it("fija el comercio por compra, mantiene versiones anteriores y separa firmas", async () => {
    const a = await save(DEMO_ORG, "comercioA"),
      b = await save(org2, "comercioB");
    await enable(DEMO_ORG, a);
    await enable(org2, b);
    const first = await reserve(e1),
      second = await reserve(e2);
    const oa = await one(db, "SELECT * FROM orders WHERE id=$1", [
      first.order_id,
    ]);
    const ob = await one(db, "SELECT * FROM orders WHERE id=$1", [
      second.order_id,
    ]);
    const ua = new URL(checkout(oa, await orderWompi(db, oa.id)).url);
    const ub = new URL(checkout(ob, await orderWompi(db, ob.id)).url);
    expect(ua.searchParams.get("public-key")).toBe(keys("comercioA").publicKey);
    expect(ub.searchParams.get("public-key")).toBe(keys("comercioB").publicKey);
    expect(ua.searchParams.get("signature:integrity")).not.toBe(
      ub.searchParams.get("signature:integrity"),
    );
    const newer = await save(DEMO_ORG, "comercioNuevo");
    await enable(DEMO_ORG, newer);
    expect((await orderWompi(db, oa.id)).accountId).toBe(a);
    expect((await orderWompi(db, (await reserve(e1)).order_id)).accountId).toBe(
      newer,
    );
    await db.transaction((tx) =>
      saveOrganizationWompi(tx, USERS[0], DEMO_ORG, { action: "pause" }),
    );
    expect((await orderWompi(db, oa.id)).privateKey).toBe(
      keys("comercioA").privateKey,
    );
    await expect(reserve(e1)).rejects.toThrow("no tiene habilitados");
  });
  it("rechaza ambientes mezclados, credenciales intercambiadas y organización nueva sin comercio", async () => {
    await expect(
      save(org2, "comercioB").then(async (id) => {
        await db.query(
          "UPDATE organization_wompi_accounts SET organization_id=$2 WHERE id=$1",
          [id, DEMO_ORG],
        );
        return accountCredentials(db, id);
      }),
    ).rejects.toThrow("Configuración Wompi inválida");
    await expect(
      db.transaction((tx) =>
        saveOrganizationWompi(tx, USERS[0], DEMO_ORG, {
          action: "save",
          display_name: "Mi comercio",
          ...keys("foo"),
          eventsSecret: "prod_events_invalid",
        }),
      ),
    ).rejects.toThrow("mismo ambiente");
    await db.query(
      "DELETE FROM organization_wompi_settings WHERE organization_id=$1",
      [org2],
    );
    await expect(reserve(e2)).rejects.toThrow("no tiene habilitados");
  });
  it("webhook valida comercio y API propia; duplicados no emiten dos veces", async () => {
    const a = await save(DEMO_ORG, "comercioA"),
      b = await save(org2, "comercioB");
    await enable(DEMO_ORG, a);
    await enable(org2, b);
    const order = await reserve(e1);
    const amount =
      (
        await one(db, "SELECT total_cop FROM orders WHERE id=$1", [
          order.order_id,
        ])
      ).total_cop * 100;
    const transaction = {
      id: "T-multi-merchant",
      reference: `PC-${order.order_id}`,
      amount_in_cents: amount,
      currency: "COP",
      status: "APPROVED",
    };
    const event = (secret: string) => {
      const timestamp = Math.floor(Date.now() / 1000);
      return {
        event: "transaction.updated",
        environment: "test",
        timestamp,
        data: { transaction },
        signature: {
          properties: [
            "transaction.id",
            "transaction.status",
            "transaction.amount_in_cents",
          ],
          checksum: hash(
            `${transaction.id}${transaction.status}${amount}${timestamp}${secret}`,
          ),
        },
      };
    };
    const request = (secret: string, reference?: string) =>
      new Request("https://example.test/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          reference
            ? {
                ...event(secret),
                data: { transaction: { ...transaction, reference } },
              }
            : event(secret),
        ),
      });
    const fetched = vi.fn(async (_url: unknown, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>).Authorization).toMatch(
        /^Bearer prv_test_comercio[AB]_only$/,
      );
      return Response.json({ data: transaction });
    });
    vi.stubGlobal("fetch", fetched);
    expect(
      (await receiveWompi(request(keys("comercioB").eventsSecret), a)).status,
    ).toBe(401);
    expect(fetched).not.toHaveBeenCalled();
    expect(
      (await receiveWompi(request(keys("comercioB").eventsSecret), b)).status,
    ).toBe(401);
    const another = await reserve(e1);
    expect(
      (
        await receiveWompi(
          request(keys("comercioA").eventsSecret, `PC-${another.order_id}`),
          undefined,
          DEMO_ORG,
        )
      ).status,
    ).toBe(401);
    // The organization webhook stays fixed while each existing order keeps
    // its original keys, even after changing the active commerce.
    const newer = await save(DEMO_ORG, "comercioNuevo");
    await enable(DEMO_ORG, newer);
    transaction.id = "T-first-failed";
    transaction.status = "ERROR";
    expect(
      (
        await receiveWompi(
          request(keys("comercioA").eventsSecret),
          undefined,
          DEMO_ORG,
        )
      ).status,
    ).toBe(200);
    expect(
      (await one(db, "SELECT status FROM orders WHERE id=$1", [order.order_id]))
        .status,
    ).toBe("cancelled");
    transaction.id = "T-multi-merchant";
    transaction.status = "APPROVED";
    expect(
      (
        await receiveWompi(
          request(keys("comercioA").eventsSecret),
          undefined,
          DEMO_ORG,
        )
      ).status,
    ).toBe(200);
    const again = await receiveWompi(
      request(keys("comercioA").eventsSecret),
      a,
    );
    expect(await again.json()).toMatchObject({ duplicate: true });
    expect(
      (
        await one(
          db,
          "SELECT count(*)::int AS n FROM wompi_payment_attempts a JOIN payments p ON p.id=a.payment_id WHERE p.order_id=$1",
          [order.order_id],
        )
      ).n,
    ).toBe(2);
    expect(
      (
        await one(
          db,
          "SELECT count(*)::int AS n FROM tickets WHERE order_item_id IN (SELECT id FROM order_items WHERE order_id=$1)",
          [order.order_id],
        )
      ).n,
    ).toBe(1);
  });
});
