import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
const headers = { origin: "http://127.0.0.1:3100" };
async function login(page: Page, name: string) {
  await page.goto("/login");
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page.locator(".nav-foot")).toContainText(name);
}
test("gestor configura limites por evento; comprador ve cupo personal y no puede superar 5 con otra reserva", async ({
  page,
}) => {
  await login(page, "Administración demo");
  const data = await (await page.request.get("/api/state")).json();
  const source = data.events.find(
    (e: { id: string }) => e.id === "00000000-0000-4000-8000-000000000002",
  );
  const slug = `limites-${randomUUID()}`;
  const c = await page.request.post("/api/commands", {
    headers,
    data: {
      ...source,
      action: "create_event",
      title: "Limites por comprador DEMO",
      slug,
      capacity: 100,
    },
  });
  expect(c.ok()).toBe(true);
  const event = (await c.json()).event_id;
  for (const name of ["General", "VIP"]) {
    const t = await page.request.post("/api/commands", {
      headers,
      data: { action: "add_type", event_id: event, name, capacity: 100 },
    });
    expect(t.ok()).toBe(true);
  }
  const state = await (await page.request.get("/api/state")).json();
  const types = state.types.filter(
    (t: { event_id: string }) => t.event_id === event,
  );
  for (const t of types)
    expect(
      (
        await page.request.post("/api/commands", {
          headers,
          data: {
            action: "add_phase",
            event_id: event,
            ticket_type_id: t.id,
            name: "Ensayo",
            channel: "both",
            price_cop: 10000,
            starts_at: new Date(Date.now() - 3600000).toISOString(),
            ends_at: null,
          },
        })
      ).ok(),
    ).toBe(true);
  await page.goto(`/admin/events/${event}`);
  await expect(
    page.getByLabel("Máximo por compra", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("checkbox", { name: "Limitar boletas por compra", exact: true })
    .check();
  await page.getByLabel("Máximo por compra", { exact: true }).fill("5");
  await page
    .getByRole("checkbox", {
      name: "Limitar boletas activas por usuario",
      exact: true,
    })
    .check();
  await page
    .getByLabel("Máximo de boletas activas por usuario", { exact: true })
    .fill("5");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/purchase-limits-admin-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  const save = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/commands") &&
      r.request().postDataJSON().action === "update_event",
  );
  await page
    .getByRole("button", { name: "Guardar cambios del evento", exact: true })
    .click();
  expect((await save).ok()).toBe(true);
  const edited = await (await page.request.get("/api/state")).json();
  expect(
    edited.events.find((e: { id: string }) => e.id === event),
  ).toMatchObject({ max_tickets_per_order: 5, max_active_tickets_per_user: 5 });
  expect(
    (
      await page.request.post("/api/commands", {
        headers,
        data: { action: "event_status", event_id: event, status: "published" },
      })
    ).ok(),
  ).toBe(true);
  await login(page, "Comprador demo");
  await page.goto(`/events/${slug}`);
  await expect(
    page.getByText("Máximo 5 boletas por compra.", { exact: false }),
  ).toBeVisible();
  const general = page.getByLabel("Cantidad General", { exact: true }),
    vip = page.getByLabel("Cantidad VIP", { exact: true });
  expect(await general.locator('option[value="6"]').isDisabled()).toBe(true);
  await general.selectOption("3");
  expect(await vip.locator('option[value="3"]').isDisabled()).toBe(true);
  await vip.selectOption("2");
  const order = await page.request.post("/api/commands", {
    headers,
    data: {
      action: "reserve",
      event_id: event,
      items: types.map((t: { id: string; name: string }) => ({
        ticket_type_id: t.id,
        quantity: t.name === "General" ? 3 : 2,
      })),
      buyer_name: "Comprador demo",
      buyer_email: "buyer@example.test",
      admission_age_confirmed: true,
      idempotency_key: randomUUID(),
    },
  });
  expect(order.ok()).toBe(true);
  await page.reload();
  await expect(
    page.getByText(
      "Tienes 0 vigentes y 5 reservadas; puedes agregar hasta 0.",
      { exact: false },
    ),
  ).toBeVisible();
  expect(await general.locator('option[value="1"]').isDisabled()).toBe(true);
  const blocked = await page.request.post("/api/commands", {
    headers,
    data: {
      action: "reserve",
      event_id: event,
      items: [{ ticket_type_id: types[0].id, quantity: 1 }],
      buyer_name: "Comprador demo",
      buyer_email: "buyer@example.test",
      admission_age_confirmed: true,
      idempotency_key: randomUUID(),
    },
  });
  expect(blocked.status()).toBe(409);
  expect((await blocked.json()).error).toContain("máximo");
  const customerState = await (await page.request.get("/api/state")).json();
  expect(
    customerState.purchase_usage.find(
      (u: { event_id: string }) => u.event_id === event,
    ),
  ).toMatchObject({ active: 0, reserved: 5 });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/purchase-limits-buyer-mobile.png",
    fullPage: true,
  });
});
