import { afterEach, describe, expect, it, vi } from "vitest";
import {
  boundedBody,
  errorResponse,
  formBody,
  jsonBody,
  originCheck,
} from "../src/lib/http";
import { AppError } from "../src/lib/service";

afterEach(() => vi.unstubAllEnvs());

function streamed(chunks: Uint8Array[], headers: Record<string, string> = {}) {
  const cancel = vi.fn();
  const body = new ReadableStream(
    {
      pull(controller) {
        const chunk = chunks.shift();
        if (chunk) controller.enqueue(chunk);
        else controller.close();
      },
      cancel,
    },
    { highWaterMark: 0 },
  );
  const req = new Request("http://localhost/api/test", {
    method: "POST",
    body,
    headers,
    duplex: "half",
  } as RequestInit);
  return { req, cancel };
}

describe("límites HTTP antes de parsear", () => {
  it("corta un stream al exceder el límite aun con Content-Length falso", async () => {
    const chunks = [new Uint8Array(6), new Uint8Array(6), new Uint8Array(100)];
    const { req, cancel } = streamed(chunks, { "content-length": "1" });
    await expect(boundedBody(req, 10)).rejects.toMatchObject({ status: 413 });
    expect(cancel).toHaveBeenCalledOnce();
    expect(chunks).toHaveLength(1);
  });
  it("rechaza tamaño declarado excesivo sin leer el cuerpo", async () => {
    const chunks = [new Uint8Array(100)];
    const { req } = streamed(chunks, { "content-length": "100" });
    await expect(boundedBody(req, 10)).rejects.toMatchObject({ status: 413 });
    expect(chunks).toHaveLength(1);
  });
  it("cuenta bytes UTF-8 y conserva JSON válido dentro del límite", async () => {
    const make = () =>
      new Request("http://localhost", {
        method: "POST",
        headers: { "content-type": "application/json; charset=utf-8" },
        body: JSON.stringify({ name: "José" }),
      });
    await expect(jsonBody(make(), 15)).rejects.toMatchObject({ status: 413 });
    await expect(jsonBody(make(), 16)).resolves.toEqual({ name: "José" });
    await expect(
      jsonBody(
        new Request("http://localhost", {
          method: "POST",
          headers: { "content-type": "text/application/json" },
          body: "{}",
        }),
      ),
    ).rejects.toMatchObject({ status: 415 });
  });
  it("limita multipart real y permite un formulario sin Content-Length", async () => {
    const make = () => {
      const form = new FormData();
      form.set(
        "image",
        new File(["fictional"], "test.png", { type: "image/png" }),
      );
      return new Request("http://localhost", { method: "POST", body: form });
    };
    await expect(formBody(make(), 10)).rejects.toMatchObject({ status: 413 });
    expect((await formBody(make(), 1024)).get("image")).toBeInstanceOf(File);
  });
  it("rechaza CSRF y no revela detalles de errores internos", async () => {
    vi.stubEnv("APP_URL", "https://example.test");
    for (const origin of [
      undefined,
      "https://evil.test",
      "https://example.test.evil.test",
    ]) {
      expect(() =>
        originCheck(
          new Request("https://example.test/api/test", {
            headers: origin ? { origin } : {},
          }),
        ),
      ).toThrow("Origen");
    }
    const response = errorResponse(new AppError("Límite", 429, 900));
    expect(response.headers.get("retry-after")).toBe("900");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const internal = errorResponse(new Error("fictional-private-credential"));
      expect(JSON.stringify(await internal.json())).not.toContain(
        "fictional-private-credential",
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain(
        "fictional-private-credential",
      );
    } finally {
      log.mockRestore();
    }
  });
});
