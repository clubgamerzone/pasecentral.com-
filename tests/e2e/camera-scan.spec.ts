import {
  test,
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { randomUUID } from "node:crypto";
import QRCode from "qrcode";
import { resetDemoBuyer } from "./helpers/demo-roles";
const origin = "http://127.0.0.1:3100",
  headers = { origin };
const admin = "00000000-0000-4000-8000-000000000011",
  box = "00000000-0000-4000-8000-000000000013",
  access = "00000000-0000-4000-8000-000000000014";
type CameraState = {
  calls: number;
  stopped: number;
  denied: boolean;
  pending: boolean;
  image: string;
  constraints?: MediaStreamConstraints;
  grant?: () => void;
};
type CameraWindow = Window & { cameraTest: CameraState };
async function login(context: BrowserContext, id: string) {
  expect(
    (
      await context.request.post("/api/auth", {
        headers,
        data: { action: "demo", id },
      })
    ).ok(),
  ).toBe(true);
}
async function fixture(context: BrowserContext) {
  await login(context, admin);
  const state = await (await context.request.get("/api/state")).json();
  async function command(data: Record<string, unknown>) {
    const response = await context.request.post("/api/commands", {
      headers,
      data,
    });
    const body = await response.json();
    expect(response.ok(), body.error).toBe(true);
    return body;
  }
  const now = Date.now();
  const event = await command({
    action: "create_event",
    organization_id: state.organizations[0].id,
    title: "Cámara ficticia DEMO",
    slug: `camera-${randomUUID()}`,
    description: "Ensayo de cámara",
    venue_name: "Recinto DEMO",
    address: "Dirección DEMO",
    starts_at: new Date(now).toISOString(),
    ends_at: new Date(now + 86400000).toISOString(),
    admission_starts_at: new Date(now - 3600000).toISOString(),
    admission_ends_at: new Date(now + 86400000).toISOString(),
    capacity: 10,
    minimum_age: 0,
  });
  const type = await command({
    action: "add_type",
    event_id: event.event_id,
    name: "General",
    capacity: 10,
  });
  await command({
    action: "add_phase",
    event_id: event.event_id,
    ticket_type_id: type.ticket_type_id,
    name: "Prueba cámara",
    channel: "both",
    price_cop: 1000,
    starts_at: new Date(now - 86400000).toISOString(),
    ends_at: null,
  });
  await command({
    action: "event_status",
    event_id: event.event_id,
    status: "published",
  });
  for (const [user_id, role] of [
    [box, "box_office"],
    [access, "access_staff"],
  ])
    await command({
      action: "staff",
      event_id: event.event_id,
      user_id,
      role,
      active: true,
    });
  const ready = await (await context.request.get("/api/state")).json(),
    phase = ready.phases.find(
      (p: { ticket_type_id: string }) =>
        p.ticket_type_id === type.ticket_type_id,
    );
  const batch = await command({
    action: "preprint_create",
    event_id: event.event_id,
    ticket_type_id: type.ticket_type_id,
    phase_id: phase.id,
    name: "Cámara DEMO",
    quantity: 2,
    assigned_to: box,
    idempotency_key: randomUUID(),
  });
  const doc = await (
    await context.request.post("/api/preprints", {
      headers,
      data: { batch_id: batch.batch_id, after_sequence: 0, limit: 5 },
    })
  ).json();
  return {
    papers: doc.tickets as { credential: string; id: string }[],
    eventId: event.event_id,
  };
}
async function phone(browser: Browser) {
  return browser.newContext({
    baseURL: origin,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
}
async function fakeCamera(
  context: BrowserContext,
  image = "",
  denied = false,
  pending = false,
) {
  // The production decoder runs against real canvas video frames, without camera hardware.
  await context.addInitScript(
    ({ image, denied, pending }) => {
      const state: CameraState = {
        calls: 0,
        stopped: 0,
        image,
        denied,
        pending,
      };
      (window as unknown as CameraWindow).cameraTest = state;
      const makeStream = async () => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 640;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 640, 640);
        const picture = new Image();
        if (state.image) {
          picture.src = state.image;
          await picture.decode();
        }
        const draw = () => {
          ctx.fillStyle = "white";
          ctx.fillRect(0, 0, 640, 640);
          if (state.image) ctx.drawImage(picture, 64, 64, 512, 512);
        };
        draw();
        const timer = setInterval(draw, 100),
          stream = canvas.captureStream(10);
        for (const track of stream.getTracks()) {
          const original = track.stop.bind(track);
          track.stop = () => {
            if (track.readyState !== "ended") state.stopped++;
            original();
            clearInterval(timer);
          };
        }
        return stream;
      };
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        configurable: true,
        value: async (constraints: MediaStreamConstraints) => {
          state.calls++;
          state.constraints = constraints;
          if (state.denied)
            throw new DOMException("Fixture denied", "NotAllowedError");
          if (state.pending)
            return new Promise<MediaStream>((resolve) => {
              state.grant = () => {
                void makeStream().then(resolve);
              };
            });
          return makeStream();
        },
      });
    },
    { image, denied, pending },
  );
}
async function dismiss(page: Page) {
  if (await page.locator(".scan-popup").count())
    await page
      .locator(".scan-popup")
      .getByRole("button", { name: "Continuar", exact: true })
      .click();
}

