import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { z } from "zod";
import { database } from "@/lib/db";
import { currentActor } from "@/lib/auth";
import { adminTicketQr, requireGlobalAdmin } from "@/lib/admin-tickets";
import { rateLimit } from "@/lib/service";
import { errorResponse, originCheck } from "@/lib/http";

export async function POST(
  req: Request,
  context: { params: Promise<{ ticketId: string }> },
) {
  try {
    originCheck(req);
    const id = z.uuid().parse((await context.params).ticketId);
    const db = await database(),
      a = await requireGlobalAdmin(db, await currentActor());
    await rateLimit(db, `admin-qr:${a.id}`, 120);
    const { credential, ...ticket } = await adminTicketQr(db, a, id);
    return NextResponse.json(
      {
        ...ticket,
        image: await QRCode.toDataURL(credential, {
          width: 600,
          margin: 4,
          errorCorrectionLevel: "M",
        }),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
