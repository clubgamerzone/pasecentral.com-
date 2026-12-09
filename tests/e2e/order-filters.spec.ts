import { test, expect } from "@playwright/test";

test("combina filtros de ventas, conserva el alcance del evento y funciona en móvil", async ({
  page,
}) => {
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Administración demo", exact: true })
    .click();
  await expect(page.locator(".nav-foot")).toContainText("Administración demo");
  const base = await (await page.request.get("/api/state")).json();
  const [event, other] = base.events;
  const fixture = (
    n: number,
    buyer_name: string,
    channel: string,
    status: string,
    created_at: string,
    event_id = event.id,
    is_test = false,
  ) => ({
    id: `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    buyer_name,
    channel,
    status,
    created_at,
    event_id,
    is_test,
    total_cop: channel === "complimentary" ? 0 : 15000,
  });
  const orders = [
    fixture(1, "Filtro Previo", "web", "confirmed", "2026-12-07T04:59:59Z"),
    fixture(2, "Filtro Inicio", "web", "confirmed", "2026-12-07T05:00:00Z"),
    fixture(
      3,
      "Filtro Taquilla",
      "box_office",
      "confirmed",
      "2026-12-08T04:59:59Z",
    ),
    fixture(
      4,
      "Filtro Pendiente",
      "web",
      "pending_payment",
      "2026-12-08T05:00:00Z",
    ),
    fixture(
      5,
      "Filtro Cortesía",
      "complimentary",
      "confirmed",
      "2026-12-07T06:00:00Z",
      other.id,
    ),
    fixture(
      6,
      "Filtro Prueba",
      "web",
      "confirmed",
      "2026-12-07T08:00:00Z",
      event.id,
      true,
    ),
  ];
  // Read-only UI fixtures: no sales, payments or production data are created.
  await page.route("**/api/state", (route) =>
    route.fulfill({ json: { ...base, orders } }),
  );
  await page.goto("/admin/orders");
  const rows = page
    .getByRole("table")
    .filter({
      has: page.getByRole("columnheader", {
        name: "Orden / comprador",
        exact: true,
      }),
    })
    .locator("tbody tr");
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toContainText("Filtro Pendiente");
  await page.getByLabel("Ordenar por fecha").selectOption("oldest");
  await expect(rows.first()).toContainText("Filtro Previo");
  await page.getByLabel("Fecha de compra desde").fill("2026-12-07");
  await page.getByLabel("Fecha de compra hasta").fill("2026-12-07");
  await expect(rows).toHaveCount(3);
  await page.getByLabel("Canal de venta").selectOption("web");
  await page.getByLabel("Estado de la orden").selectOption("confirmed");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Filtro Inicio");
  await page
    .getByLabel("Buscar ventas por comprador, correo, orden, número o serial")
    .fill("no coincide");
  await expect(
    page.getByText("No hay ventas que coincidan con los filtros."),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Limpiar filtros", exact: true })
    .click();
  await expect(rows).toHaveCount(5);
  await page.getByLabel("Mostrar compras de prueba").check();
  await expect(rows).toHaveCount(6);
  await page
    .getByRole("button", { name: "Limpiar filtros", exact: true })
    .click();
  await page.getByLabel("Estado de la orden").selectOption("pending_payment");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Filtro Pendiente");
  await page
    .getByRole("button", { name: "Limpiar filtros", exact: true })
    .click();
  await page.getByLabel("Canal de venta").selectOption("complimentary");
  await expect(rows.first()).toContainText("Filtro Cortesía");
  await page
    .getByRole("button", { name: "Limpiar filtros", exact: true })
    .click();
  await page.goto(`/admin/events/${event.id}/orders`);
  await expect(rows).toHaveCount(4);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Canal de venta").selectOption("box_office");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Filtro Taquilla");
  await page.getByLabel("Fecha de compra desde").fill("2026-12-08");
  await page.getByLabel("Fecha de compra hasta").fill("2026-12-07");
  await expect(
    page.getByRole("alert").filter({ hasText: "La fecha desde" }),
  ).toBeVisible();
  await page.getByLabel("Fecha de compra desde").fill("2026-12-07");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: ".local/order-filters-mobile.png",
    fullPage: true,
  });
});
