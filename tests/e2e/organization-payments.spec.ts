import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("administrador prepara comercio, confirma webhook, activa y pausa sin exponer llaves", async ({
  page,
}) => {
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Administración demo", exact: true })
    .click();
  await expect(page.locator(".nav-foot")).toContainText("Administración demo");
  const otherUrl =
    "/api/organizations/00000000-0000-4000-8000-000000000001/wompi";
  const otherResponse = await page.request.get(otherUrl);
  expect(otherResponse.ok()).toBe(true);
  const otherBefore = await otherResponse.json();
  const organizationName = `Comercio aislado ${randomUUID()}`;
  const created = await page.request.post("/api/commands", {
    headers: { origin: "http://127.0.0.1:3100" },
    data: { action: "organization_save", name: organizationName },
  });
  expect(created.ok()).toBe(true);
  const organizationId = (await created.json()).id;
  const merchantUrl = `/api/organizations/${organizationId}/wompi`;
  const merchant = page.getByRole("region", {
    name: organizationName,
    exact: true,
  });
  await page
    .getByRole("link", { name: "Pagos por organización", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Pagos por organización", exact: true }),
  ).toBeVisible();
  await merchant
    .getByText("Conectar Wompi de esta organización", { exact: true })
    .click();
  await merchant
    .getByLabel("Nombre del comercio", { exact: true })
    .fill("Comercio de ensayo");
  for (const [label, value] of [
    ["Llave pública", "pub_test_fixture_only"],
    ["Llave privada", "prv_test_fixture_only"],
    ["Secreto de integridad", "test_integrity_fixture_only"],
    ["Secreto de eventos", "test_events_fixture_only"],
  ])
    await merchant.getByLabel(label, { exact: true }).fill(value);
  page.once("dialog", (dialog) => dialog.accept());
  await merchant
    .getByRole("button", {
      name: "Guardar llaves y preparar webhook",
      exact: true,
    })
    .click();
  await expect(
    merchant.getByLabel("URL de eventos", { exact: true }),
  ).toHaveValue(/\/api\/webhooks\/wompi\/organizations\/[a-f0-9-]+$/);
  await expect(
    merchant.getByLabel("Llave privada", { exact: true }),
  ).toHaveValue("");
  const metadata = await (await page.request.get(merchantUrl)).json();
  expect(JSON.stringify(metadata)).not.toContain("prv_test");
  expect(metadata.mode).toBe("disabled");
  await merchant
    .getByRole("checkbox", {
      name: "Confirmé el comercio y guardé su webhook en Wompi",
    })
    .check();
  page.once("dialog", (dialog) => dialog.accept());
  await merchant
    .getByRole("button", { name: "Activar este comercio", exact: true })
    .click();
  await expect(
    merchant.getByText(
      "Sandbox · pagos de prueba · Activo: Comercio de ensayo",
      {
        exact: true,
      },
    ),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/organization-payments-mobile.png",
    fullPage: true,
  });
  page.once("dialog", (dialog) => dialog.accept());
  await merchant
    .getByRole("button", { name: "Pausar nuevas ventas online", exact: true })
    .click();
  await expect(
    merchant.getByText(
      /Sandbox · pagos de prueba · Nuevas ventas online deshabilitadas/,
    ),
  ).toBeVisible();
  expect(await (await page.request.get(otherUrl)).json()).toEqual(otherBefore);
});
