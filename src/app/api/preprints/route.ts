import { z } from "zod";
import { NextResponse } from "next/server";
import { database } from "@/lib/db";
import { requireActor } from "@/lib/auth";
import { preprintInventory, preprintDocument } from "@/lib/preprints";
import { originCheck, jsonBody, errorResponse } from "@/lib/http";
import { fail, rateLimit } from "@/lib/service";
import { ticketPdf } from "@/lib/pdf";
import { renderTicketLayout } from "@/lib/ticket-layout";
export const maxDuration = 60;
export async function GET(req: Request) {
  try {
    const a = await requireActor(),
      db = await database();
    await rateLimit(db, `preprint-inventory:${a.id}`, 60);
    const eventId = z
      .uuid()
      .parse(new URL(req.url).searchParams.get("event_id"));
    const batchId = z
      .uuid()
      .optional()
      .parse(new URL(req.url).searchParams.get("batch_id") ?? undefined);
    return NextResponse.json(await preprintInventory(db, a, eventId, batchId), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(req: Request) {
  try {
    originCheck(req);
    const a = await requireActor(),
      db = await database();
    await rateLimit(db, `preprint-document:${a.id}`, 120);
    const b = z
      .object({
        batch_id: z.uuid(),
        after_sequence: z.number().int().min(0).default(0),
        limit: z.number().int().min(1).max(5).default(5),
        format: z.enum(["json", "pdf"]).default("json"),
      })
      .parse(await jsonBody(req));
    const doc = await preprintDocument(db, a, b.batch_id, {
      after: b.after_sequence,
      limit: b.limit,
    });
    if (b.format === "pdf") {
      if (doc.has_more || b.after_sequence > 0)
        fail(
          "Descarga el PDF completo desde la vista de boletas, después de terminar su preparación.",
          400,
        );
      if (!doc.tickets.length)
        throw new Error("El lote no tiene boletas sin activar para descargar");
      const bytes = await ticketPdf(doc);
      if (bytes.length > 3 * 1024 * 1024)
        fail(
          "Descarga el PDF desde la vista de boletas para este diseño.",
          413,
        );
      return new Response(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition":
            'attachment; filename="boletas-sin-activar.pdf"',
          "Cache-Control": "no-store",
        },
      });
    }
    const tickets = [];
    let size = Buffer.byteLength(JSON.stringify({ ...doc, tickets: [] }));
    for (const t of doc.tickets) {
      const rendered = { ...t, layout: await renderTicketLayout(t, doc.event) };
      const bytes = Buffer.byteLength(JSON.stringify(rendered));
      if (size + bytes > 3 * 1024 * 1024) {
        if (!tickets.length)
          fail(
            "La imagen de esta boleta es demasiado grande. Reduce el diseño del evento.",
            413,
          );
        break;
      }
      tickets.push(rendered);
      size += bytes;
    }
    const more = doc.has_more || tickets.length < doc.tickets.length;
    return NextResponse.json(
      {
        ...doc,
        tickets,
        has_more: more,
        next_after_sequence: more ? tickets.at(-1)?.event_sequence : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
