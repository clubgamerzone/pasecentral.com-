import { test, expect } from "@playwright/test";

test("bruto Wompi, neto, precios y canales se presentan en ambos paneles y CSV", async ({
  page,
}) => {
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Administración demo", exact: true })
    .click();
  await expect(page.locator(".nav-foot")).toContainText("Administración demo");
  const baseline = await (await page.request.get("/api/analytics")).json();
  const wompi = [
    { label: "Preventa", price: 10000, quantity: 2, gross: 20000, fee: 1464 },
    {
      label: "Preventa fase 2",
      price: 15000,
      quantity: 1,
      gross: 15000,
      fee: 1306,
    },
    {
      label: "Día de evento",
      price: 20000,
      quantity: 1,
      gross: 20000,
      fee: 1464,
    },
  ].map((r) => ({
    key: r.label,
    label: r.label,
    event: "Evento de ensayo",
    channel: "Online",
    quantity: r.quantity,
    unit_price_min_cop: r.price,
    unit_price_max_cop: r.price,
    gross_cop: r.gross,
    estimated_fee_cop: r.fee,
    estimated_net_cop: r.gross - r.fee,
  }));
  const phase = {
    key: "phase",
    label: "Día de evento",
    event: "Evento de ensayo",
    channel: "Online y taquilla",
    quantity: 3,
    online_quantity: 1,
    box_office_quantity: 2,
    active_tickets: 3,
    unit_price_min_cop: 20000,
    unit_price_max_cop: 20000,
    gross_cop: 60000,
    estimated_net_sales_cop: 58536,
  };
  const split = [
    {
      ...phase,
      key: "online",
      channel: "Online",
      quantity: 1,
      online_quantity: 1,
      box_office_quantity: 0,
      gross_cop: 20000,
      estimated_net_sales_cop: 18536,
    },
    {
      ...phase,
      key: "physical",
      channel: "Taquilla",
      quantity: 2,
      online_quantity: 0,
      box_office_quantity: 2,
      gross_cop: 40000,
      estimated_net_sales_cop: 40000,
    },
  ];
  await page.route("**/api/analytics?**", (route) =>
    route.request().url().includes("format=csv")
      ? route.continue()
      : route.fulfill({
          json: {
            ...baseline,
            summary: {
              ...baseline.summary,
              wompi_approved_cop: 55000,
              wompi_estimated_net_cop: 50766,
              wompi_paid_tickets: 4,
              wompi_unassigned_cop: 0,
            },
            phases: [phase],
            phase_channels: split,
            wompi_phases: wompi,
            payments: [
              {
                key: "checkout",
                label: "Online Wompi",
                payments: 3,
                amount_cop: 55000,
                estimated_net_cop: 50766,
              },
            ],
            rejections: [
              { key: "accepted", count: 5 },
              { key: "not_activated", count: 1 },
            ],
          },
        }),
  );
  for (const url of ["/admin", "/admin/reports"]) {
    await page.goto(url);
    const card = page
      .locator(".analytics-metric")
      .filter({ hasText: "Cobros brutos Wompi" });
    await expect(card.locator("strong")).toContainText("55.000");
    await expect(card).toContainText("50.766");
    await expect(card).toContainText("4 boletas pagadas con Wompi");
    const panel = page
      .locator("section.panel")
      .filter({
        has: page.getByRole("heading", {
          name: "Ventas por fase y canal",
          exact: true,
        }),
      });
    await panel
      .getByText("Ver tabla de datos: Ventas por fase y canal", { exact: true })
      .click();
    const online = panel
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: "Online", exact: true }) });
    const physical = panel
      .getByRole("row")
      .filter({
        has: page.getByRole("cell", { name: "Taquilla", exact: true }),
      });
    await expect(online).toContainText("18.536");
    await expect(online).toContainText("20.000");
    await expect(physical).toContainText("40.000");
    await expect(
      panel.getByRole("columnheader", {
        name: "Precio individual",
        exact: true,
      }),
    ).toBeVisible();
    const wompiPanel = page
      .locator("section.panel")
      .filter({
        has: page.getByRole("heading", {
          name: "Boletas pagadas con Wompi por fase",
          exact: true,
        }),
      });
    await wompiPanel
      .getByText("Ver tabla de datos: Boletas pagadas con Wompi por fase", {
        exact: true,
      })
      .click();
    await expect(wompiPanel.locator("tbody tr")).toHaveCount(3);
    await expect(
      wompiPanel.getByRole("row").filter({ hasText: "Preventa fase 2" }),
    ).toContainText("13.694");
    const access = page
      .locator("section.panel")
      .filter({
        has: page.getByRole("heading", {
          name: "Lecturas de acceso en el período",
          exact: true,
        }),
      });
    await expect(access).not.toContainText("Asistencia posterior");
    await expect(access).not.toContainText("not_activated");
    await expect(access).toContainText("Sin activar");
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await wompiPanel.screenshot({
      path: `test-results/wompi-phase-${url === "/admin" ? "overview" : "reports"}-mobile.png`,
    });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await wompiPanel.screenshot({
      path: `test-results/wompi-phase-${url === "/admin" ? "overview" : "reports"}-desktop.png`,
    });
  }
  for (const report of [
    "phases",
    "phase_channels",
    "type_channels",
    "global_phase_channels",
    "global_type_channels",
    "wompi_phases",
    "payments",
  ]) {
    const r = await page.request.get(
      `/api/analytics?format=csv&report=${report}`,
    );
    expect(r.status()).toBe(200);
    const header = (await r.text()).split("\n")[0];
    expect(header).toMatch(/bruto/);
    if (report !== "payments") expect(header).toContain("Precio individual");
  }
});
