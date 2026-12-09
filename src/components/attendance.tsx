"use client";
import { useEffect, useRef, useState } from "react";
import { useApp, Badge, when } from "./app";
import { browserId } from "@/lib/browser-id";
import type { Row } from "@/lib/db";

const initial = {
  channel: "",
  status: "valid",
  method: "",
  type_id: "",
  phase_id: "",
  search: "",
  page: 0,
};
export function PostEventAttendance({ eventId }: { eventId?: string }) {
  const { data, run, busy } = useApp();
  const events = data.events.filter((e) =>
    data.permissions.manage.includes(e.id),
  );
  const [event, setEvent] = useState(eventId ?? "");
  const [filters, setFilters] = useState(initial);
  const [loaded, setResult] = useState<{
    queryKey: string;
    rows: Row[];
    total: number;
    available: boolean;
  } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [loadError, setError] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [revision, setRevision] = useState(0);
  const [reason, setReason] = useState("");
  const [receipt, setReceipt] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<string | null>(null);
  const submitting = useRef(false);
  const queryKey = JSON.stringify([event, filters, revision]);
  const result = loaded?.queryKey === queryKey ? loaded : null;
  const error = loadError?.key === queryKey ? loadError.message : "";
  const loading = !!event && !result && !error;
  useEffect(() => {
    if (!event) return;
    const controller = new AbortController();
    const q = new URLSearchParams({
      ...filters,
      page: String(filters.page),
      event_id: event,
    });
    fetch(`/api/attendance?${q}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok)
          throw Error(body.error ?? "No se pudo consultar asistencia");
        return body;
      })
      .then((body) => {
        if (!controller.signal.aborted) setResult({ ...body, queryKey });
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError({ key: queryKey, message: e.message });
      });
    return () => controller.abort();
  }, [event, filters, revision, queryKey]);
  if (!events.length) return null;
  const title = events.find((e) => e.id === event)?.title;
  function change(name: string, value: string) {
    setSelected([]);
    setFilters((f) => ({ ...f, [name]: value, page: 0 }));
    setReceipt("");
  }
  const available =
    result?.rows.filter((t) => t.eligible).map((t) => t.id) ?? [];
  return (
    <section
      className="panel attendance-panel"
      aria-labelledby={`attendance-heading-${eventId ?? "all"}`}
    >
      <div className="section-stack">
        <div>
          <h2 id={`attendance-heading-${eventId ?? "all"}`}>
            Registrar asistencia posterior
          </h2>
          <p className="helper">
            Solo para personas cuyo ingreso conoces y no se escaneó. No autoriza
            una entrada ahora ni cambia ventas. Guarda quién lo registró, la
            fecha actual y el motivo; no inventa la hora de llegada.
          </p>
        </div>
        <div className="form-grid">
          {!eventId && (
            <label>
              Evento de la asistencia
              <select
                aria-label="Evento de la asistencia"
                value={event}
                onChange={(e) => {
                  setEvent(e.target.value);
                  setFilters(initial);
                  setSelected([]);
                  setReceipt("");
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
            </label>
          )}
          <label>
            Canal de la entrada
            <select
              aria-label="Canal de la entrada"
              value={filters.channel}
              onChange={(e) => change("channel", e.target.value)}
            >
              <option value="">Todos los canales</option>
              <option value="web">Online</option>
              <option value="box_office">Taquilla</option>
              <option value="complimentary">Cortesías</option>
            </select>
          </label>
          <label>
            Estado de la entrada
            <select
              aria-label="Estado de la entrada"
              value={filters.status}
              onChange={(e) => change("status", e.target.value)}
            >
              <option value="valid">Sin ingreso registrado</option>
              <option value="used">Con ingreso registrado</option>
              <option value="cancelled">Anuladas</option>
              <option value="">Todos los estados</option>
            </select>
          </label>
          <label>
            Medio de pago de la entrada
            <select
              aria-label="Medio de pago de la entrada"
              value={filters.method}
              onChange={(e) => change("method", e.target.value)}
            >
              <option value="">Todos los medios</option>
              <option value="checkout">Online Wompi</option>
              <option value="cash">Efectivo</option>
              <option value="transfer">Transferencia</option>
              <option value="complimentary">Cortesía</option>
            </select>
          </label>
          <label>
            Localidad de la entrada
            <select
              aria-label="Localidad de la entrada"
              value={filters.type_id}
              onChange={(e) => {
                setSelected([]);
                setFilters((f) => ({
                  ...f,
                  type_id: e.target.value,
                  phase_id: "",
                  page: 0,
                }));
              }}
            >
              <option value="">Todas las localidades</option>
              {data.types
                .filter((t) => t.event_id === event)
                .map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.name}
                    {t.active ? "" : " (inactiva)"}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Fase de la entrada
            <select
              aria-label="Fase de la entrada"
              value={filters.phase_id}
              onChange={(e) => change("phase_id", e.target.value)}
            >
              <option value="">Todas las fases</option>
              {data.phases
                .filter(
                  (p) =>
                    data.types.some(
                      (t) => t.id === p.ticket_type_id && t.event_id === event,
                    ) &&
                    (!filters.type_id || p.ticket_type_id === filters.type_id),
                )
                .map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name} · {p.channel}
                  </option>
                ))}
            </select>
          </label>
          <label className="full">
            Buscar boleta o comprador
            <input
              value={filters.search}
              maxLength={120}
              placeholder="Número, serial, nombre o correo"
              onChange={(e) => change("search", e.target.value)}
            />
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        {receipt && <p role="status">{receipt}</p>}
        {loading && <p role="status">Buscando entradas…</p>}
        {result && !result.available && (
          <p className="notice">
            Disponible después de finalizar el evento y su acceso. No se cambian
            sus horarios.
          </p>
        )}
        {result && (
          <>
            <div className="form-actions">
              <button
                type="button"
                className="btn"
                disabled={!result.available || busy || !available.length}
                onClick={() => setSelected(available)}
              >
                Seleccionar elegibles de esta página
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy || !selected.length}
                onClick={() => setSelected([])}
              >
                Quitar selección
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={
                  busy || loading || !result.available || !selected.length
                }
                onClick={() => {
                  setReason("");
                  pending.current = browserId();
                  dialog.current?.showModal();
                }}
              >
                Registrar asistencia ({selected.length})
              </button>
            </div>
            <p className="helper">
              {result.total} resultados · {selected.length} seleccionadas. Hasta
              50 por página. Cambiar filtros o página limpia la selección. Las
              boletas anuladas, usadas, de prueba o con entrega pendiente no se
              pueden registrar.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Seleccionar</th>
                    <th>Boleta / comprador</th>
                    <th>Localidad / fase</th>
                    <th>Canal</th>
                    <th>Asistencia</th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar ${t.visible_number}`}
                          checked={selected.includes(t.id)}
                          disabled={busy || !result.available || !t.eligible}
                          onChange={(e) =>
                            setSelected((ids) =>
                              e.target.checked
                                ? [...ids, t.id]
                                : ids.filter((id) => id !== t.id),
                            )
                          }
                        />
                      </td>
                      <td>
                        <b>{t.visible_number}</b>
                        <div>{t.buyer_name}</div>
                        <small>{t.buyer_email}</small>
                      </td>
                      <td>
                        {t.type_name}
                        <div className="helper">{t.phase_name}</div>
                      </td>
                      <td>
                        {{
                          web: "Online",
                          box_office: "Taquilla",
                          complimentary: "Cortesía",
                        }[t.channel as string] ?? t.channel}
                      </td>
                      <td>
                        <Badge status={t.status} />
                        {t.used_at && (
                          <div className="helper">
                            {t.recorded_after_event
                              ? "Registro posterior"
                              : "Ingreso registrado"}{" "}
                            · {when(t.used_at)}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!result.rows.length && (
                <p className="empty">No hay entradas con estos filtros.</p>
              )}
            </div>
            <div className="form-actions">
              <button
                type="button"
                className="btn"
                disabled={busy || filters.page === 0}
                onClick={() => {
                  setSelected([]);
                  setFilters((f) => ({ ...f, page: f.page - 1 }));
                }}
              >
                Anterior
              </button>
              <span>Página {filters.page + 1}</span>
              <button
                type="button"
                className="btn"
                disabled={busy || (filters.page + 1) * 50 >= result.total}
                onClick={() => {
                  setSelected([]);
                  setFilters((f) => ({ ...f, page: f.page + 1 }));
                }}
              >
                Siguiente
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy || loading}
                onClick={() => setRevision((r) => r + 1)}
              >
                Actualizar entradas
              </button>
            </div>
          </>
        )}
      </div>
      <dialog
        ref={dialog}
        className="attendance-dialog"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form
          className="section-stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (submitting.current) return;
            submitting.current = true;
            try {
              const r = await run(
                {
                  action: "post_event_attendance",
                  event_id: event,
                  ticket_ids: selected,
                  request_id: pending.current,
                  reason,
                },
                "Asistencia posterior registrada",
              );
              if (r) {
                dialog.current?.close();
                setSelected([]);
                setReceipt(
                  `${r.recorded} entradas registradas como asistencia posterior. Fecha de registro: ${when(r.recorded_at)}.`,
                );
                setRevision((n) => n + 1);
              }
            } finally {
              submitting.current = false;
            }
          }}
        >
          <h2>Confirmar asistencia posterior</h2>
          <p>
            <strong>{title}</strong> · {selected.length} entradas seleccionadas.
          </p>
          <p className="helper">
            Se marcarán como utilizadas. El registro será administrativo y
            tendrá la fecha actual; no se enviarán correos ni se modificarán
            pagos.
          </p>
          <label>
            Motivo de la asistencia posterior
            <textarea
              required
              minLength={10}
              maxLength={500}
              value={reason}
              disabled={busy}
              onChange={(e) => {
                setReason(e.target.value);
                pending.current = browserId();
              }}
            />
          </label>
          <label className="attendance-confirm">
            <input type="checkbox" required disabled={busy} />
            Confirmo que estas personas sí ingresaron al evento.
          </label>
          <div className="form-actions">
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              Cancelar
            </button>
            <button
              className="btn primary"
              disabled={busy || reason.trim().length < 10}
            >
              {busy ? "Registrando…" : "Confirmar asistencia"}
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
