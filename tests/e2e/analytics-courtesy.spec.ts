import { test, expect } from "@playwright/test";

test("muestra cortesías activadas por lote en dona, tabla y CSV sin dinero ficticio", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Administración demo", exact: true })
    .click();
  await expect(page.locator(".nav-foot")).toContainText("Administración demo");
  const state = await (await page.request.get("/api/state")).json();
  const eventId = "00000000-0000-4000-8000-000000000003";
  const type = state.types.find(
    (t: { event_id: string; name: string }) =>
      t.event_id === eventId && t.name === "General",
  );
  async function command(data: Record<string, unknown>) {
    const response = await page.request.post("/api/commands", {
      headers: { origin: "http://127.0.0.1:3100" },
      data,
    });
    expect(response.ok()).toBe(true);
    return response.json();
  }
  const before = await (
    await page.request.get(`/api/analytics?events=${eventId}`)
  ).json();
  const created = await command({
    action: "preprint_create",
    event_id: eventId,
    ticket_type_id: type.id,
    complimentary: true,
    name: "Cortesías gráfico DEMO",
    quantity: 3,
    idempotency_key: crypto.randomUUID(),
  });
  const inventory = await (
    await page.request.get(
      `/api/preprints?event_id=${eventId}&batch_id=${created.batch_id}`,
    )
  ).json();
  await command({
    action: "preprint_activate_selection",
    event_id: eventId,
    batch_id: created.batch_id,
    ticket_ids: inventory.tickets.map((t: { id: string }) => t.id),
    method: "complimentary",
    confirmed: true,
    idempotency_key: crypto.randomUUID(),
  });
  const afterCourtesy = await (
    await page.request.get(`/api/analytics?events=${eventId}`)
  ).json();
  expect(
    afterCourtesy.summary.complimentary_tickets -
      before.summary.complimentary_tickets,
  ).toBe(3);
  expect(afterCourtesy.summary.gross_cop).toBe(before.summary.gross_cop);
  expect(afterCourtesy.summary.approved_cop).toBe(before.summary.approved_cop);
  await command({
    action: "sell",
    event_id: eventId,
    items: [{ ticket_type_id: type.id, quantity: 2 }],
    method: "transfer",
    verified: true,
    reference: "FICTICIA-GRAFICO",
    idempotency_key: crypto.randomUUID(),
  });
  const report = await (
    await page.request.get(`/api/analytics?events=${eventId}`)
  ).json();
  await page.goto("/admin");
  await page
    .getByLabel("Evento para análisis", { exact: true })
    .selectOption(eventId);
  const chart = page.getByRole("figure", {
    name: "Distribución: Ventas por canal",
    exact: true,
  });
  const total = report.channels.reduce(
    (n: number, c: { total_tickets: number }) => n + c.total_tickets,
    0,
  );
  const courtesy = report.channels.find(
    (c: { key: string }) => c.key === "complimentary",
  );
  await expect(chart.locator(".donut-center strong")).toHaveText(String(total));
  const legend = chart.getByRole("button", { name: /Cortesías/ });
  await expect(legend.locator("b")).toContainText(
    String(courtesy.total_tickets),
  );
  await expect(legend.locator("small")).toHaveText(
    `${((courtesy.total_tickets / total) * 100).toFixed(1)}%`,
  );
  await page
    .getByText("Ver tabla de datos: Ventas por canal", { exact: true })
    .click();
  const section = page
    .locator("section")
    .filter({
      has: page.getByRole("heading", { name: "Ventas por canal", exact: true }),
    })
    .last();
  await expect(
    section.getByRole("columnheader", {
      name: "Entradas emitidas (histórico)",
      exact: true,
    }),
  ).toBeVisible();
  const csv = await (
    await page.request.get(
      `/api/analytics?events=${eventId}&format=csv&report=channels`,
    )
  ).text();
  const parse = (line: string) =>
    [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) =>
      m[1].replaceAll('""', '"'),
    );
  const lines = csv.split(/\r?\n/).map(parse),
    headers = lines[0],
    row = lines.find((r) => r[0] === "Cortesías")!;
  expect(row[headers.indexOf("Entradas emitidas histórico")]).toBe(
    String(courtesy.total_tickets),
  );
  expect(headers).not.toContain("Ventas brutas COP");
  expect(headers).toContain("Ventas netas estimadas COP");
  expect(row[headers.indexOf("Ventas netas estimadas COP")]).toBe("0");
  await page.setViewportSize({ width: 390, height: 844 });
  await section.locator("details").evaluate((el: HTMLDetailsElement) => {
    el.open = false;
  });
  await chart.screenshot({ path: ".local/courtesy-chart-mobile.png" });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.route("**/api/analytics?**", (route) =>
    route.fulfill({
      json: {
        ...report,
        channels: [{ ...courtesy, total_tickets: 3, complimentary: 3 }],
      },
    }),
  );
  await page.reload();
  await expect(chart.locator(".donut-center strong")).toHaveText("3");
  await expect(
    chart.getByRole("button", { name: /Cortesías/ }).locator("small"),
  ).toHaveText("100.0%");
});
