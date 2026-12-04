import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  renderTicketLayout,
  type TicketLayout,
} from "../src/lib/ticket-layout";
import { QZTrayAdapter, connectQZPrinter } from "../src/lib/printer";
import { QzPrintInterrupted } from "../src/lib/qz-signing-queue";
import { paperPreset } from "../src/lib/print-settings";

const qz = vi.hoisted(() => ({
  api: { setSha256Type: vi.fn() },
  security: {
    setCertificatePromise: vi.fn(),
    setSignatureAlgorithm: vi.fn(),
    setSignaturePromise: vi.fn(),
  },
  websocket: { isActive: (): boolean => true, connect: vi.fn() },
  printers: { find: vi.fn(async () => "Impresora de prueba") },
  configs: { create: vi.fn((name: string) => ({ printer: name })) },
  print: vi.fn(async () => undefined),
}));
vi.mock("qz-tray", () => ({ default: qz }));
const event = {
  title: "Ensayo ficticio",
  starts_at: "2026-11-19T02:00:00Z",
  venue_name: "Recinto de prueba",
};
const tickets = [1, 2, 3].map((n) => ({
  credential: `pc:PRUEBA-SIN-VALIDEZ-${n}`,
  visible_number: `PRUEBA-00000${n}`,
  security_serial: `PRUEBA-SERIAL-${n}`,
  type_name: "General",
  status: "valid",
  layout: undefined as TicketLayout | undefined,
}));
beforeEach(async () => {
  for (const ticket of tickets)
    ticket.layout = await renderTicketLayout(ticket, event);
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_QZ_PRINTER", "Impresora de prueba");
  qz.printers.find.mockResolvedValue("Impresora de prueba");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("envío QZ por papel (transporte simulado, sin imprimir)", () => {
  it("envía tres formatos ZPL separados a la impresora configurada, sin ESC/POS ni corte", async () => {
    await new QZTrayAdapter().print(tickets, event, paperPreset("ticket70x40"));
    expect(qz.print).toHaveBeenCalledTimes(3);
    for (const [config, payload] of qz.print.mock.calls as unknown as [
      unknown,
      { data: string }[],
    ][]) {
      expect(config).toEqual({ printer: "Impresora de prueba" });
      const command = Buffer.from(payload[0].data, "base64").toString("utf8");
      expect(command).toContain("^MNM,0");
      expect(command).toContain("^LT32");
      expect(command.match(/\^LL320/g)).toHaveLength(2);
      expect(command.match(/\^XA/g)).toHaveLength(2);
      expect(command).not.toContain("\x1b@");
      expect(command).not.toContain("\x1dV");
    }
    const payloads = qz.print.mock.calls.map((call) => JSON.stringify(call));
    expect(new Set(payloads).size).toBe(3);
  });
  it("valida toda la orden antes de enviar y conserva ESC/POS para recibos", async () => {
    await expect(
      new QZTrayAdapter().print(
        [tickets[0], { ...tickets[1], credential: "" }],
        event,
        paperPreset("ticket70x40"),
      ),
    ).rejects.toThrow();
    expect(qz.print).not.toHaveBeenCalled();
    await new QZTrayAdapter().print(
      [tickets[0]],
      event,
      paperPreset("receipt80"),
    );
    const calls = qz.print.mock.calls as unknown as [
      unknown,
      { data: string }[],
    ][];
    const command = Buffer.from(calls[0][1][0].data, "base64").toString("utf8");
    expect(command).toContain("\x1b@");
    expect(command).toContain("\x1dv0\x00");
  });
});

it("configura solo la impresora autorizada y no imprime durante la conexión", async () => {
  const result = await connectQZPrinter();
  expect(result.printer).toBe("Impresora de prueba");
  expect(qz.printers.find).toHaveBeenCalledWith("Impresora de prueba");
  expect(qz.print).not.toHaveBeenCalled();
  qz.printers.find.mockResolvedValueOnce("Otra impresora");
  await expect(connectQZPrinter()).rejects.toThrow("no aparece en este equipo");
  expect(qz.print).not.toHaveBeenCalled();
});
it("envía300 boletas sin repetir y conserva progreso al fallar el dispositivo", async () => {
  const large = Array.from({ length: 300 }, (_, i) => ({
    ...tickets[0],
    id: `demo-${i}`,
    visible_number: `DEMO-${i}`,
    layout: undefined,
  }));
  const progress = vi.fn();
  await new QZTrayAdapter().print(
    large,
    event,
    paperPreset("receipt80"),
    progress,
  );
  expect(qz.print).toHaveBeenCalledTimes(300);
  expect(progress).toHaveBeenLastCalledWith({ submitted: 300, total: 300 });
  qz.print.mockClear();
  qz.print
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error("Respuesta perdida"));
  const error = await new QZTrayAdapter()
    .print(large, event, paperPreset("receipt80"), progress)
    .catch((e) => e);
  expect(error).toBeInstanceOf(QzPrintInterrupted);
  expect(error.submitted).toBe(1);
  expect(qz.print).toHaveBeenCalledTimes(2); // Never retry a potentially printed ticket.
});
it("entrega certificado por executor normal y rechaza errores sin conexión anónima", async () => {
  await connectQZPrinter();
  const [handler, options] = qz.security.setCertificatePromise.mock
    .calls[0] as unknown as [
    (
      resolve: (value: string) => void,
      reject: (reason: unknown) => void,
    ) => void,
    { rejectOnFailure: boolean },
  ];
  expect(handler.constructor.name).not.toBe("AsyncFunction");
  expect(options.rejectOnFailure).toBe(true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("PUBLIC CERTIFICATE")),
  );
  expect(await new Promise(handler)).toBe("PUBLIC CERTIFICATE");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("error", { status: 500 })),
  );
  await expect(new Promise(handler)).rejects.toBe(
    "Certificado QZ no configurado",
  );
});
it("explica puestos sin activar y conector cerrado antes de enviar papel", async () => {
  vi.stubEnv("NEXT_PUBLIC_QZ_PRINTER", "");
  await expect(connectQZPrinter()).rejects.toThrow("no está activada");
  vi.stubEnv("NEXT_PUBLIC_QZ_PRINTER", "Impresora de prueba");
  const active = vi.spyOn(qz.websocket, "isActive").mockReturnValue(false);
  qz.websocket.connect.mockRejectedValueOnce(new Error("unavailable"));
  await expect(connectQZPrinter()).rejects.toThrow("Abre QZ Tray");
  expect(qz.print).not.toHaveBeenCalled();
  active.mockRestore();
});

it("el callback QZ conserva el JSON original al reintentar una firma429, sin enviar impresión", async () => {
  vi.useFakeTimers();
  try {
    await connectQZPrinter();
    const hash = qz.api.setSha256Type.mock.calls[0][0];
    const handler = qz.security.setSignaturePromise.mock.calls[0][0];
    const request = JSON.stringify({
      call: "printers.find",
      params: { query: "DEMO" },
      timestamp: Date.now(),
    });
    const digest = await hash(request);
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          { error: "Límite" },
          { status: 429, headers: { "Retry-After": "60" } },
        ),
      )
      .mockResolvedValueOnce(Response.json({ signature: "firma-ficticia" }));
    vi.stubGlobal("fetch", fetcher);
    const promise = new Promise((resolve, reject) =>
      handler(digest)(resolve, reject),
    );
    await vi.advanceTimersByTimeAsync(62000);
    await expect(promise).resolves.toBe("firma-ficticia");
    expect(fetcher).toHaveBeenCalledTimes(2);
    for (const [, options] of fetcher.mock.calls)
      expect(JSON.parse(options.body).request).toBe(request);
    expect(qz.print).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});
