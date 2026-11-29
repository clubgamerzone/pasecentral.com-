import { z } from "zod";
import { requireActor } from "@/lib/auth";
import { database } from "@/lib/db";
import { errorResponse, originCheck, jsonBody } from "@/lib/http";
import {
  maintenanceInput,
  maintenanceList,
  maintenanceSelectionList,
  maintenancePreview,
  maintenanceConfirm,
  maintenanceBackup,
} from "@/lib/maintenance";
import { requireOwner } from "@/lib/owner";
import { rateLimit } from "@/lib/service";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function GET(req: Request) {
  try {
    const actor = await requireActor(),
      db = await database();
    await requireOwner(db, actor);
    const params = new URL(req.url).searchParams;
    const eventId = params.get("event");
    if (eventId)
      return Response.json(
        await maintenanceSelectionList(
          db,
          actor,
          z.uuid().parse(eventId),
          z
            .string()
            .max(150)
            .parse(params.get("q") ?? ""),
          z.coerce
            .number()
            .int()
            .min(0)
            .max(100000)
            .parse(params.get("page") ?? 0),
        ),
        { headers: { "Cache-Control": "no-store" } },
      );
    const id = params.get("backup");
    if (id) {
      const b = await maintenanceBackup(db, actor, z.uuid().parse(id));
      return new Response(b.payload_encrypted, {
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Disposition": `attachment; filename="pasecentral-backup-${b.id}.enc"`,
          "Cache-Control": "no-store",
        },
      });
    }
    return Response.json(await maintenanceList(db, actor), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(req: Request) {
  try {
    originCheck(req);
    const actor = await requireActor(),
      db = await database();
    await requireOwner(db, actor);
    await rateLimit(db, `maintenance:${actor.id}`, 20);
    const c = maintenanceInput.parse(await jsonBody(req));
    const result =
      c.action === "preview"
        ? await maintenancePreview(db, actor, c.operation, c.target_id)
        : await maintenanceConfirm(
            db,
            actor,
            c.plan_id,
            c.confirmation,
            c.reason,
          );
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
