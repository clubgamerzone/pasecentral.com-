import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("puesto explica su modo, permite configurar y conserva impresión manual con resultado explícito", async ({
  page,
}) => {
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Administración demo", exact: true })
    .click();
  await expect(page.locator(".nav-foot")).toContainText("Administración demo");
  const state = await (await page.request.get("/api/state")).json();
  const type = state.types.find(
    (t: { event_id: string; name: string }) =>
      t.event_id === "00000000-0000-4000-8000-000000000002" &&
      t.name === "General",
  );
  const headers = { origin: "http://127.0.0.1:3100" };
  const reserved = await page.request.post("/api/commands", {
    headers,
    data: {
      action: "reserve",
      event_id: type.event_id,
      items: [{ ticket_type_id: type.id, quantity: 1 }],
      buyer_name: "Persona de ensayo",
      buyer_email: state.actor.email,
      admission_age_confirmed: true,
      idempotency_key: randomUUID(),
    },
  });
  expect(reserved.ok()).toBe(true);
  const { order_id } = await reserved.json();
  expect(
    (
      await page.request.post("/api/commands", {
        headers,
        data: { action: "demo_payment", order_id },
      })
    ).ok(),
  ).toBe(true);
  await page.goto(`/tickets/${order_id}`);
  await expect(
    page.getByRole("region", { name: "Impresora de este puesto", exact: true }),
  ).toContainText("Modo navegador");
  await page
    .getByRole("button", { name: "Configurar impresora", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Configurar impresora de taquilla",
    exact: true,
  });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("activación inicial");
  await expect(
    dialog.getByRole("button", { name: "Conectar impresora", exact: true }),
  ).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
  await dialog.screenshot({ path: "test-results/printer-setup-mobile.png" });
  await dialog
    .getByRole("button", { name: "Usar diálogo del navegador", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await page.evaluate(() => {
    window.print = () => {
      document.body.dataset.printCalled = "yes";
    };
  });
  await page
    .getByRole("button", { name: "Imprimir seleccionadas (1)", exact: true })
    .click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-print-called",
    "yes",
  );
  await expect(
    page.getByRole("heading", {
      name: "¿Qué ocurrió con la impresión?",
      exact: true,
    }),
  ).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "No se imprimió / cancelé", exact: true })
    .click();
  await expect(
    page.getByRole("button", {
      name: "Imprimir seleccionadas (1)",
      exact: true,
    }),
  ).toBeEnabled();
  await page.reload();
  await expect(
    page.getByRole("region", { name: "Impresora de este puesto", exact: true }),
  ).toContainText("Modo navegador");
});
