import { NextResponse } from "next/server";
import { z } from "zod";
import { database } from "@/lib/db";
import { currentActor } from "@/lib/auth";
import { adminOrderDetails, requireGlobalAdmin } from "@/lib/admin-tickets";
import { rateLimit } from "@/lib/service";
import { errorResponse } from "@/lib/http";

export async function GET(
  _req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    const id = z.uuid().parse((await context.params).orderId);
    const db = await database(),
      a = await requireGlobalAdmin(db, await currentActor());
    await rateLimit(db, `admin-order:${a.id}`, 120);
    return NextResponse.json(await adminOrderDetails(db, a, id), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
