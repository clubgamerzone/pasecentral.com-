import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

// Real SDK/UI with simulated transport only. Never connects to a physical printer.
test("QZ recupera429, conserva envío parcial y permite verificar cada boleta sin repetirla", async ({
  page,
}) => {
  test.setTimeout(150000);
  const headers = { origin: "http://127.0.0.1:3100" };
  let printCalls = 0,
    signatureCalls = 0;
  const recorded: { action: string; job_ids?: string[]; status?: string }[] =
    [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/commands")) recorded.push(r.postDataJSON());
  });
  await page.routeWebSocket(/wss?:\/\/[^/]+:818[12]/, (socket) => {
    socket.onMessage((raw) => {
      if (raw.toString() === "ping") return;
      const message = JSON.parse(raw.toString());
      const result =
        message.call === "getVersion"
          ? "2.3.0"
          : message.call === "printers.find"
            ? "Impresora DEMO simulada"
            : null;
      if (message.call === "print" && ++printCalls === 2)
        socket.send(
          JSON.stringify({
            uid: message.uid,
            error: "Respuesta de impresora interrumpida DEMO",
          }),
        );
      else socket.send(JSON.stringify({ uid: message.uid, result }));
    });
  });
  await page.route("**/api/printing/certificate", (r) =>
    r.fulfill({
      status: 200,
      body: "CERTIFICADO FICTICIO, TRANSPORTE SIMULADO",
    }),
  );
  await page.route("**/api/printing/sign", async (route) => {
    signatureCalls++;
    await route.fulfill(
      signatureCalls === 1
        ? {
            status: 429,
            headers: { "Retry-After": "60" },
            json: { error: "Límite DEMO" },
          }
        : { json: { signature: "FIRMA-FICTICIA" } },
    );
  });
  await page.goto("/login");
  await page
    .getByRole("button", { name: "Administración demo", exact: true })
    .click();
  await expect(page).toHaveURL(/\/admin$/);
  const state = await (await page.request.get("/api/state")).json();
  const eventId = "00000000-0000-4000-8000-000000000002";
  const type = state.types.find(
    (t: { event_id: string; name: string }) =>
      t.event_id === eventId && t.name === "General",
  );
  const phase = state.phases.find(
    (p: { ticket_type_id: string; channel: string }) =>
      p.ticket_type_id === type.id && p.channel === "box_office",
  );
  const response = await page.request.post("/api/commands", {
    headers,
    data: {
      action: "preprint_create",
      event_id: eventId,
      ticket_type_id: type.id,
      phase_id: phase.id,
      name: "Cola QZ DEMO",
      quantity: 3,
      idempotency_key: randomUUID(),
    },
  });
  expect(response.ok()).toBe(true);
  const batch = await response.json();
  await page.goto(`/box-office/preprints/${batch.batch_id}`);
  await expect(page.locator(".ticket")).toHaveCount(3);
  await page.clock.install();
  const limited = page.waitForResponse(
    (r) => r.url().endsWith("/api/printing/sign") && r.status() === 429,
  );
  await page
    .getByRole("button", { name: "Impresión STARPOS · QZ Tray", exact: true })
    .click();
  await limited;
  await expect(
    page.getByRole("status").filter({ hasText: "Enviadas a QZ Tray" }),
  ).toBeVisible();
  await page.clock.runFor(62000);
  for (let i = 0; i < 100 && printCalls < 2; i++) {
    await page.clock.runFor(1500);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Enviadas: 1; envío incierto: 1" }),
  ).toBeVisible();
  expect(printCalls).toBe(2);
  const review = page.getByRole("group", {
    name: /Selecciona las boletas cuyo resultado/,
  });
  const boxes = review.getByRole("checkbox");
  await expect(boxes).toHaveCount(2);
  await boxes.nth(1).uncheck();
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Papel impreso y verificado", exact: true })
    .click();
  await expect(boxes).toHaveCount(1);
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "No se imprimió / cancelé", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "¿Qué ocurrió con la impresión?",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: "Imprimir seleccionadas (2)",
      exact: true,
    }),
  ).toBeEnabled();
  expect(printCalls).toBe(2); // No retry of any potentially printed command.
  const results = recorded.filter((r) => r.action === "preprint_print_results");
  expect(
    results
      .filter((r) => r.status === "submitted")
      .every((r) => r.job_ids?.length === 1),
  ).toBe(true);
  expect(results.filter((r) => r.status === "confirmed")).toHaveLength(1);
  const inventory = await (
    await page.request.get(
      `/api/preprints?event_id=${eventId}&batch_id=${batch.batch_id}`,
    )
  ).json();
  expect(
    inventory.batches.find((b: { id: string }) => b.id === batch.batch_id)
      .stock,
  ).toBe(3);
});
