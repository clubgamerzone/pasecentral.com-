import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, fail } from "./service";
import { appUrl, demoMode } from "./config";
export function originCheck(req: Request) {
  const origin = req.headers.get("origin");
  const expected = new URL(appUrl()).origin;
  if (origin !== expected) fail("Origen de solicitud no autorizado", 403);
  if (
    demoMode() &&
    !["127.0.0.1", "localhost", "[::1]"].includes(new URL(req.url).hostname)
  )
    fail("La demo solo se permite en localhost", 403);
}
export async function jsonBody(req: Request, maxBytes = 32000) {
  if (
    req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    fail("Se requiere JSON", 415);
  return JSON.parse(new TextDecoder().decode(await boundedBody(req, maxBytes)));
}
// Enforce the actual byte count even for chunked bodies or a false Content-Length.
// Do not buffer an unbounded request before deciding that it is too large.
export async function boundedBody(req: Request, maxBytes: number) {
  const declared = req.headers.get("content-length");
  if (
    declared !== null &&
    (!/^\d+$/.test(declared) || Number(declared) > maxBytes)
  )
    fail("Solicitud demasiado grande", 413);
  const reader = req.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => {});
        fail("Solicitud demasiado grande", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new Uint8Array(Buffer.concat(chunks, size));
}
export async function formBody(req: Request, maxBytes: number) {
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.split(";")[0].trim().toLowerCase() !== "multipart/form-data")
    fail("Se requiere una imagen", 415);
  const bytes = await boundedBody(req, maxBytes);
  try {
    return await new Response(bytes, {
      headers: { "Content-Type": contentType },
    }).formData();
  } catch {
    fail("Formulario inválido", 400);
  }
}
export function errorResponse(error: unknown) {
  if (error instanceof AppError)
    return NextResponse.json(
      { error: error.message },
      {
        status: error.status,
        headers: {
          "Cache-Control": "no-store",
          ...(error.retryAfter
            ? { "Retry-After": String(error.retryAfter) }
            : {}),
        },
      },
    );
  if (error instanceof ZodError)
    return NextResponse.json(
      {
        error: "Datos inválidos",
        fields: error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      },
      { status: 400 },
    );
  if (error instanceof SyntaxError)
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  const code = (error as { code?: string }).code;
  if (code === "23505")
    return NextResponse.json(
      { error: "Ya existe ese registro o solicitud. Actualiza la pantalla." },
      { status: 409 },
    );
  if (code === "23514" || code === "P0001")
    return NextResponse.json(
      {
        error:
          "Revisa fechas, cantidades y fases de precio: no pueden superponerse.",
      },
      { status: 400 },
    );
  // No SQL, tokens, provider responses or personal information in logs.
  console.error(
    "Operación fallida:",
    error instanceof Error ? error.name : "UnknownError",
    code ?? "",
    error instanceof Error
      ? error.stack
          ?.split("\n")
          .filter((line) => /^\s+at /.test(line))
          .slice(0, 4)
          .join("\n")
      : "",
  );
  return NextResponse.json(
    {
      error:
        "Error del servidor. Revisa la configuración o inténtalo nuevamente.",
    },
    { status: 500 },
  );
}
