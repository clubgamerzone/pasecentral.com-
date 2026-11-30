import { createHash, createSign } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/auth";
import { database } from "@/lib/db";
import { state } from "@/lib/state";
import { required } from "@/lib/config";
import { fail, rateLimit } from "@/lib/service";
import { errorResponse, originCheck, jsonBody } from "@/lib/http";
export async function POST(req: Request) {
  try {
    originCheck(req);
    const a = await requireActor(),
      db = await database();
    await rateLimit(db, `print-sign:${a.id}`, 60);
    const d = await state(db, a);
    if (!d.permissions.sell.length) fail("Sin permiso de impresión", 403);
    const body = z
      // One double 70x40 ZPL raster is ~120KB after base64 encoding.
      // Keep this exception local: other API bodies retain their 32KB limit.
      .object({ request: z.string().max(200000) })
      .parse(await jsonBody(req, 256000));
    const parsed = JSON.parse(body.request);
    if (!["print", "printers.find"].includes(parsed.call))
      fail("Operación QZ no autorizada", 403);
    if (
      parsed.call === "print" &&
      parsed.params?.printer?.name !== required("NEXT_PUBLIC_QZ_PRINTER")
    )
      fail("Impresora no autorizada", 403);
    if (parsed.call === "print") {
      // QZ also supports reading URLs/local files and printing to files or hosts.
      // The application only needs inline raw commands to its configured printer.
      const safe = z
        .object({
          printer: z.strictObject({ name: z.string() }),
          data: z
            .array(
              z.strictObject({
                type: z.literal("raw"),
                format: z.literal("command"),
                flavor: z.literal("base64"),
                data: z
                  .string()
                  .min(4)
                  .max(200000)
                  .regex(
                    /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/,
                  ),
              }),
            )
            .min(1)
            .max(1),
        })
        .safeParse(parsed.params);
      if (!safe.success) fail("Contenido de impresión no autorizado", 403);
    }
    const signer = createSign("SHA512");
    // QZ verifies SHA512withRSA over the hexadecimal SHA-256 of the JSON.
    signer.update(createHash("sha256").update(body.request).digest("hex"));
    return NextResponse.json({
      signature: signer.sign(
        required("QZ_PRIVATE_KEY_PEM").replaceAll("\\n", "\n"),
        "base64",
      ),
    });
  } catch (e) {
    return errorResponse(e);
  }
}
