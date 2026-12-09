import { test, expect } from "@playwright/test";

test("crea lote de cortesía en móvil y activa una selección sin cobro ni caja", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Administración demo", exact: true })
    .click();
  await page.goto("/box-office/preprints");
  // A completed fixture from another spec must not become this sale's target.
  const eventId = "00000000-0000-4000-8000-000000000002";
  await page
    .getByLabel("Evento del inventario", { exact: true })
    .selectOption(eventId);
  await page.getByLabel("Lote de cortesía (sin cobro)").check();
  await page
    .getByLabel("Nombre del lote", { exact: true })
    .fill("Cortesías DEMO selección");
  await page.getByLabel("Cantidad de boletas por preparar").fill("3");
  const state = await (await page.request.get("/api/state")).json();
  const type = state.types.find(
    (t: { event_id: string; name: string }) =>
      t.event_id === eventId && t.name === "General",
  );
  await page.getByLabel("Localidad del lote").selectOption(type.id);
  await expect(page.getByLabel("Precio que se imprimirá")).toHaveCount(0);
  await page.getByRole("button", { name: "Crear lote y ver boletas" }).click();
  await expect(page).toHaveURL(/\/box-office\/preprints\/[a-f0-9-]+/);
  await expect(page.getByAltText(/^Control y QR de /).first()).toBeVisible();
  const batchId = page.url().split("/").at(-1)!;
  await page.screenshot({ path: ".local/courtesy-mobile.png", fullPage: true });
  await page.goto("/box-office/preprints");
  await page
    .getByLabel("Evento del inventario", { exact: true })
    .selectOption(eventId);
  await page
    .getByLabel("Filtrar boletas por lote", { exact: true })
    .selectOption(batchId);
  const boxes = page.getByRole("checkbox", { name: /Seleccionar boleta/ });
  await expect(boxes).toHaveCount(3);
  await boxes.nth(0).check();
  await boxes.nth(2).check();
  await page
    .getByRole("button", { name: "Activar seleccionadas (2)", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Activar boletas seleccionadas",
  });
  await expect(dialog).toContainText("sin cobro");
  await expect(dialog.getByLabel("Medio del cobro")).toHaveCount(0);
  await dialog
    .getByRole("checkbox", { name: /Confirmo la entrega sin cobro/ })
    .check();
  await dialog
    .getByRole("button", { name: "Activar cortesías sin cobro", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(boxes.nth(0)).toBeDisabled();
  await expect(boxes.nth(1)).toBeEnabled();
  await expect(boxes.nth(2)).toBeDisabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
});
