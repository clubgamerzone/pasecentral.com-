import { test, expect } from "@playwright/test";
import { resetDemoBuyer } from "./helpers/demo-roles";

const headers = { origin: "http://127.0.0.1:3100" };
test("Visual de datos: asignación, inicio directo, solo sus indicadores y perfil en celular", async ({
  page,
  request,
}) => {
  test.setTimeout(120000);
  await resetDemoBuyer(request);
  const snapshot = await (await request.get("/api/state")).json();
  const assigned = snapshot.events[0],
    other = snapshot.events[1];
  try {
    // Exercise the actual permissions editor rather than granting via fixture SQL.
    await page.goto("/login");
    await page
      .getByRole("button", { name: "Administración demo", exact: true })
      .click();
    await page.goto("/admin/users");
    await page
      .getByRole("button", {
        name: "Editar permisos de Comprador demo",
        exact: true,
      })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Editar usuario y permisos",
    });
    await dialog
      .getByRole("checkbox", {
        name: `Visual de datos — ${assigned.title}`,
        exact: true,
      })
      .check();
    await dialog
      .getByRole("button", { name: "Guardar usuario y permisos", exact: true })
      .click();
    await expect(dialog).not.toBeVisible();
    await expect(
      page
        .getByLabel("Rol de la invitación")
        .locator('option[value="data_viewer"]'),
    ).toHaveText("Visual de datos");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login?next=/checkout/unknown");
    await page
      .getByRole("button", { name: "Comprador demo", exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/admin\\?event=${assigned.id}$`));
    await expect(
      page.getByRole("heading", { name: assigned.title, exact: true }),
    ).toBeVisible();
    await expect(
      page
        .getByText("Visual de datos · Solo lectura.", { exact: false })
        .first(),
    ).toBeVisible();
    await page
      .getByText("Filtrar por evento, fechas y audiencia", { exact: true })
      .click();
    await expect(page.getByLabel("Evento para análisis")).toHaveValue(
      assigned.id,
    );
    await expect(
      page
        .getByLabel("Evento para análisis")
        .locator(`option[value="${other.id}"]`),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Crear evento", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByText("Últimas órdenes de tus eventos", { exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", {
        name: "Análisis de ventas y audiencia",
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.locator(".sidebar-navigation")).not.toBeVisible();
    const sidebarHeight = await page
      .locator(".sidebar")
      .evaluate((e) => e.getBoundingClientRect().height);
    expect(sidebarHeight).toBeLessThanOrEqual(80);
    await page.getByRole("button", { name: "Abrir menú", exact: true }).click();
    const nav = page.locator(".sidebar-navigation");
    await expect(nav.locator("nav a")).toHaveText([
      "Vista general",
      "Mi perfil",
    ]);
    await expect(
      page.getByRole("button", { name: "Cerrar sesión", exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Mi perfil", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Mi perfil", exact: true }),
    ).toBeVisible();
    await expect(nav).not.toBeVisible();
    await page.getByRole("button", { name: "Abrir menú", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(nav).not.toBeVisible();
    await expect(
      page.getByRole("button", { name: "Abrir menú", exact: true }),
    ).toBeFocused();

    const privateState = await (await page.request.get("/api/state")).json();
    expect(privateState.permissions.viewer_only).toBe(true);
    expect(privateState.orders).toEqual([]);
    expect(privateState.tickets).toEqual([]);
    expect(
      (await page.request.get(`/api/analytics?events=${other.id}`)).status(),
    ).toBe(403);
    expect(
      (
        await page.request.post("/api/commands", {
          headers,
          data: {
            action: "event_status",
            event_id: assigned.id,
            status: "cancelled",
          },
        })
      ).status(),
    ).toBe(403);
    for (const path of [
      "/admin/events/new",
      "/admin/users",
      "/box-office",
      "/access",
      "/account/tickets",
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(
        new RegExp(`/admin\\?event=${assigned.id}$`),
      );
    }
    await expect(page.locator("#analytics-indicators")).toBeVisible();
    for (const width of [390, 320, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width + 1);
      await page.screenshot({
        path: `test-results/data-viewer-${width}.png`,
        fullPage: true,
      });
    }
  } finally {
    await resetDemoBuyer(request);
  }
});

test("menú móvil compacto conserva todas las opciones del administrador y navegación de escritorio", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Administración demo", exact: true })
    .click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.locator(".sidebar-navigation")).not.toBeVisible();
  await page.getByRole("button", { name: "Abrir menú", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Equipo y usuarios", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Taquilla", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Mis eventos", exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/events$/);
  await expect(page.locator(".sidebar-navigation")).not.toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(
    page.getByRole("button", { name: "Abrir menú", exact: true }),
  ).not.toBeVisible();
  await expect(page.locator(".sidebar-navigation")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Vista general", exact: true }),
  ).toBeVisible();
});
