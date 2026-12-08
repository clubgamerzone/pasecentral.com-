import { test, expect, type APIRequestContext } from "@playwright/test";
import { USERS } from "../../src/lib/seed";
const origin = "http://127.0.0.1:3100";
async function login(request: APIRequestContext, index: number) {
  expect(
    (
      await request.post("/api/auth", {
        headers: { origin },
        data: { action: "demo", id: USERS[index].id },
      })
    ).ok(),
  ).toBe(true);
}
async function command(
  request: APIRequestContext,
  data: Record<string, unknown>,
) {
  const res = await request.post("/api/commands", {
    headers: { origin },
    data,
  });
  const body = await res.json();
  expect(res.ok(), JSON.stringify(body)).toBe(true);
  return body;
}

test("assigns a gift for a nonexistent email straight to an existing customer's wallet without acceptance", async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  const customer = await browser.newContext();
  try {
    await login(page.request, 0);
    const before = await (await page.request.get("/api/state")).json();
    const event = before.events.find(
      (e: { slug: string }) => e.slug === "sesion-electronica-demo",
    );
    const type = before.types.find(
      (t: { event_id: string; name: string }) =>
        t.event_id === event.id && t.name === "General",
    );
    const wrongEmail = `unregistered-${Date.now()}@example.test`;
    const order = await command(page.request, {
      action: "reserve",
      event_id: event.id,
      items: [{ ticket_type_id: type.id, quantity: 1 }],
      buyer_name: "Venta ficticia para reasignar",
      buyer_email: USERS[0].email,
      is_gift: true,
      gift_email: wrongEmail,
      idempotency_key: crypto.randomUUID(),
    });
    await command(page.request, {
      action: "demo_payment",
      order_id: order.order_id,
    });
    await page.goto(`/admin/orders/${order.order_id}`);
    await expect(
      page.getByRole("heading", {
        name: "Intentos de pago Wompi",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("cell", { name: `DEMO-${order.order_id}`, exact: true }),
    ).toHaveCount(2);
    const assignment = page.getByRole("region", {
      name: "Asignación directa a cuenta existente",
    });
    await assignment
      .getByLabel("Usuario existente para asignación directa")
      .selectOption(USERS[4].id);
    await assignment
      .getByLabel("Motivo de la asignación directa")
      .fill("Compra existente verificada por administrador");
    await assignment.getByRole("checkbox").check();
    page.once("dialog", (d) => d.accept());
    await assignment
      .getByRole("button", {
        name: "Asignar entradas y enviar QR sin aceptación",
        exact: true,
      })
      .click();
    await expect(
      page.getByText(
        /Regalo asignado directamente a una cuenta existente · Compra existente verificada/,
      ),
    ).toBeVisible();
    const after = await (
      await page.request.get(`/api/admin/orders/${order.order_id}`)
    ).json();
    expect(after.tickets[0].owner_user_id).toBe(USERS[4].id);
    expect(after.tickets[0].owner_email).toBe(USERS[4].email);
    expect(after.tickets[0].pending_recipient_email).toBeNull();
    await expect(
      page.getByRole("columnheader", {
        name: "Cuenta titular actual",
        exact: true,
      }),
    ).toBeVisible();
    expect(after.transfers[0].status).toBe("cancelled");
    expect(after.payments).toHaveLength(1);
    expect(after.order.total_cop).toBe(45000);
    await page.goto("/admin/orders");
    await page
      .getByLabel(
        "Buscar ventas por comprador, correo, orden, número o serial",
        { exact: true },
      )
      .fill(USERS[4].email);
    await expect(
      page.getByText("Venta ficticia para reasignar", { exact: true }),
    ).toBeVisible();
    await login(customer.request, 4);
    const document = await customer.request.post("/api/tickets", {
      headers: { origin },
      data: { order_id: order.order_id, owner_only: true },
    });
    expect(document.ok()).toBe(true);
    expect((await document.json()).tickets).toHaveLength(1);
    const state = await (await customer.request.get("/api/state")).json();
    expect(
      state.transfers.some(
        (r: { status: string; recipient_email: string }) =>
          r.status === "pending" && r.recipient_email === USERS[4].email,
      ),
    ).toBe(false);
    const wallet = await customer.newPage();
    await wallet.goto("/account/tickets");
    await expect(
      wallet.getByRole("heading", { name: "Mis entradas", exact: true }),
    ).toBeVisible();
    await expect(
      wallet.getByRole("button", { name: "Aceptar entradas", exact: true }),
    ).toHaveCount(0);
  } finally {
    await customer.close();
  }
});
test("global admin manages a gift without owning it; regular accounts cannot use admin endpoints", async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  const buyerContext = await browser.newContext(),
    recipientContext = await browser.newContext();
  try {
    const buyer = buyerContext.request,
      recipient = recipientContext.request;
    await login(buyer, 4);
    const state = await (await buyer.get("/api/state")).json();
    const event =
      state.events.find(
        (e: { slug: string }) => e.slug === "noche-tropical-demo",
      ) || state.events[0];
    const type = state.types.find(
      (t: { event_id: string; name: string }) =>
        t.event_id === event.id && t.name === "General",
    );
    const order = await command(buyer, {
      action: "reserve",
      event_id: event.id,
      items: [{ ticket_type_id: type.id, quantity: 1 }],
      buyer_name: "Compra ficticia administrativa",
      buyer_email: USERS[4].email,
      is_gift: true,
      gift_email: USERS[2].email,
      idempotency_key: crypto.randomUUID(),
    });
    await command(buyer, { action: "demo_payment", order_id: order.order_id });
    expect(
      (await buyer.get(`/api/admin/orders/${order.order_id}`)).status(),
    ).toBe(403);
    await login(page.request, 0);
    await page.goto(`/admin/orders/${order.order_id}`);
    await expect(
      page.getByRole("heading", {
        name: "Administrar venta y entradas",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Transacciones de la orden" }),
    ).toContainText("Aprobado");
    const detail = await (
      await page.request.get(`/api/admin/orders/${order.order_id}`)
    ).json();
    const ticket = detail.tickets[0];
    expect(
      (
        await buyer.post(`/api/admin/tickets/${ticket.id}/qr`, {
          headers: { origin },
        })
      ).status(),
    ).toBe(403);
    await page
      .getByRole("button", {
        name: `Ver QR ${ticket.visible_number}`,
        exact: true,
      })
      .click();
    const dialog = page.getByRole("dialog", {
      name: `QR administrativo ${ticket.visible_number}`,
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Pendiente de aceptación");
    await page.getByRole("button", { name: "Cerrar QR", exact: true }).click();
    const gift = page.getByRole("article", {
      name: `Entrega a ${USERS[2].email}`,
    });
    await gift
      .getByLabel("Correo del destinatario", { exact: true })
      .fill(USERS[3].email);
    await gift
      .getByLabel("Motivo del cambio o reenvío")
      .fill("Destinatario ficticio corregido");
    page.once("dialog", (d) => d.accept());
    await gift
      .getByRole("button", { name: "Corregir destinatario", exact: true })
      .click();
    const corrected = page.getByRole("article", {
      name: `Entrega a ${USERS[3].email}`,
    });
    await expect(corrected).toBeVisible();
    const updated = await (
      await page.request.get(`/api/admin/orders/${order.order_id}`)
    ).json();
    const transfer = updated.transfers.find(
      (r: { status: string }) => r.status === "pending",
    );
    const denied = await buyer.post("/api/commands", {
      headers: { origin },
      data: {
        action: "admin_gift_cancel",
        transfer_id: transfer.id,
        reason: "Operación no permitida",
      },
    });
    expect(denied.status()).toBe(403);
    await login(recipient, 3);
    await command(recipient, {
      action: "profile_update",
      name: USERS[3].name,
      gender: "prefer_not_to_say",
      age_band: "25_34",
    });
    await command(recipient, {
      action: "transfer_resolve",
      transfer_id: transfer.id,
      accept: true,
      admission_age_confirmed: true,
    });
    await page
      .getByRole("button", { name: "Actualizar historial", exact: true })
      .click();
    const accepted = page.getByRole("article", {
      name: `Entrega a ${USERS[3].email}`,
    });
    await expect(
      accepted.getByRole("button", {
        name: "Renovar QR y reenviar",
        exact: true,
      }),
    ).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await accepted
      .getByLabel("Motivo del cambio o reenvío")
      .fill("Renovación ficticia solicitada");
    page.once("dialog", (d) => d.accept());
    await accepted
      .getByRole("button", { name: "Renovar QR y reenviar", exact: true })
      .click();
    await expect(
      page.getByText(
        /Correo de entrega reenviado por administrador global · Renovación ficticia solicitada/,
      ),
    ).toBeVisible();
    const renewed = await (
      await page.request.get(`/api/admin/orders/${order.order_id}`)
    ).json();
    expect(renewed.tickets[0].credential_version).toBeGreaterThan(
      updated.tickets[0].credential_version,
    );
    await expect(
      page.getByRole("heading", { name: "Entradas y titulares", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    ).toBe(true);
    await page.screenshot({
      path: ".local/admin-ticket-mobile.png",
      fullPage: true,
    });
  } finally {
    await buyerContext.close();
    await recipientContext.close();
  }
});