test("cámara móvil activa una boleta una sola vez y valida ingreso/rechaza repetidas y pendientes con el servidor real demo", async ({
  browser,
}) => {
  test.setTimeout(120000);
  const context = await phone(browser);
  try {
    const { papers } = await fixture(context),
      image = await QRCode.toDataURL(papers[0].credential, {
        width: 512,
        margin: 4,
      });
    await fakeCamera(context, image);
    await login(context, box);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.name));
    const actions: string[] = [];
    page.on("request", (r) => {
      if (r.url().endsWith("/api/commands"))
        actions.push(r.postDataJSON().action);
    });
    await page.goto("/box-office?mode=preprints");
    await page
      .getByLabel("Medio de pago para la lectura")
      .selectOption("transfer");
    const button = page.getByRole("button", {
      name: "Escanear con cámara",
      exact: true,
    });
    await expect(button).toBeDisabled();
    await page
      .getByLabel("Referencia de esta transferencia")
      .fill("DEMO-CAMERA");
    await page
      .getByRole("checkbox", {
        name: "Verifiqué el importe en la cuenta del comercio",
        exact: true,
      })
      .check();
    await button.click();
    await expect(page.locator(".scan-result")).toContainText(
      "Venta confirmada · boleta activada",
    );
    await expect(
      page.getByRole("dialog", { name: "Escanear con cámara", exact: true }),
    ).toHaveCount(0);
    expect(actions.filter((a) => a === "preprint_activate")).toHaveLength(1);
    expect(
      await page.evaluate(
        () => (window as unknown as CameraWindow).cameraTest.stopped,
      ),
    ).toBeGreaterThan(0);
    await expect(button).toBeDisabled(); // A second transfer requires its own verification.
    await login(context, access);
    await page.goto("/access");
    await button.click();
    await expect(page.locator(".scan-result")).toContainText(
      "Ingreso autorizado",
    );
    await dismiss(page);
    await button.click();
    await expect(page.locator(".scan-result")).toContainText(
      "Entrada ya utilizada",
    );
    await dismiss(page);
    const pendingImage = await QRCode.toDataURL(papers[1].credential, {
      width: 512,
      margin: 4,
    });
    await page.evaluate((image) => {
      (window as unknown as CameraWindow).cameraTest.image = image;
    }, pendingImage);
    await button.click();
    await expect(page.locator(".scan-result")).toContainText(
      "Boleta sin activar",
    );
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test("cámara móvil conserva el request_id al perder la respuesta de un ingreso ya registrado", async ({
  browser,
}) => {
  test.setTimeout(90000);
  const context = await phone(browser);
  try {
    const { papers } = await fixture(context);
    await login(context, box);
    expect(
      (
        await context.request.post("/api/commands", {
          headers,
          data: {
            action: "preprint_activate",
            credential: papers[0].credential,
            method: "transfer",
            verified: true,
            reference: "DEMO",
            idempotency_key: randomUUID(),
          },
        })
      ).ok(),
    ).toBe(true);
    await fakeCamera(
      context,
      await QRCode.toDataURL(papers[0].credential, { width: 512, margin: 4 }),
    );
    await login(context, access);
    const page = await context.newPage(),
      ids: string[] = [];
    let first = true;
    await page.route("**/api/commands", async (route) => {
      const body = route.request().postDataJSON();
      if (body.action !== "scan_auto") {
        await route.continue();
        return;
      }
      ids.push(body.request_id);
      if (first) {
        first = false;
        const response = await route.fetch();
        expect((await response.json()).result).toBe("accepted");
        await route.fulfill({
          status: 503,
          json: { error: "Respuesta interrumpida · DEMO" },
        });
      } else await route.continue();
    });
    await page.goto("/access");
    await page
      .getByRole("button", { name: "Escanear con cámara", exact: true })
      .click();
    await expect(page.locator(".scan-result")).toContainText(
      "Error de conexión o servidor",
    );
    await dismiss(page);
    await page
      .getByRole("button", { name: "Escanear con cámara", exact: true })
      .click();
    await expect(page.locator(".scan-result")).toContainText(
      "Ingreso autorizado",
    );
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  } finally {
    await context.close();
  }
});

test("móvil: permiso denegado, cierre con permiso pendiente, cierre de cámara y desconexión no envían lecturas", async ({
  browser,
}) => {
  const context = await phone(browser);
  try {
    await fakeCamera(context, "", true);
    await login(context, access);
    const page = await context.newPage(),
      commands: string[] = [];
    page.on("request", (r) => {
      if (r.url().endsWith("/api/commands"))
        commands.push(r.postDataJSON().action);
    });
    await page.goto("/access");
    const button = page.getByRole("button", {
      name: "Escanear con cámara",
      exact: true,
    });
    await button.click();
    const dialog = page.getByRole("dialog", {
      name: "Escanear con cámara",
      exact: true,
    });
    await expect(dialog.getByRole("alert")).toContainText(
      "No se permitió usar la cámara",
    );
    await dialog
      .getByRole("button", { name: "Cerrar cámara", exact: true })
      .click();
    await page.evaluate(() => {
      const s = (window as unknown as CameraWindow).cameraTest;
      s.denied = false;
      s.pending = true;
    });
    await button.click();
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as CameraWindow).cameraTest.calls,
        ),
      )
      .toBe(2);
    await dialog
      .getByRole("button", { name: "Cerrar cámara", exact: true })
      .click();
    await page.evaluate(() =>
      (window as unknown as CameraWindow).cameraTest.grant!(),
    );
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as CameraWindow).cameraTest.stopped,
        ),
      )
      .toBeGreaterThan(0);
    await page.evaluate(() => {
      (window as unknown as CameraWindow).cameraTest.pending = false;
    });
    await button.click();
    await expect(dialog.getByRole("status")).toContainText("Acerca el QR");
    await dialog.screenshot({ path: "test-results/camera-mobile.png" });
    expect(
      await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
    ).toBe(true);
    await context.setOffline(true);
    await expect(dialog.getByRole("alert")).toContainText(
      "Se perdió la conexión",
    );
    await context.setOffline(false);
    await dialog
      .getByRole("button", { name: "Cerrar cámara", exact: true })
      .click();
    expect(commands).toEqual([]);
    await expect(page.getByLabel("Escanea el QR de la entrada")).toBeVisible();
    await button.click();
    await expect(dialog.getByRole("status")).toContainText("Acerca el QR");
    const before = await page.evaluate(
      () => (window as unknown as CameraWindow).cameraTest.stopped,
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(button).toHaveCount(0);
    await expect(dialog).toHaveCount(0);
    expect(
      await page.evaluate(
        () => (window as unknown as CameraWindow).cameraTest.stopped,
      ),
    ).toBeGreaterThan(before);
  } finally {
    await context.close();
  }
});

