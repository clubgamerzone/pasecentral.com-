import {
  beforeAll,
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { generateKeyPairSync, createVerify, createHash } from "node:crypto";
import { qzSigningRequests } from "../src/lib/qz-signing-client";
import { renderTicketLayout } from "../src/lib/ticket-layout";
import { ticketZpl } from "../src/lib/ticket-zpl";
import { paperPreset } from "../src/lib/print-settings";
const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  state: vi.fn(),
  query: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ requireActor: mocks.actor }));
vi.mock("@/lib/db", () => ({ database: async () => ({ query: mocks.query }) }));
vi.mock("@/lib/state", () => ({ state: mocks.state }));
import { POST } from "../src/app/api/printing/sign/route";
import { POST as sample } from "../src/app/api/printing/sample/route";
import { jsonBody } from "../src/lib/http";
const base = "https://example.test";
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
let payload: string;
function request(body: unknown, origin = base) {
  return new Request(`${base}/api/printing/sign`, {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
beforeAll(async () => {
  const ticket = {
    credential: `pc:${"a".repeat(43)}`,
    visible_number: "TEST-PRINT",
    security_serial: "TEST-SERIAL",
    type_name: "General",
    status: "valid",
  };
  const event = {
    title: "Ensayo ficticio",
    starts_at: "2026-12-08T19:00:00Z",
    venue_name: "Recinto ficticio",
  };
  const layout = await renderTicketLayout(ticket, event);
  const command = ticketZpl(
    { ...ticket, layout },
    event,
    paperPreset("ticket70x40"),
  );
  payload = JSON.stringify({
    call: "print",
    params: {
      printer: { name: "STAR de ensayo" },
      data: [
        {
          type: "raw",
          format: "command",
          flavor: "base64",
          data: Buffer.from(command).toString("base64"),
        },
      ],
    },
  });
});
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("APP_MODE", "production");
  vi.stubEnv("APP_URL", base);
  vi.stubEnv("PASE_CONFIG_PROFILE", "default");
  vi.stubEnv("NEXT_PUBLIC_QZ_PRINTER", "STAR de ensayo");
  vi.stubEnv(
    "QZ_PRIVATE_KEY_PEM",
    keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  );
  mocks.actor.mockResolvedValue({ id: "00000000-0000-4000-8000-000000000001" });
  mocks.state.mockResolvedValue({ permissions: { sell: ["event"] } });
  mocks.query.mockResolvedValue({ rows: [{ requests: 1 }] });
});
afterEach(() => vi.unstubAllEnvs());
describe("firma QZ de boletas dobles", () => {
  it("genera solo documento de ensayo autorizado sin emitir ventas ni entradas", async () => {
    const result = await sample(request({}));
    expect(result.status).toBe(200);
    const body = await result.json();
    expect(body.tickets).toHaveLength(1);
    expect(body.tickets[0].credential).toMatch(/^PRUEBA-NO-VALIDA:/);
    expect(body.tickets[0].layout.halves).toHaveLength(2);
    expect(body.event.address).toBe("NO AUTORIZA INGRESO");
    expect(
      mocks.query.mock.calls.every(
        ([sql]) => !/insert into (orders|payments|tickets)/i.test(String(sql)),
      ),
    ).toBe(true);
    mocks.state.mockResolvedValueOnce({ permissions: { sell: [] } });
    expect((await sample(request({}))).status).toBe(403);
    expect((await sample(request({}, "https://untrusted.test"))).status).toBe(
      403,
    );
  });
  it("firma un raster real que supera los límites antiguos y verifica la firma", async () => {
    expect(Buffer.byteLength(payload)).toBeGreaterThan(32000);
    expect(payload.length).toBeGreaterThan(25000);
    const bridge = qzSigningRequests();
    const digest = await bridge.hash(payload);
    expect(digest).toBe(createHash("sha256").update(payload).digest("hex"));
    const result = await POST(request({ request: bridge.take(digest) }));
    expect(result.status).toBe(200);
    const body = await result.json();
    const verifier = createVerify("SHA512");
    verifier.update(digest);
    expect(verifier.verify(keys.publicKey, body.signature, "base64")).toBe(
      true,
    );
    expect(() => bridge.take(digest)).toThrow("No se encontró");
    // Sending only QZ's digest was the production regression; never sign an
    // opaque hash because it would bypass operation/printer authorization.
    expect((await POST(request({ request: digest }))).status).toBe(400);
  });
  it("mantiene permiso, origen e impresora autorizada", async () => {
    expect(
      (await POST(request({ request: payload }, "https://untrusted.test")))
        .status,
    ).toBe(403);
    mocks.state.mockResolvedValueOnce({ permissions: { sell: [] } });
    expect((await POST(request({ request: payload }))).status).toBe(403);
    expect(
      (
        await POST(
          request({
            request: payload.replace("STAR de ensayo", "Otra impresora"),
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await POST(
          request({
            request: JSON.stringify({ call: "printers.startListening" }),
          }),
        )
      ).status,
    ).toBe(403);
  });
  it("conserva límite general y acota el cuerpo y request de la firma", async () => {
    await expect(jsonBody(request({ request: payload }))).rejects.toThrow(
      "Solicitud demasiado grande",
    );
    expect((await POST(request({ request: "x".repeat(260000) }))).status).toBe(
      413,
    );
    expect((await POST(request({ request: "x".repeat(200001) }))).status).toBe(
      400,
    );
  });
  it("mantiene el límite de firmas y devuelve Retry-After para que espere la cola", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [{ requests: 61 }] });
    const response = await POST(request({ request: payload }));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect((await response.json()).signature).toBeUndefined();
  });
  it("no firma lectura de archivos/URL, HTML ni destinos de archivo/host", async () => {
    for (const modify of [
      (p: { params: { printer: object; data: object[] } }) => {
        p.params.printer = { name: "STAR de ensayo", file: "C:/fictional.txt" };
      },
      (p: { params: { printer: object; data: object[] } }) => {
        p.params.printer = {
          name: "STAR de ensayo",
          host: "192.0.2.1",
          port: 9100,
        };
      },
      (p: { params: { printer: object; data: object[] } }) => {
        p.params.data = [
          {
            type: "raw",
            format: "command",
            flavor: "file",
            data: "file:///C:/fictional.txt",
          },
        ];
      },
      (p: { params: { printer: object; data: object[] } }) => {
        p.params.data = [
          {
            type: "pixel",
            format: "html",
            flavor: "plain",
            data: "<img src='https://example.test'>",
          },
        ];
      },
    ]) {
      const parsed = JSON.parse(payload);
      modify(parsed);
      expect(
        (await POST(request({ request: JSON.stringify(parsed) }))).status,
      ).toBe(403);
    }
  });
});
