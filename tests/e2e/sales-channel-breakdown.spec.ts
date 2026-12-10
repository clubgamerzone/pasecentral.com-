import { test, expect, type Page } from "@playwright/test";
async function login(page: Page) {
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Administración demo", exact: true })
    .click();
  await expect(page.locator(".nav-foot")).toContainText("Administración demo");
}
test("fases y localidades muestran reparto online/taquilla en vista general, reportes y CSV", async ({
  page,
}) => {
  await login(page);
  const baseline = await (await page.request.get("/api/analytics")).json();
  const phase = {
    key: "phase-both",
    label: "Día de evento · ensayo",
    event: "Evento de ensayo",
    channel: "Online y taquilla",
    quantity: 5,
    online_quantity: 2,
    box_office_quantity: 3,
    active_tickets: 4,
    gross_cop: 50000,
    estimated_net_sales_cop: 45000,
  };
  await page.route("**/api/analytics?**", (route) =>
    route.request().url().includes("format=csv")
      ? route.continue()
      : route.fulfill({
          json: {
            ...baseline,
            summary: {
              ...baseline.summary,
              sold_tickets: 5,
              online_quantity: 2,
              box_office_quantity: 3,
            },
            phases: [phase],
            types: [{ ...phase, key: "type", label: "General · ensayo" }],
            global_phases: [phase],
            global_types: [
              { ...phase, key: "global-type", label: "General · ensayo" },
            ],
          },
        }),
  );
  for (const path of ["/admin", "/admin/reports"]) {
    await page.goto(path);
    const metric = page
      .locator(".analytics-metric")
      .filter({ has: page.getByText("Entradas vendidas", { exact: true }) });
    await expect(metric.locator(".sales-online")).toContainText("2");
    await expect(metric.locator(".sales-box-office")).toContainText("3");
    const phasePanel = page
      .locator("section")
      .filter({
        has: page.getByRole("heading", {
          name: "Ventas por fase",
          exact: true,
        }),
      })
      .last();
    const phaseChart = phasePanel.getByRole("figure", {
      name: "Gráfico: Ventas por fase",
      exact: true,
    });
    await expect(
      phaseChart.locator(".sales-channel-counts .sales-online"),
    ).toContainText("2");
    await expect(
      phaseChart.locator(".sales-channel-counts .sales-box-office"),
    ).toContainText("3");
    await expect(phaseChart.locator(".chart-bar-track > span")).toHaveCount(2);
    await phasePanel
      .getByText("Ver tabla de datos: Ventas por fase", { exact: true })
      .click();
    const table = phasePanel.getByRole("table");
    await expect(
      table.getByRole("columnheader", { name: "Online", exact: true }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Taquilla", exact: true }),
    ).toBeVisible();
    const cells = table.locator("tbody tr").getByRole("cell");
    await expect(cells.nth(3)).toHaveText("5");
    await expect(cells.nth(4)).toHaveText("2");
    await expect(cells.nth(5)).toHaveText("3");
    await expect(cells.nth(6)).toHaveText("4");
    await page.getByLabel("Consolidar nombres iguales entre eventos").check();
    await expect(
      phaseChart.locator(".sales-channel-counts .sales-online"),
    ).toContainText("2");
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await phaseChart.screenshot({
      path: `test-results/sales-channels-${path === "/admin" ? "overview" : "reports"}-mobile.png`,
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await phasePanel.screenshot({
      path: `test-results/sales-channels-${path === "/admin" ? "overview" : "reports"}-desktop.png`,
    });
  }
  for (const report of [
    "summary",
    "events",
    "years",
    "timeline",
    "phases",
    "global_phases",
    "types",
    "global_types",
    "channels",
    "operators",
    "categories",
  ]) {
    const response = await page.request.get(
      `/api/analytics?format=csv&report=${report}`,
    );
    expect(response.status()).toBe(200);
    const header = (await response.text()).split("\n")[0];
    expect(header).toContain('"Vendidas Online"');
    expect(header).toContain('"Vendidas Taquilla"');
  }
});
