import { z } from "zod";
import { requireActor } from "@/lib/auth";
import { database } from "@/lib/db";
import {
  permitOrganizationPayments,
  saveOrganizationWompi,
} from "@/lib/organization-wompi";
import { environment } from "@/lib/wompi";
import { appUrl } from "@/lib/config";
import { rateLimit } from "@/lib/service";
import { originCheck, jsonBody, errorResponse } from "@/lib/http";
type Context = { params: Promise<{ organizationId: string }> };
export async function GET(_req: Request, { params }: Context) {
  try {
    const actor = await requireActor(),
      db = await database();
    const id = z.uuid().parse((await params).organizationId);
    await permitOrganizationPayments(db, actor, id);
    const row = (
      await db.query(
        "SELECT s.mode,a.id,a.display_name,a.environment,a.created_at FROM organization_wompi_settings s LEFT JOIN organization_wompi_accounts a ON a.id=s.account_id WHERE s.organization_id=$1",
        [id],
      )
    ).rows[0];
    return Response.json(
      {
        mode: row?.mode ?? "disabled",
        account_id: row?.id ?? null,
        display_name: row?.display_name ?? null,
        environment: environment(),
        created_at: row?.created_at ?? null,
        webhook: row?.id
          ? `${appUrl()}/api/webhooks/wompi/organizations/${id}`
          : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(req: Request, { params }: Context) {
  try {
    originCheck(req);
    const actor = await requireActor(),
      db = await database();
    const id = z.uuid().parse((await params).organizationId);
    await rateLimit(db, `org-wompi:${actor.id}`, 15);
    const input = await jsonBody(req);
    return Response.json(
      await db.transaction((tx) => saveOrganizationWompi(tx, actor, id, input)),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
