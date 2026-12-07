import { test, expect } from "@playwright/test";
const event = "00000000-0000-4000-8000-000000000002",
  headers = { origin: "http://127.0.0.1:3100" };
test("selecciona preimpresas para activar o desactivar solo las marcadas en escritorio y móvil", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Administración demo", exact: true })
    .click();
  const state = await (await page.request.get("/api/state")).json();
  const type = state.types.find(
    (t: { event_id: string; name: string }) =>
      t.event_id === event && t.name === "General",
  );
  const phase = state.phases.find(
    (p: { ticket_type_id: string; channel: string }) =>
      p.ticket_type_id === type.id && p.channel === "box_office",
  );
  async function batch(name: string, quantity: number) {
    const response = await page.request.post("/api/commands", {
      headers,
      data: {
        action: "preprint_create",
        event_id: event,
        ticket_type_id: type.id,
        phase_id: phase.id,
        name,
        quantity,
        idempotency_key: crypto.randomUUID(),
      },
    });
    expect(response.ok()).toBe(true);
    return (await response.json()).batch_id;
  }
  const a = await batch("Selección A DEMO", 5),
    b = await batch("Selección B DEMO", 2);
  const inv = await (
    await page.request.get(`/api/preprints?event_id=${event}`)
  ).json();
  const at = inv.tickets.filter((t: { batch_id: string }) => t.batch_id === a),
    bt = inv.tickets.filter((t: { batch_id: string }) => t.batch_id === b);
  const checkbox = (number: string) =>
    page.getByRole("checkbox", {
      name: `Seleccionar boleta ${number}`,
      exact: true,
    });
  await page.goto(`/box-office/preprints?event=${event}`);
  await page
    .getByLabel("Filtrar boletas por lote", { exact: true })
    .selectOption(a);
  await checkbox(at[0].visible_number).check();
  await checkbox(at[2].visible_number).check();
  const toolbar = page.getByRole("group", {
    name: "Acciones sobre boletas seleccionadas",
  });
  await toolbar
    .getByRole("button", { name: "Activar seleccionadas (2)", exact: true })
    .click();
  let dialog = page.getByRole("dialog", {
    name: "Activar boletas seleccionadas",
    exact: true,
  });
  await expect(dialog).toContainText("2 boletas");
  await dialog.getByLabel("Medio del cobro").selectOption("transfer");
  await dialog
    .getByLabel("Referencia de la transferencia")
    .fill("PAGO-SELECCION-DEMO");
  await dialog
    .getByRole("checkbox", { name: /Verifiqué la transferencia/ })
    .check();
  await dialog
    .getByRole("checkbox", { name: /Confirmo el cobro total/ })
    .check();
  await dialog
    .getByRole("button", { name: "Confirmar cobro y activar", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(checkbox(at[0].visible_number)).toBeDisabled();
  await expect(checkbox(at[2].visible_number)).toBeDisabled();
  let after = await (
    await page.request.get(`/api/preprints?event_id=${event}&batch_id=${a}`)
  ).json();
  expect(
    after.tickets.filter((t: { status: string }) => t.status === "activated"),
  ).toHaveLength(2);
  expect(
    after.tickets.filter((t: { status: string }) => t.status === "stock"),
  ).toHaveLength(3);
  await page.setViewportSize({ width: 390, height: 844 });
  await checkbox(at[1].visible_number).check();
  await checkbox(at[3].visible_number).check();
  await toolbar
    .getByRole("button", { name: "Desactivar seleccionadas (2)", exact: true })
    .click();
  dialog = page.getByRole("dialog", {
    name: "Desactivar boletas seleccionadas",
    exact: true,
  });
  await dialog
    .getByLabel("Motivo de la desactivación")
    .fill("Papel de prueba seleccionado");
  await dialog.getByRole("checkbox", { name: /Entiendo que/ }).check();
  await dialog
    .getByRole("button", { name: "Desactivar definitivamente", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(checkbox(at[1].visible_number)).toBeDisabled();
  await expect(checkbox(at[3].visible_number)).toBeDisabled();
  await expect(checkbox(at[4].visible_number)).toBeEnabled();
  after = await (
    await page.request.get(`/api/preprints?event_id=${event}&batch_id=${a}`)
  ).json();
  expect(
    after.tickets.filter((t: { status: string }) => t.status === "blocked"),
  ).toHaveLength(2);
  expect(
    after.tickets.filter((t: { status: string }) => t.status === "stock"),
  ).toHaveLength(1);
  await page.getByLabel("Filtrar boletas por lote").selectOption("");
  await checkbox(at[4].visible_number).check();
  await checkbox(bt[0].visible_number).check();
  await expect(
    toolbar.getByRole("button", {
      name: "Activar seleccionadas (2)",
      exact: true,
    }),
  ).toBeDisabled();
  await expect(
    page.getByText(/La selección contiene varios lotes/),
  ).toBeVisible();
  await toolbar
    .getByRole("button", { name: "Limpiar selección", exact: true })
    .click();
  await expect(toolbar.getByRole("status")).toContainText("0 boletas");
  await page.getByLabel("Filtrar boletas por lote").selectOption(b);
  await toolbar
    .getByRole("button", {
      name: "Seleccionar pendientes visibles (2)",
      exact: true,
    })
    .click();
  await expect(toolbar.getByRole("status")).toContainText("2 boletas");
  await page
    .getByLabel("Buscar boleta por número o lote")
    .fill(bt[0].visible_number);
  await expect(toolbar.getByRole("status")).toContainText("0 boletas");
  await expect(
    page.getByRole("checkbox", { name: /Seleccionar boleta/ }),
  ).toHaveCount(1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({
    path: ".local/preprint-selection-mobile.png",
    fullPage: true,
  });
});
