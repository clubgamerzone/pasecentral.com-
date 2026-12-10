import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
const headers = { origin: "http://127.0.0.1:3100" };
async function login(page: Page, name: string) {
  await page.goto("/login");
  await page.getByRole("button", { name, exact: true }).click();
  await expect(page.locator(".nav-foot")).toContainText(name);
}
test("solo propietario revisa, cancela o reinicia su evento aislado con respaldo cifrado", async ({
  page,
}) => {
  await login(page, "Administración demo");
  const state = await (await page.request.get("/api/state")).json();
  const starts = new Date(Date.now() - 3600000).toISOString();
  const create = await page.request.post("/api/commands", {
    headers,
    data: {
      action: "create_event",
      organization_id: "00000000-0000-4000-8000-000000000001",
      title: "Mantenimiento privado DEMO",
      slug: `maintenance-${randomUUID()}`,
      description: "Ensayo aislado",
      venue_name: "Ensayo",
      address: "Ensayo",
      starts_at: starts,
      ends_at: null,
      admission_starts_at: starts,
      admission_ends_at: null,
      capacity: 100,
    },
  });
  expect(create.ok()).toBe(true);
  const event = (await create.json()).event_id;
  const type = await page.request.post("/api/commands", {
    headers,
    data: {
      action: "add_type",
      event_id: event,
      name: "General",
      capacity: 100,
    },
  });
  expect(type.ok()).toBe(true);
  const latest = await (await page.request.get("/api/state")).json();
  const t = latest.types.find(
    (t: { event_id: string }) => t.event_id === event,
  );
  expect(
    (
      await page.request.post("/api/commands", {
        headers,
        data: {
          action: "add_phase",
          event_id: event,
          ticket_type_id: t.id,
          name: "Ensayo",
          channel: "both",
          price_cop: 10000,
          starts_at: starts,
          ends_at: null,
        },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await page.request.post("/api/commands", {
        headers,
        data: { action: "event_status", event_id: event, status: "published" },
      })
    ).ok(),
  ).toBe(true);
  expect(
    (
      await page.request.post("/api/commands", {
        headers,
        data: {
          action: "sell",
          event_id: event,
          items: [{ ticket_type_id: t.id, quantity: 1 }],
          method: "transfer",
          verified: true,
          reference: "ENSAYO",
          idempotency_key: randomUUID(),
        },
      })
    ).ok(),
  ).toBe(true);
  await page.goto("/admin/maintenance");
  // Two entries of a separate order can be managed individually without resetting this event.
  const selectedSale = await page.request.post("/api/commands", {
    headers,
    data: {
      action: "sell",
      event_id: event,
      items: [{ ticket_type_id: t.id, quantity: 2 }],
      method: "transfer",
      verified: true,
      reference: "ENSAYO INDIVIDUAL",
      idempotency_key: randomUUID(),
    },
  });
  expect(selectedSale.ok()).toBe(true);
  const selectedOrder = (await selectedSale.json()).order_id;
  await page
    .getByLabel("Evento para ventas y boletas individuales")
    .selectOption(event);
  const selection = await (
    await page.request.get(
      `/api/owner/maintenance?event=${event}&q=${selectedOrder}`,
    )
  ).json();
  const selectedTicket = selection.tickets[0];
  await page
    .getByLabel("Buscar por comprador, correo, venta, número o serial")
    .fill(selectedOrder);
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Ventas (1)", exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/maintenance-individual-mobile.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  async function finishIndividual(phrase: string) {
    const d = page.getByRole("dialog");
    await d
      .getByLabel("Motivo obligatorio")
      .fill("Ensayo de selección individual");
    await d.getByLabel("Frase de confirmación").fill(phrase);
    await d.getByRole("checkbox").check();
    await d
      .getByRole("button", { name: "Confirmar acción", exact: true })
      .click();
    await expect(d).not.toBeVisible();
  }
  await page
    .getByRole("button", {
      name: `Anular boleta ${selectedTicket.visible_number}`,
      exact: true,
    })
    .click();
  await finishIndividual(`ANULAR BOLETA ${selectedTicket.visible_number}`);
  await expect(
    page.getByRole("button", {
      name: `Anular boleta ${selectedTicket.visible_number}`,
      exact: true,
    }),
  ).toBeDisabled();
  await page
    .getByRole("button", {
      name: `Borrar boleta ${selectedTicket.visible_number}`,
      exact: true,
    })
    .click();
  await finishIndividual(`BORRAR BOLETA ${selectedTicket.visible_number}`);
  await expect(
    page.getByRole("button", {
      name: `Borrar boleta ${selectedTicket.visible_number}`,
      exact: true,
    }),
  ).toHaveCount(0);
  const stillThere = await (
    await page.request.get(
      `/api/owner/maintenance?event=${event}&q=${selectedOrder}`,
    )
  ).json();
  expect(stillThere.orders).toHaveLength(1);
  expect(stillThere.tickets).toHaveLength(1);
  expect(stillThere.orders[0].total_cop).toBe(20000);
  await page
    .getByRole("button", {
      name: `Revisar borrado de venta ${selectedOrder}`,
      exact: true,
    })
    .click();
  await finishIndividual(`BORRAR VENTA ${selectedOrder}`);
  await expect(
    page.getByRole("heading", { name: "Ventas (0)", exact: true }),
  ).toBeVisible();
  const afterDeletion = await (await page.request.get("/api/state")).json();
  expect(
    afterDeletion.audit.some(
      (row: { action: string; entity_id: string }) =>
        row.action === "owner_delete_order" && row.entity_id === selectedOrder,
    ),
  ).toBe(true);
  await page.goto("/admin/reports");
  const auditPanel = page.locator("section.panel").filter({
    has: page.getByRole("heading", {
      name: "Auditoría de operaciones",
      exact: true,
    }),
  });
  await expect(
    auditPanel
      .getByRole("row")
      .filter({ hasText: selectedOrder.slice(0, 8) })
      .filter({ has: page.getByText("owner_delete_order", { exact: true }) }),
  ).toContainText("Venta individual eliminada");
  await page.goto("/admin/maintenance");
  await page.getByLabel("Evento para mantenimiento").selectOption(event);
  await page.getByLabel("Acción del evento").selectOption("reset_event");
  await page
    .getByRole("button", { name: "Revisar acción del evento", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Reiniciar ventas y boletas a cero" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Confirmar acción", exact: true }),
  ).toBeDisabled();
  await dialog
    .getByRole("button", { name: "Volver sin cambios", exact: true })
    .click();
  const before = await (await page.request.get("/api/state")).json();
  expect(
    before.orders.filter((o: { event_id: string }) => o.event_id === event),
  ).toHaveLength(1);
  await page
    .getByRole("button", { name: "Revisar acción del evento", exact: true })
    .click();
  const target = before.events.find((e: { id: string }) => e.id === event);
  await dialog
    .getByLabel("Motivo obligatorio")
    .fill("Limpiar ensayo de mantenimiento");
  await dialog
    .getByLabel("Frase de confirmación")
    .fill(`REINICIAR ${target.slug}`);
  await dialog.getByRole("checkbox").check();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/maintenance-confirm-mobile.png",
  });
  await dialog
    .getByRole("button", { name: "Confirmar acción", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Operación completada" }),
  ).toContainText("Operación completada");
  const after = await (await page.request.get("/api/state")).json();
  expect(
    after.orders.filter((o: { event_id: string }) => o.event_id === event),
  ).toHaveLength(0);
  expect(after.events.some((e: { id: string }) => e.id === event)).toBe(true);
  expect(after.people).toEqual(before.people);
  const download = page.waitForEvent("download");
  await page
    .getByRole("row")
    .filter({ hasText: "Reiniciar ventas y boletas a cero" })
    .getByRole("link", { name: "Descargar cifrado", exact: true })
    .click();
  expect((await download).suggestedFilename()).toMatch(/\.enc$/);
  // A different global administrator is still not the platform owner.
  expect(
    (
      await page.request.post("/api/commands", {
        headers,
        data: {
          action: "team_update",
          user_id: "00000000-0000-4000-8000-000000000012",
          platform_admin: true,
          assignments: [],
        },
      })
    ).ok(),
  ).toBe(true);
  try {
    await login(page, "Organización demo");
    expect((await page.request.get("/api/owner/maintenance")).status()).toBe(
      403,
    );
    expect(
      (
        await page.request.post("/api/owner/maintenance", {
          headers,
          data: {
            action: "preview",
            operation: "reset_event",
            target_id: event,
          },
        })
      ).status(),
    ).toBe(403);
    await expect(
      page.getByRole("link", { name: "Mantenimiento", exact: true }),
    ).toHaveCount(0);
  } finally {
    await login(page, "Administración demo");
    expect(
      (
        await page.request.post("/api/commands", {
          headers,
          data: {
            action: "team_update",
            user_id: "00000000-0000-4000-8000-000000000012",
            platform_admin: false,
            assignments: [],
          },
        })
      ).ok(),
    ).toBe(true);
  }
  void state;
});
