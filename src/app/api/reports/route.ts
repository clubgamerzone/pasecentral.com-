import { database } from "@/lib/db";
import { requireActor } from "@/lib/auth";
import { state } from "@/lib/state";
import { csv } from "@/lib/csv";
import { fail } from "@/lib/service";
import { errorResponse } from "@/lib/http";
import { parseAnalyticsFilters, bogotaDay } from "@/lib/analytics";
export async function GET(req: Request) {
  try {
    const a = await requireActor(),
      data = await state(await database(), a);
    if (!data.permissions.manage.length && !data.permissions.admin)
      fail("No autorizado", 403);
    const url = new URL(req.url),
      kind = url.searchParams.get("kind"),
      filters = parseAnalyticsFilters(url);
    if (filters.event_ids.some((id) => !data.permissions.manage.includes(id)))
      fail("Evento no autorizado", 403);
    const ids = new Set(
      data.events
        .filter(
          (e) =>
            data.permissions.manage.includes(e.id) &&
            (!filters.event_ids.length || filters.event_ids.includes(e.id)) &&
            (!filters.year ||
              Number(bogotaDay(e.starts_at).slice(0, 4)) === filters.year),
        )
        .map((e) => e.id),
    );
    const inPeriod = (date: string | Date) =>
      (!filters.from || bogotaDay(date) >= filters.from) &&
      (!filters.to || bogotaDay(date) <= filters.to);
    const allOrders = data.orders.filter(
      (o) => ids.has(o.event_id) && inPeriod(o.confirmed_at ?? o.created_at),
    );
    const orders = allOrders.filter(
      (o) => !o.is_test || url.searchParams.get("include_tests") === "1",
    );
    const orderIds = new Set(allOrders.map((o) => o.id));
    const eventOrders = new Map(
      data.orders.filter((o) => ids.has(o.event_id)).map((o) => [o.id, o]),
    );
    const tables = {
      sales: orders,
      payments: data.payments
        .filter(
          (p) =>
            eventOrders.has(p.order_id) &&
            inPeriod(p.verified_at ?? p.created_at),
        )
        .map((p) => ({
          ...p,
          event_id: eventOrders.get(p.order_id)!.event_id,
          is_test: eventOrders.get(p.order_id)!.is_test,
        })),
      attendees: data.tickets.filter((t) => orderIds.has(t.order_id)),
      cash: data.sessions.filter(
        (s) => ids.has(s.event_id) && inPeriod(s.closed_at ?? s.opened_at),
      ),
      incidents: allOrders.filter((o) =>
        ["pending_payment", "expired", "needs_review"].includes(o.status),
      ),
    };
    const rows =
      tables[kind as keyof typeof tables] ?? fail("Reporte inválido");
    const allowed = rows.filter(
      (r) =>
        data.permissions.manage.includes(r.event_id) && ids.has(r.event_id),
    );
    return new Response(csv(allowed), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="pasecentral-${kind}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
