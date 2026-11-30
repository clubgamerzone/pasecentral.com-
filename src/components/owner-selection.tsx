"use client";
import { useEffect, useState } from "react";
import type { Row } from "@/lib/db";
import { Field, money, when } from "./app";
export function OwnerSelection({
  events,
  busy,
  revision,
  onPreview,
}: {
  events: Row[];
  busy: boolean;
  revision: number;
  onPreview: (operation: string, id: string) => Promise<void>;
}) {
  const [event, setEvent] = useState(""),
    [query, setQuery] = useState(""),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0),
    [result, setResult] = useState<Row | null>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!event) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      event,
      q: search,
      page: String(page),
    });
    void (async () => {
      setLoading(true);
      setError("");
      setResult(null);
      try {
        const r = await fetch(`/api/owner/maintenance?${params}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const b = await r.json();
        if (!r.ok) throw Error(b.error);
        setResult(b);
      } catch (e) {
        if (!controller.signal.aborted) setError((e as Error).message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [event, search, page, revision]);
  return (
    <section
      className="panel section-stack"
      style={{ marginTop: 20 }}
      aria-labelledby="maintenance-individual"
    >
      <h2 id="maintenance-individual">Ventas y boletas individuales</h2>
      <p>
        Selecciona una venta o una boleta específica. Estas acciones no
        reinician el evento completo.
      </p>
      <Field
        name="individual-event"
        label="Evento para ventas y boletas individuales"
      >
        <select
          id="individual-event"
          value={event}
          onChange={(e) => {
            setEvent(e.target.value);
            setPage(0);
            setResult(null);
          }}
        >
          <option value="">Selecciona un evento</option>
          {events.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>
      </Field>
      {event && (
        <>
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              setPage(0);
              setSearch(query.trim());
            }}
          >
            <Field
              name="individual-search"
              label="Buscar por comprador, correo, venta, número o serial"
              value={query}
              maxLength={150}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="actions">
              <button className="btn" disabled={loading}>
                Buscar
              </button>
            </div>
          </form>
          {loading && <p role="status">Cargando ventas y boletas…</p>}
          {error && (
            <p role="alert" className="notice danger">
              {error}
            </p>
          )}
          {result && !loading && (
            <>
              <h3>Ventas ({result.order_count})</h3>
              <p>
                Borrar una venta elimina sus boletas y registros de pago
                locales. No devuelve dinero en Wompi. Las demás ventas se
                conservan.
              </p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Venta y comprador</th>
                      <th>Fecha / estado</th>
                      <th>Total</th>
                      <th>Boletas</th>
                      <th>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.orders.map((o: Row) => (
                      <tr key={o.id}>
                        <td>
                          <strong>{o.buyer_name || "Sin nombre"}</strong>
                          <br />
                          {o.buyer_email}
                          <br />
                          <small>{o.id}</small>
                        </td>
                        <td>
                          {when(o.created_at)}
                          <br />
                          {o.status}
                        </td>
                        <td>{money(o.total_cop)}</td>
                        <td>{o.ticket_count}</td>
                        <td>
                          <button
                            className="btn danger small"
                            disabled={busy}
                            aria-label={`Revisar borrado de venta ${o.id}`}
                            onClick={() => void onPreview("delete_order", o.id)}
                          >
                            Borrar esta venta
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!result.orders.length && (
                  <p>No hay ventas con estos filtros.</p>
                )}
              </div>
              <h3>Boletas ({result.ticket_count})</h3>
              <p>
                Anular desactiva el QR y conserva el registro. Borrar retira la
                boleta; conserva la venta, su importe y el cupo comprado. Para
                retirar también la venta, usa su acción en la tabla anterior.
              </p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Boleta / localidad</th>
                      <th>Compra</th>
                      <th>Estado</th>
                      <th>Acciones individuales</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.tickets.map((t: Row) => (
                      <tr key={t.id}>
                        <td>
                          <strong>{t.visible_number}</strong>
                          <br />
                          {t.type_name}
                          <br />
                          <small>{t.security_serial}</small>
                        </td>
                        <td>
                          {t.buyer_name || "Sin nombre"}
                          <br />
                          <small>{t.order_id}</small>
                        </td>
                        <td>
                          {t.status === "valid"
                            ? "Válida"
                            : t.status === "used"
                              ? "Usada"
                              : "Anulada"}
                        </td>
                        <td>
                          <div className="actions">
                            <button
                              className="btn small"
                              disabled={busy || t.status === "cancelled"}
                              aria-label={`Anular boleta ${t.visible_number}`}
                              onClick={() =>
                                void onPreview("cancel_ticket", t.id)
                              }
                            >
                              Anular
                            </button>
                            <button
                              className="btn danger small"
                              disabled={busy}
                              aria-label={`Borrar boleta ${t.visible_number}`}
                              onClick={() =>
                                void onPreview("delete_ticket", t.id)
                              }
                            >
                              Borrar
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!result.tickets.length && (
                  <p>No hay boletas con estos filtros.</p>
                )}
              </div>
              <div className="actions">
                <button
                  className="btn"
                  disabled={page === 0 || busy}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Anterior
                </button>
                <span>Página {page + 1} · hasta 25 ventas y 25 boletas</span>
                <button
                  className="btn"
                  disabled={!result.has_more || busy}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Siguiente
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
