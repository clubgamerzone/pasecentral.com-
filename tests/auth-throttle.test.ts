import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { memoryDb, type DB } from "../src/lib/db";
import {
  authClientKey,
  throttleAuthAccount,
  throttleAuthClient,
} from "../src/lib/auth-throttle";
import { rateLimit } from "../src/lib/service";

let db: DB;
beforeAll(async () => {
  db = await memoryDb();
});
beforeEach(async () => {
  await db.query("TRUNCATE rate_limits");
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => {
  await (db as DB & { close(): Promise<void> }).close();
});
const req = (ip: string, extra = {}) =>
  new Request("https://example.test/api/auth", {
    headers: { "x-vercel-forwarded-for": ip, ...extra },
  });

describe("fuerza bruta con límites persistentes", () => {
  it("ignora cabeceras de IP no confiables fuera de Vercel", () => {
    vi.stubEnv("VERCEL", "");
    expect(authClientKey(req("192.0.2.1"))).toBe(
      authClientKey(req("192.0.2.2")),
    );
  });
  it("normaliza IPv6 y no acepta listas ni cabeceras alternativas", () => {
    vi.stubEnv("VERCEL", "1");
    expect(authClientKey(req("2001:db8::1"))).toBe(
      authClientKey(req("2001:0db8:0:0:0:0:0:1")),
    );
    expect(authClientKey(req("192.0.2.1"))).not.toBe(
      authClientKey(req("192.0.2.2")),
    );
    expect(
      authClientKey(req("invalid", { "x-forwarded-for": "192.0.2.1" })),
    ).toBe(authClientKey(req("192.0.2.1, 192.0.2.2")));
  });
  it("cambiar correo no evita el límite del cliente y otra IP conserva acceso", async () => {
    vi.stubEnv("VERCEL", "1");
    for (let i = 0; i < 60; i++) {
      await throttleAuthClient(db, req("192.0.2.1"));
      await throttleAuthAccount(db, `fictional-${i}@example.test`);
    }
    await expect(
      throttleAuthClient(db, req("192.0.2.1")),
    ).rejects.toMatchObject({ status: 429 });
    await expect(
      throttleAuthClient(db, req("192.0.2.2")),
    ).resolves.toBeUndefined();
    const keys = JSON.stringify(
      (await db.query("SELECT key FROM rate_limits")).rows,
    );
    expect(keys).not.toContain("example.test");
    expect(keys).not.toContain("192.0.2.");
  });
  it("bloquea la misma cuenta normalizada y mantiene límite de 15 minutos", async () => {
    for (let i = 0; i < 10; i++)
      await throttleAuthAccount(db, " TEST@example.test ");
    await expect(
      throttleAuthAccount(db, "test@example.test"),
    ).rejects.toMatchObject({ status: 429 });
    for (let cycle = 0; cycle < 2; cycle++) {
      await db.query(
        "UPDATE rate_limits SET window_start=now()-interval '61 seconds' WHERE key NOT LIKE '%:15m'",
      );
      for (let i = 0; i < 10; i++)
        await throttleAuthAccount(db, "test@example.test");
    }
    await db.query(
      "UPDATE rate_limits SET window_start=now()-interval '61 seconds' WHERE key NOT LIKE '%:15m'",
    );
    await expect(
      throttleAuthAccount(db, "test@example.test"),
    ).rejects.toMatchObject({ status: 429, retryAfter: 900 });
    await db.query(
      "UPDATE rate_limits SET window_start=now()-interval '901 seconds'",
    );
    await expect(
      throttleAuthAccount(db, "test@example.test"),
    ).resolves.toBeUndefined();
  });
  it("incrementos concurrentes admiten exactamente el presupuesto", async () => {
    const attempts = await Promise.allSettled(
      Array.from({ length: 20 }, () => rateLimit(db, "concurrent-test", 5)),
    );
    expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(5);
    expect(attempts.filter((r) => r.status === "rejected")).toHaveLength(15);
  });
});
