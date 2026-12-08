import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("admin marca prueba, la oculta de ventas y puede restaurarla sin perder la boleta", async ({
  page,
}) => {
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Administración demo", exact: true })
    .click();
  await expect(page.locator(".nav-foot")).toContainText("Administración demo");
  const state = await (await page.request.get("/api/state")).json();
  const eventId = "00000000-0000-4000-8000-000000000002";
  const type = state.types.find(
    (t: { event_id: string; name: string }) =>
      t.event_id === eventId && t.name === "General",
  );
  const headers = { origin: "http://127.0.0.1:3100" };
  const reserved = await page.request.post("/api/commands", {
    headers,
    data: {
      action: "reserve",
      event_id: eventId,
      items: [{ ticket_type_id: type.id, quantity: 1 }],
      buyer_name: "Ensayo",
      buyer_email: state.actor.email,
      admission_age_confirmed: true,
      idempotency_key: randomUUID(),
    },
  });
  expect(reserved.ok()).toBe(true);
  const result = await reserved.json();
  expect(
    (
      await page.request.post("/api/commands", {
        headers,
        data: { action: "demo_payment", order_id: result.order_id },
      })
    ).ok(),
  ).toBe(true);
  await page.goto(`/admin/events/${eventId}/orders`);
  const issued = (
    await (await page.request.get("/api/state")).json()
  ).tickets.find((t: { order_id: string }) => t.order_id === result.order_id);
  const managerSearch = page.getByRole("searchbox", {
    name: "Buscar una orden para gestionar",
    exact: true,
  });
  const pick = page.getByRole("button", {
    name: `Seleccionar orden ${result.order_id.slice(0, 8)} de Ensayo`,
    exact: true,
  });
  await expect(
    page.getByRole("combobox", { name: "Orden", exact: true }),
  ).toHaveCount(0);
  await managerSearch.fill("sin-coincidencia-ficticia");
  await expect(
    page.getByText(
      "No hay órdenes que coincidan. Revisa el dato o limpia los filtros de ventas.",
    ),
  ).toBeVisible();
  for (const query of [
    "Ensayo",
    state.actor.email,
    result.order_id,
    issued.visible_number,
    issued.security_serial,
  ]) {
    await managerSearch.fill(query);
    await expect(pick).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page
    .getByRole("region", { name: "Búsqueda de órdenes", exact: true })
    .screenshot({ path: ".local/order-picker-mobile.png" });
  await pick.click();
  await expect(managerSearch).toHaveValue("");
  await expect(
    page.getByRole("region", { name: "Orden seleccionada" }),
  ).toContainText(result.order_id);
  await page.getByLabel("Importe devuelto COP").fill("100");
  await managerSearch.fill(result.order_id);
  await expect(page.getByLabel("Importe devuelto COP")).toHaveCount(0);
  await pick.click();
  await expect(page.getByLabel("Importe devuelto COP")).toHaveValue("");
  page.once("dialog", (dialog) => dialog.accept("Ensayo del administrador"));
  await page
    .getByRole("button", { name: "Marcar compra como prueba", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Orden seleccionada" }),
  ).toHaveCount(0);
  await page
    .getByRole("checkbox", { name: "Mostrar compras de prueba", exact: true })
    .check();
  await expect(
    page.getByText("Compra de prueba", { exact: true }),
  ).toBeVisible();
  await managerSearch.fill(result.order_id);
  await pick.click();
  await expect(
    page.getByRole("link", { name: "Ver impresión", exact: true }),
  ).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept("Restaurar ensayo"));
  await page
    .getByRole("button", {
      name: "Restaurar como venta comercial",
      exact: true,
    })
    .click();
  await expect(page.getByText("Compra de prueba", { exact: true })).toHaveCount(
    0,
  );
  const after = await (await page.request.get("/api/state")).json();
  expect(
    after.tickets.filter(
      (t: { order_id: string }) => t.order_id === result.order_id,
    ),
  ).toHaveLength(1);
});
