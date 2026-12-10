import { database } from "@/lib/db";
import { requireActor } from "@/lib/auth";
import { analytics, parseAnalyticsFilters } from "@/lib/analytics";
import { csv } from "@/lib/csv";
import { errorResponse } from "@/lib/http";
import { fail } from "@/lib/service";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    const url = new URL(req.url),
      data = await analytics(
        await database(),
        await requireActor(),
        parseAnalyticsFilters(url),
      );
    if (url.searchParams.get("format") === "csv") {
      const reports = {
        events: data.events,
        years: data.years,
        phases: data.phases,
        phase_channels: data.phase_channels,
        global_phase_channels: data.global_phase_channels,
        type_channels: data.type_channels,
        global_type_channels: data.global_type_channels,
        wompi_phases: data.wompi_phases,
        global_phases: data.global_phases,
        types: data.types,
        global_types: data.global_types,
        channels: data.channels,
        operators: data.operators,
        gender: data.gender,
        ages: data.ages,
        timeline: data.timeline,
        payments: data.payments,
        categories: data.categories,
        summary: [data.summary],
      };
      const kind = url.searchParams.get("report") ?? "events";
      if (!Object.hasOwn(reports, kind)) fail("Reporte de análisis inválido");
      const rows = reports[kind as keyof typeof reports];
      const common = {
        label: "Nombre",
        orders: "Órdenes con cobro",
        quantity: "Entradas vendidas",
        online_quantity: "Vendidas Online",
        box_office_quantity: "Vendidas Taquilla",
        active_tickets: "Entradas vigentes",
        complimentary: "Cortesías",
        total_tickets: "Entradas emitidas histórico",
        gross_cop: "Total bruto COP",
        refunds_cop: "Devoluciones registradas COP",
        estimated_net_sales_cop: "Ventas netas estimadas COP",
        used: "Ingresos registrados",
      };
      const lines = {
        label: "Nombre",
        event: "Evento",
        channel: "Canal",
        quantity: "Vendidas histórico",
        online_quantity: "Vendidas Online",
        box_office_quantity: "Vendidas Taquilla",
        active_tickets: "Vigentes",
        unit_price_min_cop: "Precio individual mínimo COP",
        unit_price_max_cop: "Precio individual máximo COP",
        gross_cop: "Total bruto COP",
        estimated_net_sales_cop: "Ventas netas estimadas COP",
      };
      const columns: Record<string, string> =
        kind === "summary"
          ? {
              events: "Eventos",
              paid_orders: "Órdenes con cobro",
              sold_tickets: "Entradas vendidas",
              online_quantity: "Vendidas Online",
              box_office_quantity: "Vendidas Taquilla",
              complimentary_tickets: "Cortesías",
              active_tickets: "Vigentes",
              cancelled_tickets: "Anuladas",
              estimated_net_sales_cop: "Ventas netas estimadas COP",
              estimated_wompi_fees_cop:
                "Comisiones Wompi estimadas con IVA COP",
              wompi_sales_transactions:
                "Transacciones Wompi de ventas confirmadas",
              refunds_cop: "Devoluciones registradas COP",
              completed_refunds_cop: "Devoluciones completadas COP",

              wompi_approved_cop: "Cobros brutos Wompi COP",
              wompi_estimated_fee_cop: "Comisión e IVA Wompi estimados COP",
              wompi_estimated_net_cop: "Neto Wompi estimado COP",
              wompi_paid_tickets: "Boletas pagas Wompi",
              wompi_unassigned_cop: "Cobros Wompi sin boletas asignables COP",
              estimated_net_approved_cop: "Cobros netos estimados COP",
              estimated_average_order_cop: "Neto promedio por orden COP",
              tickets_per_order: "Entradas por orden",
              used: "Ingresos",
              attendance_percent: "Asistencia %",
              available: "Disponibles ahora",
              pending_orders: "Reservas vigentes",
              pending_tickets: "Entradas reservadas",
              expired_orders: "Órdenes vencidas",
              cancelled_orders: "Órdenes canceladas",
              review_orders: "Incidencias de pago",
              web_confirmation_percent: "Confirmación web %",
              registered_buyers: "Compradores con cuenta",
              unlinked_orders: "Órdenes sin cuenta",
              population: "Entradas de la audiencia",
              gender_provided: "Género informado",
              age_provided: "Edad informada",
              children: "Edad 0 a 12 declarada",
              teenagers: "Edad 13 a 17 declarada",
              cash_difference_cop: "Diferencias de caja COP",
              closed_cash_sessions: "Cierres de caja",
            }
          : kind === "gender" || kind === "ages"
            ? { label: "Categoría", count: "Entradas", percent: "Porcentaje %" }
            : kind === "wompi_phases"
              ? {
                  label: "Fase",
                  event: "Evento",
                  channel: "Canal",
                  quantity: "Boletas pagas",
                  unit_price_min_cop: "Precio individual COP",
                  gross_cop: "Cobro bruto Wompi COP",
                  estimated_fee_cop: "Comisión e IVA estimados COP",
                  estimated_net_cop: "Neto Wompi estimado COP",
                }
              : kind === "payments"
                ? {
                    label: "Medio",
                    payments: "Pagos aprobados",
                    amount_cop: "Cobro bruto aprobado COP",
                    estimated_net_cop: "Cobro neto estimado COP",
                  }
                : [
                      "phases",
                      "types",
                      "global_phases",
                      "global_types",
                      "phase_channels",
                      "global_phase_channels",
                      "type_channels",
                      "global_type_channels",
                    ].includes(kind)
                  ? lines
                  : kind === "events"
                    ? {
                        ...common,
                        year: "Año",
                        starts_at: "Inicio UTC",
                        capacity: "Aforo",
                        available: "Disponibles ahora",
                        committed: "Cupo comprometido",
                        occupancy: "Ocupación %",
                      }
                    : kind === "years"
                      ? {
                          ...common,
                          events: "Eventos",
                          change_percent: "Variación interanual %",
                        }
                      : common;
      return new Response(csv(rows, columns), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="pasecentral-analisis-${kind}.csv"`,
          "Cache-Control": "private, no-store",
        },
      });
    }
    return Response.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