test("PC conserva el campo lector y Enter sin botón de cámara; comprador no recibe acceso operativo móvil", async ({
  page,
  browser,
}) => {
  await login(page.context(), access);
  await page.goto("/access");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(
      page.getByRole("button", { name: "Escanear con cámara", exact: true }),
    ).toHaveCount(0);
  }
  await page
    .getByLabel("Escanea el QR de la entrada")
    .fill(`pc:${"z".repeat(43)}`);
  await page.getByLabel("Escanea el QR de la entrada").press("Enter");
  await expect(page.locator(".scan-result")).toContainText(
    "Entrada no encontrada",
  );
  const context = await phone(browser);
  try {
    await resetDemoBuyer(context.request);
    await login(context, "00000000-0000-4000-8000-000000000015");
    const mobile = await context.newPage();
    await mobile.goto("/access");
    await expect(
      mobile.getByRole("button", { name: "Escanear con cámara", exact: true }),
    ).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("el permiso del documento permite cámara del mismo sitio al navegar desde páginas públicas a la operación", async ({
  request,
  browser,
}) => {
  for (const path of [
    "/login",
    "/access",
    "/box-office",
    "/quienes-somos",
    "/privacy",
  ])
    expect((await request.get(path)).headers()["permissions-policy"]).toContain(
      "camera=(self)",
    );
  expect(
    (await request.get("/api/state")).headers()["permissions-policy"],
  ).toContain("camera=()");
  const context = await phone(browser);
  try {
    await login(context, access);
    await fakeCamera(context);
    const page = await context.newPage();
    await page.goto("/quienes-somos");
    await page
      .getByRole("link", { name: "Ver eventos", exact: true })
      .first()
      .click();
    await page.getByRole("button", { name: "Abrir menú", exact: true }).click();
    await page
      .getByRole("link", { name: "Control de acceso", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Escanear con cámara", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Escanear con cámara",
      exact: true,
    });
    await expect(dialog.getByRole("status")).toContainText("Acerca el QR");
    await dialog
      .getByRole("button", { name: "Cerrar cámara", exact: true })
      .click();
  } finally {
    await context.close();
  }
});
