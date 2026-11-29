"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import { useApp, Heading, Field, money, when } from "./app";
import { OwnerSelection } from "./owner-selection";
import type { Row } from "@/lib/db";
const labels: Record<string, string> = {
  delete_order: "Borrar una venta y sus boletas",
  cancel_ticket: "Anular una boleta",
  delete_ticket: "Borrar una boleta",
  archive_event: "Archivar evento",
  restore_event: "Restaurar evento",
  cancel_tickets: "Anular todas las boletas",
  reset_event: "Reiniciar ventas y boletas a cero",
  delete_event: "Borrar evento y su operación",
  suspend_user: "Suspender acceso",
  restore_user: "Reactivar acceso",
  delete_user: "Eliminar cuenta de usuario",
};
const descriptions: Record<string, string> = {
  delete_order:
    "Borra únicamente esta venta, todas sus boletas y sus registros de pago y movimientos asociados. Conserva las otras ventas, las cajas y la configuración. No realiza devoluciones externas.",
  cancel_ticket:
    "Anula únicamente esta boleta. El QR dejará de permitir ingreso; conserva la venta y las demás boletas.",
  delete_ticket:
    "Borra únicamente esta boleta y su registro preimpreso asociado, si existe. Conserva las otras boletas, la venta, su importe y su cupo comprado. No devuelve dinero ni reduce las ventas; para eso debes borrar la venta completa.",
  archive_event:
    "Cierra ventas y acceso, y retira el evento del catálogo. Conserva su historial.",
  restore_event:
    "Devuelve el evento con ventas cerradas. Debes abrirlas desde su configuración.",
  cancel_tickets:
    "Anula boletas digitales y bloquea preimpresas sin activar. Cierra el evento. Conserva ventas y cobros.",
  reset_event:
    "Borra ventas, pagos registrados, boletas, lotes, accesos, entregas y cajas de este evento. Conserva configuración, localidades, precios, equipo e imágenes.",
  delete_event:
    "Borra la operación y la configuración del evento. No borra organizaciones ni cuentas.",
  suspend_user:
    "Impide entrar a la app sin borrar la cuenta o sus boletas. Es reversible.",
  restore_user: "Permite entrar de nuevo a una cuenta suspendida.",
  delete_user:
    "Elimina la cuenta de acceso y sus datos del perfil, retira permisos y anula entradas sin usar. Las operaciones conservan una referencia anónima a Cuenta eliminada.",
};
const countLabels: Record<string, string> = {
  orders: "Órdenes",
  tickets: "Boletas digitales",
  preprinted_tickets: "Boletas preimpresas",
  preprint_batches: "Lotes",
  payments: "Registros de pago",
  cash_sessions: "Cajas",
  cash_movements: "Movimientos de caja",
  check_in_attempts: "Lecturas de acceso",
  refunds: "Devoluciones registradas",
  delivery_jobs: "Entregas de boletas",
  account_notifications: "Avisos vinculados",
  ticket_transfers: "Regalos y transferencias",
};
export function OwnerMaintenance() {
  const { data, refresh } = useApp();
  const [list, setList] = useState<Row | null>(null),
    [event, setEvent] = useState(""),
    [user, setUser] = useState(""),
    [eventOp, setEventOp] = useState("archive_event"),
    [userOp, setUserOp] = useState("suspend_user"),
    [plan, setPlan] = useState<Row | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [typed, setTyped] = useState(""),
    [reason, setReason] = useState(""),
    [ack, setAck] = useState(false);
  const [revision, setRevision] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const load = useCallback(async () => {
    const r = await fetch("/api/owner/maintenance", { cache: "no-store" });
    const b = await r.json();
    if (!r.ok) throw Error(b.error);
    setList(b);
  }, []);
  useEffect(() => {
    if (!data.owner_maintenance) return;
    let active = true;
    fetch("/api/owner/maintenance", { cache: "no-store" })
      .then(async (r) => {
        const b = await r.json();
        if (!r.ok) throw Error(b.error);
        if (active) setList(b);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [data.owner_maintenance]);
  useEffect(() => {
    if (plan) dialog.current?.showModal();
  }, [plan]);
  async function preview(operation: string, target_id: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await fetch("/api/owner/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview", operation, target_id }),
      });
      const b = await r.json();
      if (!r.ok) throw Error(b.error);
      setTyped("");
      setReason("");
      setAck(false);
      setPlan(b);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function confirm() {
    if (!plan) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/owner/maintenance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm",
          plan_id: plan.id,
          confirmation: typed,
          reason,
        }),
      });
      const b = await r.json();
      if (!r.ok) throw Error(b.error);
      dialog.current?.close();
      setPlan(null);
      setMessage(
        "Operación completada. El respaldo cifrado y la auditoría quedaron guardados.",
      );
      await refresh();
      await load();
      setRevision((r) => r + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!data.owner_maintenance)
    return <p>No tienes acceso al mantenimiento del propietario.</p>;
  return (
    <>
      <Heading
        title="Mantenimiento del propietario"
        subtitle="Control exclusivo de tu cuenta principal de Pase Central."
      />
      <p className="notice">
        Estas acciones afectan datos reales. Primero revisa la vista previa.
        Cada ejecución conserva un respaldo cifrado y auditoría; no los elimina
        ni permite reutilizar consecutivos antiguos.
      </p>
      {error && !plan && (
        <p className="notice danger" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <OwnerSelection
        events={list?.events ?? []}
        busy={busy}
        revision={revision}
        onPreview={preview}
      />
      <div className="form-grid" style={{ marginTop: 20 }}>
        <section
          className="panel section-stack"
          aria-labelledby="maintenance-events"
        >
          <h2 id="maintenance-events">Acciones completas del evento</h2>
          <Field name="maintenance-event" label="Evento para mantenimiento">
            <select
              id="maintenance-event"
              value={event}
              onChange={(e) => setEvent(e.target.value)}
            >
              <option value="">Selecciona un evento</option>
              {list?.events.map((e: Row) => (
                <option key={e.id} value={e.id}>
                  {e.title}
                  {e.archived_at ? " (archivado)" : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field name="maintenance-event-operation" label="Acción del evento">
            <select
              id="maintenance-event-operation"
              value={eventOp}
              onChange={(e) => setEventOp(e.target.value)}
            >
              {[
                "archive_event",
                "restore_event",
                "cancel_tickets",
                "reset_event",
                "delete_event",
              ].map((op) => (
                <option value={op} key={op}>
                  {labels[op]}
                </option>
              ))}
            </select>
          </Field>
          <p>{descriptions[eventOp]}</p>
          <button
            className="btn danger"
            disabled={busy || !event}
            onClick={() => preview(eventOp, event)}
          >
            Revisar acción del evento
          </button>
        </section>
        <section
          className="panel section-stack"
          aria-labelledby="maintenance-users"
        >
          <h2 id="maintenance-users">Usuarios y cuentas</h2>
          <Field name="maintenance-user" label="Usuario para mantenimiento">
            <select
              id="maintenance-user"
              value={user}
              onChange={(e) => setUser(e.target.value)}
            >
              <option value="">Selecciona un usuario</option>
              {list?.users.map((u: Row) => (
                <option value={u.id} key={u.id}>
                  {u.name} · {u.email ?? "Sin correo"}
                  {u.suspended_at ? " (suspendido)" : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field name="maintenance-user-operation" label="Acción de la cuenta">
            <select
              id="maintenance-user-operation"
              value={userOp}
              onChange={(e) => setUserOp(e.target.value)}
            >
              {["suspend_user", "restore_user", "delete_user"].map((op) => (
                <option value={op} key={op}>
                  {labels[op]}
                </option>
              ))}
            </select>
          </Field>
          <p>{descriptions[userOp]}</p>
          <button
            className="btn danger"
            disabled={busy || !user}
            onClick={() => preview(userOp, user)}
          >
            Revisar acción de la cuenta
          </button>
        </section>
      </div>
      <section className="panel section-stack" style={{ marginTop: 20 }}>
        <h2>Respaldos de mantenimiento</h2>
        <p>
          Son archivos cifrados. Su recuperación requiere mantenimiento privado
          con la clave del servidor; no restauran transacciones externas ni una
          cuenta Auth eliminada.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Acción</th>
                <th>Fecha</th>
                <th>Respaldo</th>
              </tr>
            </thead>
            <tbody>
              {list?.history.map((h: Row) => (
                <tr key={h.id}>
                  <td>{labels[h.operation]}</td>
                  <td>{when(h.created_at)}</td>
                  <td>
                    <a
                      className="btn small"
                      href={`/api/owner/maintenance?backup=${h.id}`}
                    >
                      Descargar cifrado
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <dialog
        ref={dialog}
        className="panel capacity-dialog"
        aria-labelledby="maintenance-confirm-title"
        onClose={() => setPlan(null)}
      >
        {plan && (
          <form
            className="section-stack"
            onSubmit={(e) => {
              e.preventDefault();
              void confirm();
            }}
          >
            <h2 id="maintenance-confirm-title">{labels[plan.operation]}</h2>
            <p>
              <strong>{plan.title}</strong>
            </p>
            <p>{descriptions[plan.operation]}</p>
            <div className="table-wrap">
              <table>
                <tbody>
                  {Object.entries(plan.counts as Record<string, number>)
                    .filter(([key]) => countLabels[key])
                    .map(([key, n]) => (
                      <tr key={key}>
                        <th>{countLabels[key]}</th>
                        <td>{n}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {!["delete_user", "suspend_user", "restore_user"].includes(
              plan.operation,
            ) && (
              <p>
                Cobros aprobados registrados:{" "}
                <strong>{money(plan.approved_cop)}</strong>. El dinero cobrado
                en Wompi o en el banco no se devuelve por esta acción.
              </p>
            )}
            <p className="notice">
              La vista previa vence en 5 minutos. Si cambia la operación, debes
              revisarla de nuevo antes de confirmar.
            </p>
            <Field
              name="maintenance-reason"
              label="Motivo obligatorio"
              required
              minLength={5}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <label>
              Escribe exactamente: <strong>{plan.confirmation}</strong>
              <input
                aria-label="Frase de confirmación"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                required
              />
            </label>
            <label className="inline-check">
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
                required
              />
              <span>
                Revisé el alcance y entiendo el efecto de esta acción.
              </span>
            </label>
            {error && <p role="alert">{error}</p>}
            <div className="form-actions">
              <button
                className="btn"
                type="button"
                disabled={busy}
                onClick={() => dialog.current?.close()}
              >
                Volver sin cambios
              </button>
              <button
                className="btn danger"
                disabled={
                  busy ||
                  !ack ||
                  typed !== plan.confirmation ||
                  reason.trim().length < 5
                }
              >
                {busy ? "Ejecutando…" : "Confirmar acción"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
