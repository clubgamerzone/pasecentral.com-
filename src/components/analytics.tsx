"use client";
import { useEffect, useState } from "react";
import { useApp, money, when, Empty } from "./app";
import type { Row } from "@/lib/db";
import type { analytics } from "@/lib/analytics";
import {
  BarChart,
  DonutChart,
  SalesTimeline,
  StatusTag,
  signedTone,
  type Tone,
} from "./analytics-charts";
type Result = Awaited<ReturnType<typeof analytics>>;
export const initialAnalyticsFilters = {
  event: "",
  compare: "",
  year: "",
  from: "",
  to: "",
  audience: "active",
};
export type AnalyticsUIFilters = typeof initialAnalyticsFilters;
export function analyticsQuery(f: AnalyticsUIFilters) {
  const p = new URLSearchParams();
  if (f.event)
    p.set(
      "events",
      [f.event, f.compare]
        .filter(Boolean)
        .filter((id, n, all) => all.indexOf(id) === n)
        .join(","),
    );
  for (const key of ["year", "from", "to", "audience"] as const)
    if (f[key]) p.set(key, f[key]);
  return p.toString();
}
type Column = {
  key: string;
  label: string;
  format?: "money" | "percent" | "date" | "price";
};
function AnalyticsTable({
  title,
  description,
  rows,
  columns,
  query,
  report,
  chartMetric,
}: {
  title: string;
  description?: string;
  rows: Row[];
  columns: Column[];
  query: string;
  report: string;
  chartMetric?: "quantity" | "estimated_net_sales_cop" | "gross_cop" | "used";
}) {
  return (
    <section className="panel" style={{ marginTop: 22 }}>
      <div className="panel-head">
        <h2>{title}</h2>
        <a
          className="btn small"
          href={`/api/analytics?${query}&format=csv&report=${report}`}
        >
          Descargar CSV
        </a>
      </div>
      {description && (
        <p className="helper" style={{ margin: "12px 0" }}>
          {description}
        </p>
      )}
      {!rows.length ? (
        <Empty>Aún no hay datos para estos filtros.</Empty>
      ) : (
        <>
          {report === "timeline" ? (
            <SalesTimeline rows={rows} />
          ) : report === "payments" &&
            rows.some((row) => row.amount_cop < 0) ? (
            <BarChart
              rows={rows}
              metric="amount_cop"
              monetary
              signed
              label={`Gráfico: ${title}`}
            />
          ) : report === "channels" || report === "payments" ? (
            <DonutChart
              rows={rows}
              metric={report === "payments" ? "amount_cop" : "total_tickets"}
              monetary={report === "payments"}
              label={`Distribución: ${title}`}
            />
          ) : (
            <BarChart
              rows={rows}
              metric={
                chartMetric ??
                (report === "years" ? "estimated_net_sales_cop" : "quantity")
              }
              monetary={
                chartMetric === "gross_cop" ||
                chartMetric === "estimated_net_sales_cop" ||
                report === "years"
              }
              signed={
                chartMetric === "estimated_net_sales_cop" || report === "years"
              }
              label={`Gráfico: ${title}`}
            />
          )}
          <details className="analytics-details">
            <summary>Ver tabla de datos: {title}</summary>
            <div className="table-wrap analytics-table">
              <table>
                <thead>
                  <tr>
                    {columns.map((c) => (
                      <th key={c.key}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, n) => (
                    <tr key={r.key ?? n}>
                      {columns.map((c) => (
                        <td
                          key={c.key}
                          className={
                            r[c.key] != null &&
                            (c.key === "estimated_net_sales_cop" ||
                              c.key === "change_percent")
                              ? `tone-${signedTone(Number(r[c.key]))}`
                              : c.key === "refunds_cop" && Number(r[c.key]) > 0
                                ? "tone-warning"
                                : undefined
                          }
                        >
                          {r[c.key] == null
                            ? ["capacity", "available"].includes(c.key)
                              ? "Sin límite"
                              : "—"
                            : c.format === "price"
                              ? r.unit_price_min_cop === r.unit_price_max_cop
                                ? money(r.unit_price_min_cop)
                                : `${money(r.unit_price_min_cop)} – ${money(r.unit_price_max_cop)}`
                              : c.format === "money"
                                ? money(r[c.key])
                                : c.format === "percent"
                                  ? `${r[c.key]}%`
                                  : c.format === "date"
                                    ? when(r[c.key])
                                    : r[c.key]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
function AnalysisFilters({
  compact,
  children,
}: {
  compact: boolean;
  children: React.ReactNode;
}) {
  return compact ? (
    <details className="viewer-analysis-filters">
      <summary>Filtrar por evento, fechas y audiencia</summary>
      {children}
    </details>
  ) : (
    children
  );
}
function DemographicBars({
  title,
  rows,
  total,
}: {
  title: string;
  rows: Result["gender"];
  total: number;
}) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      {title === "Género declarado por entrada" ? (
        <DonutChart rows={rows} label={title} />
      ) : (
        <BarChart rows={rows} metric="count" label={title} />
      )}
      <p className="helper">
        {total} entradas incluidas. Sin dato se muestra como categoría propia.
      </p>
    </section>
  );
}
export function AnalyticsPanel({
  filters,
  onChange,
}: {
  filters: AnalyticsUIFilters;
  onChange: (f: AnalyticsUIFilters) => void;
}) {
  const { data, refresh } = useApp();
  const [epoch, setEpoch] = useState(0),
    [rank, setRank] = useState<"quantity" | "estimated_net_sales_cop" | "used">(
      "quantity",
    ),
    [global, setGlobal] = useState(false);
  const query = analyticsQuery(filters),
    key = `${query}|${epoch}`;
  const [response, setResponse] = useState<{
    key: string;
    data: Result | null;
    error: string | null;
  }>({ key: "", data: null, error: null });
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch(`/api/analytics?${query}`, {
            signal: controller.signal,
            cache: "no-store",
          }),
          body = await res.json();
        if (!res.ok)
          throw new Error(
            body.error || "No se pudieron consultar los análisis",
          );
        if (!controller.signal.aborted)
          setResponse({ key, data: body, error: null });
      } catch (e) {
        if (!controller.signal.aborted)
          setResponse({ key, data: null, error: (e as Error).message });
      }
    })();
    return () => controller.abort();
  }, [query, key]);
  const managed = data.events.filter((e) =>
    data.permissions.analytics.includes(e.id),
  );
  const eventYear = (e: Row) =>
    new Date(e.starts_at).toLocaleDateString("sv-SE", {
      timeZone: "America/Bogota",
      year: "numeric",
    });
  const years = [...new Set(managed.map(eventYear))].sort().reverse(),
    options = managed.filter(
      (e) => !filters.year || eventYear(e) === filters.year,
    );
  const update = (field: keyof AnalyticsUIFilters, value: string) =>
    onChange({
      ...filters,
      [field]: value,
      ...(field === "year"
        ? { event: "", compare: "" }
        : field === "event"
          ? { compare: "" }
          : {}),
    });
  const loaded = response.key === key,
    r = loaded ? response.data : null;
  const columns: Column[] = [
    { key: "label", label: "Nombre" },
    { key: "orders", label: "Órdenes con cobro" },
    { key: "quantity", label: "Entradas vendidas" },
    { key: "online_quantity", label: "Online" },
    { key: "box_office_quantity", label: "Taquilla" },
    { key: "complimentary", label: "Cortesías" },
    { key: "total_tickets", label: "Entradas emitidas (histórico)" },
    { key: "gross_cop", label: "Total bruto", format: "money" },
    { key: "refunds_cop", label: "Devoluciones registradas", format: "money" },
    {
      key: "estimated_net_sales_cop",
      label: "Ventas netas estimadas",
      format: "money",
    },
  ];
  const lineColumns: Column[] = [
    { key: "label", label: "Nombre" },
    { key: "event", label: "Evento" },
    { key: "channel", label: "Canal" },
    { key: "quantity", label: "Vendidas (histórico)" },
    { key: "online_quantity", label: "Online" },
    { key: "box_office_quantity", label: "Taquilla" },
    { key: "active_tickets", label: "Vigentes" },
    { key: "unit_price_min_cop", label: "Precio individual", format: "price" },
    { key: "gross_cop", label: "Total bruto", format: "money" },
    {
      key: "estimated_net_sales_cop",
      label: "Ventas netas estimadas",
      format: "money",
    },
  ];
  const events = r
    ? [...r.events].sort(
        (a, b) =>
          Number(b[rank]) - Number(a[rank]) ||
          a.label.localeCompare(b.label, "es"),
      )
    : [];
  const s = r?.summary;
  const metricTones: Tone[] = s
    ? [
        signedTone(s.estimated_net_sales_cop),
        signedTone(s.sold_tickets),
        signedTone(s.wompi_approved_cop ?? 0),
      ]
    : [];
  return (
    <>
      <section className="panel" style={{ marginBottom: 22 }}>
        <div className="panel-head">
          <h2>Análisis de ventas y audiencia</h2>
          <button
            className="btn"
            onClick={() => {
              setEpoch((v) => v + 1);
              void refresh();
            }}
          >
            Actualizar análisis
          </button>
        </div>
        <AnalysisFilters compact={data.permissions.viewer_only}>
          <div className="form-grid" style={{ marginTop: 20 }}>
            <label className="field">
              <span>Año del evento</span>
              <select
                aria-label="Año del evento"
                value={filters.year}
                onChange={(ev) => update("year", ev.target.value)}
              >
                <option value="">Todos los años</option>
                {years.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Evento para análisis</span>
              <select
                aria-label="Evento para análisis"
                value={filters.event}
                onChange={(ev) => update("event", ev.target.value)}
              >
                <option value="">
                  {data.permissions.viewer_only
                    ? "Todos mis eventos asignados"
                    : "Todos los eventos"}
                </option>
                {options.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Comparar con otro evento</span>
              <select
                aria-label="Comparar con otro evento"
                disabled={!filters.event}
                value={filters.compare}
                onChange={(ev) => update("compare", ev.target.value)}
              >
                <option value="">Sin comparación adicional</option>
                {options
                  .filter((e) => e.id !== filters.event)
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              <span>Ventas desde</span>
              <input
                type="date"
                value={filters.from}
                onChange={(ev) => update("from", ev.target.value)}
              />
            </label>
            <label className="field">
              <span>Ventas hasta</span>
              <input
                type="date"
                value={filters.to}
                onChange={(ev) => update("to", ev.target.value)}
              />
            </label>
            <label className="field">
              <span>Audiencia que se analiza</span>
              <select
                aria-label="Audiencia que se analiza"
                value={filters.audience}
                onChange={(ev) => update("audience", ev.target.value)}
              >
                <option value="active">Entradas vigentes</option>
                <option value="used">Personas con ingreso registrado</option>
              </select>
            </label>
          </div>
          <div className="buttons" style={{ marginTop: 16 }}>
            <button
              className="btn"
              onClick={() => onChange({ ...initialAnalyticsFilters })}
            >
              Restablecer filtros
            </button>
            <a
              className="btn"
              href={`/api/analytics?${query}&format=csv&report=summary`}
            >
              Descargar resumen CSV
            </a>
          </div>
          <p className="helper" style={{ marginTop: 16 }}>
            Año según la fecha del evento. Ventas según su confirmación, en hora
            de Colombia. Los cupos muestran disponibilidad actual. Devoluciones
            corresponden a las órdenes de venta incluidas; no es utilidad ni
            conciliación bancaria.
          </p>
        </AnalysisFilters>
      </section>
      {!loaded ? (
        <p role="status">Cargando análisis del servidor…</p>
      ) : response.error ? (
        <div role="alert" className="notice">
          {response.error}
        </div>
      ) : r && s ? (
        <>
          {s.test_orders > 0 && (
            <details className="notice" style={{ marginBottom: 20 }}>
              <summary>
                {s.test_orders} compras de prueba excluidas de las ventas
                comerciales
              </summary>
              <p>Sus boletas y QR se conservan y siguen ocupando cupo.</p>
              <p>
                Cobros originales de pruebas: {money(s.test_approved_cop)}.
                Cobros aprobados totales, incluyendo pruebas:{" "}
                {money(s.total_approved_cop)}. No significa dinero abonado al
                banco. Caja y el CSV de pagos conservan todos los cobros.
              </p>
            </details>
          )}
          {data.environment !== "production" && (
            <div className="notice" style={{ marginBottom: 20 }}>
              Wompi está en modo de pruebas. Estos indicadores usan únicamente
              registros guardados en el servidor.
            </div>
          )}
          <div id="analytics-indicators" className="metrics analytics-metrics">
            {[
              ["Ventas netas estimadas", money(s.estimated_net_sales_cop)],
              ["Entradas vendidas", s.sold_tickets],
              ["Cobros brutos Wompi", money(s.wompi_approved_cop ?? 0)],
            ].map(([label, value], index) => (
              <article
                className={`metric analytics-metric tone-${metricTones[index]}`}
                key={label}
              >
                <div className="metric-top">{label}</div>
                <strong>{value}</strong>
                {index === 2 && (
                  <div className="helper" style={{ marginTop: 12 }}>
                    Total menos comisión e IVA (estimado):{" "}
                    <b>{money(s.wompi_estimated_net_cop ?? 0)}</b>
                    <br />
                    {s.wompi_paid_tickets ?? 0} boletas pagadas con Wompi
                  </div>
                )}
                {index === 1 && (
                  <div className="sales-channel-counts">
                    <span className="sales-online">
                      Online{" "}
                      <b>{(s.online_quantity ?? 0).toLocaleString("es-CO")}</b>
                    </span>
                    <span className="sales-box-office">
                      Taquilla{" "}
                      <b>
                        {(s.box_office_quantity ?? 0).toLocaleString("es-CO")}
                      </b>
                    </span>
                  </div>
                )}
              </article>
            ))}
          </div>
          <div className="analytics-visual-overview">
            <AnalyticsTable
              title="Evolución diaria de ventas"
              description="Ventas netas estimadas después de devoluciones y comisión Wompi con IVA, por día de confirmación en Colombia."
              rows={r.timeline}
              columns={[{ key: "label", label: "Fecha" }, ...columns.slice(1)]}
              query={query}
              report="timeline"
            />
            <AnalyticsTable
              title="Ventas por canal"
              description="Distribución de entradas emitidas: vendidas y cortesías. Las cortesías cuentan como entradas, sin generar ventas ni cobros. Incluye el histórico de entradas anuladas."
              rows={r.channels}
              columns={columns}
              query={query}
              report="channels"
            />
          </div>
          <section className="panel" style={{ marginTop: 22 }}>
            <div className="panel-head">
              <h2>Comparativa y ranking de eventos</h2>
              <label className="field">
                <span>Ordenar eventos por</span>
                <select
                  aria-label="Ordenar eventos por"
                  value={rank}
                  onChange={(ev) =>
                    setRank(
                      ev.target.value as
                        "quantity" | "estimated_net_sales_cop" | "used",
                    )
                  }
                >
                  <option value="quantity">Más entradas vendidas</option>
                  <option value="estimated_net_sales_cop">
                    Más ventas netas estimadas
                  </option>
                  <option value="used">Más ingresos registrados</option>
                </select>
              </label>
            </div>
            {events.some((e) => e.quantity > 0) && (
              <p className="notice" style={{ marginTop: 12 }}>
                Mayor venta en entradas:{" "}
                {r.events
                  .filter((e) => e.quantity === r.events[0].quantity)
                  .map((e) => e.label)
                  .join(" / ")}{" "}
                · {r.events[0].quantity} entradas por evento.
              </p>
            )}
            <AnalyticsTable
              title="Resultados por evento"
              rows={events}
              columns={[
                { key: "label", label: "Evento" },
                { key: "year", label: "Año" },
                { key: "quantity", label: "Vendidas" },
                { key: "online_quantity", label: "Online" },
                { key: "box_office_quantity", label: "Taquilla" },
                { key: "complimentary", label: "Cortesías" },
                { key: "gross_cop", label: "Total bruto", format: "money" },
                {
                  key: "estimated_net_sales_cop",
                  label: "Ventas netas estimadas",
                  format: "money",
                },
                { key: "used", label: "Ingresos" },
                { key: "capacity", label: "Aforo" },
                { key: "available", label: "Disponibles ahora" },
                {
                  key: "occupancy",
                  label: "Cupo comprometido",
                  format: "percent",
                },
              ]}
              query={query}
              report="events"
              chartMetric={rank}
            />
          </section>
          <AnalyticsTable
            title="Comparativa por año del evento"
            description="Variación frente al año anterior solo cuando existe una base de ventas mayor a cero."
            rows={r.years}
            columns={[
              { key: "label", label: "Año" },
              ...columns.slice(1),
              { key: "events", label: "Eventos" },
              {
                key: "change_percent",
                label: "Variación interanual",
                format: "percent",
              },
            ]}
            query={query}
            report="years"
          />
          <div className="filterbar" style={{ marginTop: 22 }}>
            <h2>Localidades y fases que más venden</h2>
            <label className="inline-check">
              <input
                type="checkbox"
                checked={global}
                onChange={(ev) => setGlobal(ev.target.checked)}
              />
              Consolidar nombres iguales entre eventos
            </label>
          </div>
          <AnalyticsTable
            title="Ventas por fase"
            description="Entradas con cobro; cortesías aparte. Neto estimado con comisiones y devoluciones repartidas proporcionalmente entre las líneas de cada compra. Al consolidar, se agrupan nombres iguales por canal."
            rows={global ? r.global_phases : r.phases}
            columns={lineColumns}
            query={query}
            report={global ? "global_phases" : "phases"}
          />
          <AnalyticsTable
            title="Ventas por localidad"
            description="Neto estimado: comisiones y devoluciones de cada compra repartidas proporcionalmente entre sus líneas, con redondeo al peso."
            rows={global ? r.global_types : r.types}
            columns={lineColumns.filter((c) => c.key !== "channel")}
            query={query}
            report={global ? "global_types" : "types"}
          />
          <AnalyticsTable
            title="Ventas por fase y canal"
            description="Cantidad y precio aplicado al comprar, separados por Online o Taquilla. Si un precio cambió, se conserva una fila por precio histórico. El neto de ventas descuenta devoluciones y comisión estimada."
            rows={global ? r.global_phase_channels : r.phase_channels}
            columns={lineColumns}
            query={query}
            report={global ? "global_phase_channels" : "phase_channels"}
          />
          <AnalyticsTable
            title="Ventas por localidad y canal"
            rows={global ? r.global_type_channels : r.type_channels}
            columns={lineColumns}
            query={query}
            report={global ? "global_type_channels" : "type_channels"}
          />
          <AnalyticsTable
            title="Boletas pagadas con Wompi por fase"
            description="Cobros aprobados en las fechas seleccionadas, asignados a boletas de ventas confirmadas. El neto resta comisión e IVA estimados; no descuenta devoluciones ni representa un abono bancario. La comisión fija se calcula por transacción, y se reparte entre sus boletas."
            rows={r.wompi_phases}
            columns={[
              { key: "label", label: "Fase" },
              { key: "event", label: "Evento" },
              {
                key: "unit_price_min_cop",
                label: "Precio individual",
                format: "price",
              },
              { key: "channel", label: "Canal" },
              { key: "quantity", label: "Boletas pagas" },
              { key: "gross_cop", label: "Cobro bruto Wompi", format: "money" },
              {
                key: "estimated_fee_cop",
                label: "Comisión e IVA estimados",
                format: "money",
              },
              {
                key: "estimated_net_cop",
                label: "Neto tras comisión e IVA (estimado)",
                format: "money",
              },
            ]}
            query={query}
            report="wompi_phases"
            chartMetric="gross_cop"
          />
          {!!s.wompi_unassigned_cop && (
            <p className="notice">
              Cobros Wompi sin boletas confirmadas asignables:{" "}
              {money(s.wompi_unassigned_cop)}. Se incluyen en el bruto Wompi,
              pero requieren revisión y no se cuentan como boletas pagas.
            </p>
          )}
          <AnalyticsTable
            title="Ventas por operador"
            description="La venta online se agrupa como canal; el comprador no se cuenta como vendedor."
            rows={r.operators}
            columns={columns}
            query={query}
            report="operators"
          />
          <AnalyticsTable
            title="Cobros por medio de pago"
            description="Cobros brutos aprobados por medio de pago y netos tras comisión e IVA estimados. Efectivo y transferencia manual no descuentan comisión Wompi. No resta devoluciones ni representa abonos bancarios; incluye cobros con incidencias, según fecha de aprobación."
            rows={r.payments}
            columns={[
              { key: "label", label: "Medio" },
              { key: "payments", label: "Pagos aprobados" },
              {
                key: "amount_cop",
                label: "Cobro bruto aprobado",
                format: "money",
              },
              {
                key: "estimated_net_cop",
                label: "Cobro neto estimado",
                format: "money",
              },
            ]}
            query={query}
            report="payments"
          />
          <AnalyticsTable
            title="Ventas por categoría de comprador"
            rows={r.categories}
            columns={columns}
            query={query}
            report="categories"
          />
          <section className="panel" style={{ marginTop: 22 }}>
            <h2>Composición del público</h2>
            <p style={{ margin: "14px 0" }}>
              {s.population} entradas incluidas · género informado en{" "}
              {s.gender_provided} · edad informada en {s.age_provided}.
            </p>
            <p className="helper">
              Datos voluntarios de cada asistente, no del comprador de toda la
              orden. Género y edad son variables distintas. Sin dato no
              significa que no haya mujeres, hombres o menores. Las entradas
              anteriores sin información aparecen como Sin dato.
            </p>
            <div className="buttons" style={{ marginTop: 14 }}>
              <a
                className="btn"
                href={`/api/analytics?${query}&format=csv&report=gender`}
              >
                CSV por género
              </a>
              <a
                className="btn"
                href={`/api/analytics?${query}&format=csv&report=ages`}
              >
                CSV por edad
              </a>
            </div>
            <p style={{ marginTop: 16 }}>
              0–12 años declarados: <b>{s.children}</b> · 13–17 años declarados:{" "}
              <b>{s.teenagers}</b>. El modo de ingreso registrado incluye
              entradas que ingresaron aunque fueran anuladas después.
            </p>
          </section>
          <div className="report-grid" style={{ marginTop: 22 }}>
            <DemographicBars
              title="Género declarado por entrada"
              rows={r.gender}
              total={s.population}
            />
            <DemographicBars
              title="Rangos de edad declarados"
              rows={r.ages}
              total={s.population}
            />
          </div>
          <section className="panel" style={{ marginTop: 22 }}>
            <h2>Lecturas de acceso en el período</h2>
            {!r.rejections.length ? (
              <Empty>Aún no hay lecturas para estos filtros.</Empty>
            ) : (
              <>
                <BarChart
                  label="Resultados de lecturas de acceso"
                  metric="count"
                  rows={r.rejections.map((row) => ({
                    ...row,
                    label:
                      (
                        {
                          accepted: "Aceptadas",
                          already_used: "Ya utilizadas",
                          cancelled: "Anuladas",
                          pending_transfer: "Entrega pendiente",
                          wrong_event: "Otro evento",
                          outside_admission_window: "Fuera de horario",
                          not_activated: "Sin activar",
                          unknown_ticket: "QR desconocido",
                          unauthorized: "Sin autorización",
                        } as Record<string, string>
                      )[row.key] ?? row.key,
                  }))}
                />
                {r.rejections.map((row) => (
                  <div className="summary-line" key={row.key}>
                    <span>
                      {(
                        {
                          accepted: "Ingreso aceptado",
                          pending_transfer: "Entrega pendiente de aceptación",
                          already_used: "Entrada ya utilizada",
                          cancelled: "Entrada anulada",
                          wrong_event: "Otro evento",
                          outside_admission_window:
                            "Fuera del horario de ingreso",
                          not_activated: "Sin activar",
                          unknown_ticket: "QR desconocido",
                          unauthorized: "Sin autorización",
                        } as Record<string, string>
                      )[row.key] ?? row.key}
                    </span>
                    <StatusTag
                      tone={
                        row.key === "accepted"
                          ? "good"
                          : row.key === "pending_transfer" ||
                              row.key === "already_used" ||
                              row.key === "outside_admission_window"
                            ? "warning"
                            : "bad"
                      }
                    >
                      {row.count}
                    </StatusTag>
                  </div>
                ))}
              </>
            )}
          </section>
          <p className="helper" style={{ marginTop: 20 }}>
            Actualizado: {when(r.generated_at)}. Los filtros de venta delimitan
            las entradas usadas para audiencia; las lecturas y cierres se
            filtran por su propia fecha.
          </p>
        </>
      ) : null}
    </>
  );
}
