import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { renderTicketLayout } from "@/lib/ticket-layout";
import { z } from "zod";
import { database } from "@/lib/db";
import { currentActor } from "@/lib/auth";
import { ticketDocument, rateLimit, fail } from "@/lib/service";
import { ticketPdf } from "@/lib/pdf";
import { originCheck, jsonBody, errorResponse } from "@/lib/http";
const schema = z.object({
  order_id: z.string().uuid(),
  after_sequence: z.number().int().min(0).default(0),
  limit: z.number().int().min(1).max(5).default(5),
  share: z.string().max(100).optional(),
  format: z.enum(["json", "pdf"]).default("json"),
  owner_only: z.boolean().default(false),
  preview_ticket_id: z.uuid().optional(),
});
export const maxDuration = 60;
export async function POST(req: Request) {
  try {
    originCheck(req);
    const b = schema.parse(await jsonBody(req));
    if (b.preview_ticket_id && !b.owner_only)
      fail("La vista personal requiere acceso como titular", 400);
    const a = await currentActor(),
      db = await database();
    await rateLimit(db, `document:${a?.id ?? b.order_id}`, 120);
    const doc = await ticketDocument(db, a, b.order_id, b.share, b.owner_only);
    if (b.preview_ticket_id) {
      const ticket = doc.tickets.find((t) => t.id === b.preview_ticket_id);
      if (!ticket) fail("Esta entrada no está disponible en tu cuenta", 404);
      const image = await QRCode.toDataURL(ticket.credential, {
        width: 1080,
        margin: 4,
        errorCorrectionLevel: "M",
      });
      return NextResponse.json(
        { id: ticket.id, image },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (b.format === "pdf") {
      if (doc.tickets.length > 5)
        fail(
          "Descarga el PDF completo desde la vista de entradas, después de terminar su preparación.",
          400,
        );
      const pdf = await ticketPdf(doc);
      if (pdf.length > 3 * 1024 * 1024)
        fail(
          "Descarga el PDF desde la vista de entradas para este diseño.",
          413,
        );
      return new Response(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="entradas-${b.order_id}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    }
    const pending = doc.tickets.filter(
      (t) => t.event_sequence > b.after_sequence,
    );
    const tickets = [];
    let size = Buffer.byteLength(JSON.stringify({ ...doc, tickets: [] }));
    for (const t of pending.slice(0, b.limit)) {
      const rendered = {
        ...t,
        layout: await renderTicketLayout(t, doc.event),
        qr: await QRCode.toDataURL(t.credential, { width: 360, margin: 4 }),
      };
      const bytes = Buffer.byteLength(JSON.stringify(rendered));
      if (size + bytes > 3 * 1024 * 1024) {
        if (!tickets.length)
          fail(
            "La imagen de esta entrada es demasiado grande. Reduce el diseño del evento.",
            413,
          );
        break;
      }
      tickets.push(rendered);
      size += bytes;
    }
    const more = pending.length > tickets.length;
    return NextResponse.json(
      {
        ...doc,
        tickets,
        total_tickets: doc.tickets.length,
        has_more: more,
        next_after_sequence: more ? tickets.at(-1)?.event_sequence : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
