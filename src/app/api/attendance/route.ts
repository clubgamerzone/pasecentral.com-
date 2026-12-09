import { database } from "@/lib/db";
import { requireActor } from "@/lib/auth";
import { attendanceList, attendanceFilters } from "@/lib/attendance";
import { errorResponse } from "@/lib/http";
import { rateLimit } from "@/lib/service";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    const actor = await requireActor(),
      db = await database();
    await rateLimit(db, `attendance-list:${actor.id}`, 120);
    return Response.json(
      await attendanceList(db, actor, attendanceFilters(new URL(req.url))),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
