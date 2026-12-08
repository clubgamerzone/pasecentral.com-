import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { memoryDb, type DB } from "../src/lib/db";
import { seed } from "../src/lib/seed";
import {
  publicIndexingEnabled,
  publicSearchRobots,
  searchRobotsFile,
  publicSitemap,
} from "../src/lib/search-indexing";
let db: DB;
beforeAll(async () => {
  db = await memoryDb();
  await seed(db);
});
afterAll(async () => {
  await (db as DB & { close(): Promise<void> }).close();
});
afterEach(() => vi.unstubAllEnvs());
function production() {
  for (const [k, v] of Object.entries({
    APP_MODE: "production",
    APP_ENVIRONMENT: "production",
    WOMPI_ENV: "production",
    APP_URL: "https://pasecentral.app",
    VERCEL_ENV: "production",
  }))
    vi.stubEnv(k, v);
}
it("habilita páginas públicas solo en el dominio/entorno de producción, nunca preview o demo", () => {
  production();
  expect(publicSearchRobots()).toEqual({ index: true, follow: true });
  for (const [key, value] of [
    ["VERCEL_ENV", "preview"],
    ["APP_MODE", "demo"],
    ["APP_ENVIRONMENT", "staging"],
    ["WOMPI_ENV", "sandbox"],
    ["APP_URL", "https://preview.example.test"],
  ]) {
    production();
    vi.stubEnv(key, value);
    expect(publicIndexingEnabled()).toBe(false);
    expect(publicSearchRobots()).toEqual({ index: false, follow: false });
    expect(searchRobotsFile()).toEqual({
      rules: { userAgent: "*", disallow: "/" },
    });
  }
});
it("sitemap incluye únicamente catálogo, compañía y eventos publicados sin archivar", async () => {
  production();
  const events = (await db.query("SELECT id,slug FROM events ORDER BY id"))
    .rows;
  const urls = (await publicSitemap(db)).map((r) => r.url);
  expect(urls).toContain("https://pasecentral.app/events");
  expect(urls).toContain("https://pasecentral.app/quienes-somos");
  expect(urls).toContain(`https://pasecentral.app/events/${events[0].slug}`);
  await db.query("UPDATE events SET status='draft' WHERE id=$1", [
    events[0].id,
  ]);
  await db.query("UPDATE events SET archived_at=now() WHERE id=$1", [
    events[1].id,
  ]);
  expect((await publicSitemap(db)).map((r) => r.url)).toEqual([
    "https://pasecentral.app/events",
    "https://pasecentral.app/quienes-somos",
  ]);
  expect(
    urls.every(
      (u) =>
        !/(admin|account|tickets|checkout|api\/|login)/.test(
          new URL(u).pathname,
        ),
    ),
  ).toBe(true);
});
it("bloquea sitemap de ensayo sin consultar base y permite recursos públicos para renderizar el catálogo", async () => {
  production();
  vi.stubEnv("VERCEL_ENV", "preview");
  const query = vi.fn();
  expect(await publicSitemap({ query } as unknown as DB)).toEqual([]);
  expect(query).not.toHaveBeenCalled();
  production();
  const robots = searchRobotsFile();
  expect(robots.sitemap).toBe("https://pasecentral.app/sitemap.xml");
  expect(robots.rules).toMatchObject({
    disallow: ["/api/", "/auth/"],
    allow: expect.arrayContaining([
      "/api/state$",
      "/api/events/*/social-image",
    ]),
  });
});
