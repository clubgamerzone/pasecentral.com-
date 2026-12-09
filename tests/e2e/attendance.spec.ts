import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
const headers = { origin: "http://127.0.0.1:3100" };
let createdEvent: string | undefined;
async function login(page: Page, name: string) {
  await page.goto("/login");
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page.locator(".nav-foot")).toContainText(name);
}
test.afterEach(async ({ page }) => {
  if (!createdEvent) return;
  await login(page, "Administración demo");
  const preview = await page.request.post("/api/owner/maintenance", {
    headers,
    data: {
      action: "preview",
      operation: "archive_event",
      target_id: createdEvent,
    },
  });
  expect(preview.ok()).toBe(true);
  const plan = await preview.json();
  const archived = await page.request.post("/api/owner/maintenance", {
    headers,
    data: {
      action: "confirm",
      plan_id: plan.id,
      confirmation: plan.confirmation,
      reason: "Archive isolated E2E attendance fixture after test",
    },
  });
  expect(archived.ok()).toBe(true);
  createdEvent = undefined;
});
test("asistencia posterior filtra canales, confirma lote, distingue origen y respeta permisos", async ({
  page,
}) => {
  await login(page, "Administración demo");
  async function command(data: Record<string, unknown>) {
    const r = await page.request.post("/api/commands", { headers, data });
    expect(r.ok(), await r.text()).toBe(true);
    return r.json();
  }
  const start = new Date(Date.now() - 3600000).toISOString();
  const event = (
    await command({
      action: "create_event",
      organization_id: "00000000-0000-4000-8000-000000000001",
      title: "Asistencia posterior DEMO",
      slug: `attendance-${randomUUID()}`,
      description: "Prueba aislada de asistencia posterior",
      venue_name: "Recinto de ensayo",
      address: "Dirección de ensayo",
      starts_at: start,
      admission_starts_at: start,
      ends_at: null,
      admission_ends_at: null,
      capacity: 100,
      minimum_age: 0,
    })
  ).event_id;
  createdEvent = event;
  await command({
    action: "add_type",
    event_id: event,
    name: "General",
    capacity: 100,
  });
  const state = await (await page.request.get("/api/state")).json();
  const type = state.types.find(
    (t: { event_id: string }) => t.event_id === event,
  ).id;
  await command({
    action: "add_phase",
    event_id: event,
    ticket_type_id: type,
    name: "Ensayo",
    channel: "both",
    price_cop: 10000,
    starts_at: start,
    ends_at: null,
  });
  await command({
    action: "event_status",
    event_id: event,
    status: "published",
  });
  await command({
    action: "sell",
    event_id: event,
    items: [{ ticket_type_id: type, quantity: 2 }],
    method: "transfer",
    verified: true,
    reference: "ENSAYO",
    idempotency_key: randomUUID(),
  });
  const online = await command({
    action: "reserve",
    event_id: event,
    items: [{ ticket_type_id: type, quantity: 1 }],
    buyer_name: "Administración demo",
    buyer_email: "platform_admin@example.test",
    admission_age_confirmed: true,
    idempotency_key: randomUUID(),
  });
  await command({ action: "demo_payment", order_id: online.order_id });
  await command({
    action: "event_status",
    event_id: event,
    status: "sales_closed",
  });
  await command({
    action: "event_status",
    event_id: event,
    status: "finished",
  });
  await page.goto(`/admin/events/${event}/orders`);
  const panel = page.getByRole("region", {
    name: "Registrar asistencia posterior",
  });
  await expect(panel.getByText("3 resultados", { exact: false })).toBeVisible();
  await panel
    .getByLabel("Canal de la entrada", { exact: true })
    .selectOption("box_office");
  await expect(panel.getByText("2 resultados", { exact: false })).toBeVisible();
  await panel
    .getByRole("button", { name: "Seleccionar elegibles de esta página" })
    .click();
  await expect(
    panel.getByRole("button", {
      name: "Registrar asistencia (2)",
      exact: true,
    }),
  ).toBeEnabled();
  await panel
    .getByLabel("Canal de la entrada", { exact: true })
    .selectOption("web");
  await expect(panel.getByText("1 resultados", { exact: false })).toBeVisible();
  await expect(
    panel.getByRole("button", {
      name: "Registrar asistencia (0)",
      exact: true,
    }),
  ).toBeDisabled();
  await panel
    .getByRole("button", { name: "Seleccionar elegibles de esta página" })
    .click();
  await panel
    .getByRole("button", { name: "Registrar asistencia (1)", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("1 entradas seleccionadas");
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click();
  expect(
    (
      await (
        await page.request.get(`/api/attendance?event_id=${event}&status=used`)
      ).json()
    ).total,
  ).toBe(0);
  await panel
    .getByLabel("Canal de la entrada", { exact: true })
    .selectOption("box_office");
  await expect(panel.getByText("2 resultados", { exact: false })).toBeVisible();
  await panel
    .getByRole("button", { name: "Seleccionar elegibles de esta página" })
    .click();
  await panel
    .getByRole("button", { name: "Registrar asistencia (2)", exact: true })
    .click();
  await dialog
    .getByLabel("Motivo de la asistencia posterior")
    .fill("Ingreso comprobado con listado físico de puerta");
  await dialog.getByRole("checkbox").check();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: "test-results/attendance-confirm-mobile.png" });
  await dialog
    .getByRole("button", { name: "Confirmar asistencia", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    panel.getByText("2 entradas registradas como asistencia posterior.", {
      exact: false,
    }),
  ).toBeVisible();
  await panel
    .getByLabel("Estado de la entrada", { exact: true })
    .selectOption("used");
  await expect(
    panel.getByText("Registro posterior", { exact: false }),
  ).toHaveCount(2);
  await expect(panel.locator("tbody input[type=checkbox]:enabled")).toHaveCount(
    0,
  );
  const before = await (
    await page.request.get(`/api/attendance?event_id=${event}&channel=web`)
  ).json();
  expect(before.total).toBe(1);
  expect(before.rows[0].status).toBe("valid");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: "test-results/attendance-desktop.png" });
  await login(page, "Taquilla demo");
  expect(
    (await page.request.get(`/api/attendance?event_id=${event}`)).status(),
  ).toBe(403);
  await login(page, "Comprador demo");
  expect(
    (await page.request.get(`/api/attendance?event_id=${event}`)).status(),
  ).toBe(403);
});
