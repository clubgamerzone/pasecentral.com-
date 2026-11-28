import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireActor } from "@/lib/auth";
import { database } from "@/lib/db";
import { state } from "@/lib/state";
import { fail, rateLimit } from "@/lib/service";
import { errorResponse, originCheck } from "@/lib/http";
import { renderTicketLayout } from "@/lib/ticket-layout";

// Diagnostic document only: no order, payment or admission credential is issued.
export async function POST(req: Request) {
  try {
    originCheck(req);
    const actor = await requireActor(),
      db = await database();
    await rateLimit(db, `print-sample:${actor.id}`, 5);
    const data = await state(db, actor);
    if (!data.permissions.sell.length) fail("Sin permiso de impresión", 403);
    const event = {
      title: "PRUEBA DE IMPRESIÓN",
      starts_at: new Date().toISOString(),
      venue_name: "PRUEBA DE EQUIPO",
      address: "NO AUTORIZA INGRESO",
      ticket_art_caption: "SIN VALIDEZ DE INGRESO",
    };
    const ticket = {
      credential: `PRUEBA-NO-VALIDA:${randomUUID()}`,
      visible_number: "PRUEBA-SIN-INGRESO",
      security_serial: "NO-VALIDA",
      type_name: "PRUEBA",
      phase_name: "NO AUTORIZA INGRESO",
      unit_price_cop: 0,
      // Transport requires valid; this synthetic object is never persisted.
      status: "valid",
    };
    return NextResponse.json(
      {
        event,
        tickets: [
          { ...ticket, layout: await renderTicketLayout(ticket, event) },
        ],
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
