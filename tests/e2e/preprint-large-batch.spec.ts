import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
const headers = { origin: "http://127.0.0.1:3100" };
test("300 preimpresas cargan en páginas acotadas, descargan PDF completo y se activan individualmente o en lote", async ({
  page,
}) => {
  test.setTimeout(480000);
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Administración demo", exact: true })
    .click();
  await expect(page).toHaveURL(/\/admin$/);
  const state = await (await page.request.get("/api/state")).json();
  async function command(data: Record<string, unknown>) {
    const response = await page.request.post("/api/commands", {
      headers,
      data,
    });
    const body = await response.json();
    expect(response.ok(), body.error).toBe(true);
    return body;
  }
  const now = Date.now();
  const event = await command({
    action: "create_event",
    organization_id: state.organizations[0].id,
    title: "300 preimpresas DEMO",
    slug: `preprint-300-${now}`,
    description: "Prueba aislada",
    venue_name: "Recinto DEMO",
    address: "Dirección DEMO",
    starts_at: new Date(now).toISOString(),
    ends_at: new Date(now + 86400000).toISOString(),
    admission_starts_at: new Date(now - 3600000).toISOString(),
    admission_ends_at: new Date(now + 86400000).toISOString(),
    capacity: 300,
    max_tickets_per_order: 10,
    minimum_age: 0,
  });
  await command({
    action: "add_type",
    event_id: event.event_id,
    name: "General300",
    capacity: 300,
  });
  const fresh = await (await page.request.get("/api/state")).json(),
    type = fresh.types.find(
      (t: { event_id: string }) => t.event_id === event.event_id,
    );
  await command({
    action: "add_phase",
    event_id: event.event_id,
    ticket_type_id: type.id,
    name: "Preventa300",
    channel: "both",
    price_cop: 10000,
    starts_at: new Date(now - 86400000).toISOString(),
    ends_at: null,
  });
  const pricing = await (await page.request.get("/api/state")).json(),
    phase = pricing.phases.find(
      (p: { ticket_type_id: string }) => p.ticket_type_id === type.id,
    );
  await command({
    action: "event_status",
    event_id: event.event_id,
    status: "published",
  });
  const batch = await command({
    action: "preprint_create",
    event_id: event.event_id,
    ticket_type_id: type.id,
    phase_id: phase.id,
    name: "Lote300 DEMO",
    quantity: 300,
    idempotency_key: randomUUID(),
  });
  const bodies: Promise<{ size: number; count: number }>[] = [];
  page.on("response", (r) => {
    if (
      r.ok() &&
      r.url().endsWith("/api/preprints") &&
      r.request().method() === "POST" &&
      r.request().postDataJSON()?.format === "json"
    )
      bodies.push(
        (async () => {
          const raw = await r.body();
          const b = JSON.parse(raw.toString());
          return { size: raw.length, count: b.tickets.length };
        })(),
      );
  });
  let failFirst = true;
  await page.route("**/api/preprints", async (route) => {
    if (route.request().method() === "POST" && failFirst) {
      await route.fulfill({
        status: 500,
        contentType: "text/plain",
        body: "Temporary upstream failure",
      });
    } else await route.continue();
  });
  await page.goto(`/box-office/preprints/${batch.batch_id}`);
  await expect(page.locator(".content [role=alert]")).toContainText("500");
  failFirst = false;
  await page
    .getByRole("button", { name: "Reintentar preparación", exact: true })
    .click();
  await expect(page.locator(".ticket")).toHaveCount(300, { timeout: 300000 });
  const pages = await Promise.all(bodies);
  expect(pages.length).toBeGreaterThanOrEqual(60);
  expect(pages.every((p) => p.count <= 5 && p.size < 3.1 * 1024 * 1024)).toBe(
    true,
  );
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Descargar PDF", exact: true })
    .click();
  const pdf = await download;
  const parsed = await PDFDocument.load(await readFile((await pdf.path())!));
  expect(parsed.getPageCount()).toBe(300);
  await page.evaluate(() => {
    window.print = () => {};
  });
  await page
    .getByRole("button", { name: "Imprimir seleccionadas (300)", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "¿Qué ocurrió con la impresión?",
      exact: true,
    }),
  ).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Papel impreso y verificado", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "¿Qué ocurrió con la impresión?",
      exact: true,
    }),
  ).not.toBeVisible();
  const unsold = await (
    await page.request.get(
      `/api/preprints?event_id=${event.event_id}&batch_id=${batch.batch_id}`,
    )
  ).json();
  expect(
    unsold.batches.find((b: { id: string }) => b.id === batch.batch_id).stock,
  ).toBe(300);
  await page.goto(`/box-office/preprints?event=${event.event_id}`);
  const detail = page
    .getByRole("row")
    .filter({
      has: page.getByRole("button", {
        name: "Activar esta boleta",
        exact: true,
      }),
    })
    .first();
  await detail
    .getByRole("button", { name: "Activar esta boleta", exact: true })
    .click();
  let dialog = page.getByRole("dialog", {
    name: "Activar boleta",
    exact: true,
  });
  await dialog.getByLabel("Medio del cobro").selectOption("transfer");
  await dialog
    .getByLabel("Referencia de la transferencia")
    .fill("DEMO-INDIVIDUAL");
  for (const box of await dialog.getByRole("checkbox").all()) await box.check();
  await dialog
    .getByRole("button", { name: "Confirmar cobro y activar", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "Lote300 DEMO" }).first();
  await row
    .getByRole("button", { name: "Activar pendientes (299)", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Activar lote", exact: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog).toContainText("299 boletas");
  expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(
    true,
  );
  await dialog.screenshot({
    path: "test-results/preprint-batch-activation-mobile.png",
  });
  await dialog.getByLabel("Medio del cobro").selectOption("transfer");
  await dialog.getByLabel("Referencia de la transferencia").fill("DEMO-LOTE");
  for (const box of await dialog.getByRole("checkbox").all()) await box.check();
  await dialog
    .getByRole("button", { name: "Confirmar cobro y activar", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    row.getByRole("button", { name: /Activar pendientes/ }),
  ).toHaveCount(0);
  const after = await (await page.request.get("/api/state")).json();
  const orders = after.orders.filter(
    (o: { event_id: string }) => o.event_id === event.event_id,
  );
  expect(orders).toHaveLength(31);
  expect(
    orders.reduce((n: number, o: { total_cop: number }) => n + o.total_cop, 0),
  ).toBe(3000000);
  expect(
    after.tickets.filter(
      (t: { event_id: string }) => t.event_id === event.event_id,
    ),
  ).toHaveLength(300);
  const bulkOrder = orders.find(
    (o: { total_cop: number }) => o.total_cop === 100000,
  );
  await page.goto(`/tickets/${bulkOrder.id}`);
  await expect(page.locator(".ticket")).toHaveCount(10, { timeout: 300000 });
});
