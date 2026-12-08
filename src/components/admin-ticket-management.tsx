"use client";
import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Row } from "@/lib/db";
import { useApp, Heading, Field, Badge, money, when } from "./app";
import { auditOperation } from "@/lib/audit-labels";

export function AdminTicketManagement({ orderId }: { orderId: string }) {
  const { data, run, busy, notify } = useApp();
  const [details, setDetails] = useState<Row | null>(null),
    [error, setError] = useState(""),
    [version, setVersion] = useState(0);
  const [qr, setQr] = useState<Row | null>(null),
    [loadingQr, setLoadingQr] = useState(false);
  const requestVersion = useRef(0);
  const invalidateRequests = useCallback(() => {
    requestVersion.current++;
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/admin/orders/${orderId}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error);
        if (!controller.signal.aborted) {
          setDetails(body);
          setError("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => {
      controller.abort();
      invalidateRequests();
    };
  }, [orderId, version, invalidateRequests]);
  function reload() {
    requestVersion.current++;
    setQr(null);
    setVersion((v) => v + 1);
  }
  async function showQr(ticketId: string) {
    const sequence = ++requestVersion.current;
    setLoadingQr(true);
    setQr(null);
    try {
      const res = await fetch(`/api/admin/tickets/${ticketId}/qr`, {
        method: "POST",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      if (sequence === requestVersion.current) setQr(body);
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setLoadingQr(false);
    }
  }
  if (!data.permissions.admin)
    return <p>No tienes acceso a esta administración.</p>;
  return (
    <>
      <Heading
        title="Administrar venta y entradas"
        subtitle="Acceso del administrador global · cambios registrados en auditoría"
      />
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {!details ? (
        <p role="status">Cargando transacciones y entregas…</p>
      ) : (
        <>
          <section className="panel">
            <h2>Orden {details.order.id.slice(0, 8).toUpperCase()}</h2>
            <p>
              {details.order.buyer_name || "Venta anónima"} ·{" "}
              {details.order.buyer_email || "Sin correo"}
            </p>
            <p>
              {money(details.order.total_cop)} ·{" "}
              <Badge status={details.order.status} /> ·{" "}
              {when(details.order.created_at)}
            </p>
            <div className="buttons">
              <Link
                className="btn"
                href={`/admin/events/${details.order.event_id}/orders`}
              >
                Ventas del evento
              </Link>
              <Link className="btn" href={`/tickets/${orderId}`}>
                Ver documentos e impresión
              </Link>
              <button className="btn" disabled={busy} onClick={reload}>
                Actualizar historial
              </button>
            </div>
          </section>
          <section
            className="panel"
            style={{ marginTop: 22 }}
            aria-label="Transacciones de la orden"
          >
            <h2>Transacciones y devoluciones</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Proveedor / medio</th>
                    <th>Transacción / referencia</th>
                    <th>Importe</th>
                    <th>Estado</th>
                    <th>Fecha</th>
                  </tr>
                </thead>
                <tbody>
                  {details.payments.map((p: Row) => (
                    <tr key={p.id}>
                      <td>
                        {p.provider} · {p.method}
                      </td>
                      <td>
                        {p.provider_transaction_id || p.reference || p.id}
                      </td>
                      <td>{money(p.amount_cop)}</td>
                      <td>
                        <Badge status={p.status} />
                      </td>
                      <td>{when(p.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!details.payments.length && <p>Sin pagos registrados.</p>}
            {!!details.paymentAttempts?.length && (
              <>
                <h3>Intentos de pago Wompi</h3>
                <p className="helper">
                  Cada intento conserva su historial. Solo el pago principal
                  confirma la venta; un pago adicional aprobado requiere
                  revisión sin emitir otras boletas.
                </p>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Transacción</th>
                        <th>Estado</th>
                        <th>Importe</th>
                        <th>Última comprobación</th>
                        <th>Revisión</th>
                      </tr>
                    </thead>
                    <tbody>
                      {details.paymentAttempts.map((p: Row) => (
                        <tr key={p.transaction_id}>
                          <td>{p.transaction_id}</td>
                          <td>
                            <Badge status={p.status} />
                          </td>
                          <td>{money(p.amount_cop)}</td>
                          <td>{when(p.last_seen_at)}</td>
                          <td>
                            {p.requires_review ? (
                              <strong className="notice error">
                                Pago aprobado por revisar
                              </strong>
                            ) : (
                              "Sin incidencia adicional"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {details.refunds.map((r: Row) => (
              <p key={r.id}>
                Devolución: {money(r.amount_cop)} · {r.status} · {r.reason} ·{" "}
                {r.external_reference || "Sin referencia externa"}
              </p>
            ))}
            <p className="helper">
              Anular una entrada o cancelar un regalo no devuelve dinero.
              Registra los reembolsos realizados desde Gestionar una orden en
              Ventas del evento.
            </p>
          </section>
          <section
            className="panel"
            style={{ marginTop: 22 }}
            aria-label="Entradas de la orden"
          >
            <h2>Entradas y titulares</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Boleta / localidad</th>
                    <th>Canal y correo de compra</th>
                    <th>Cuenta titular actual</th>
                    <th>Entrega pendiente</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {details.tickets.map((t: Row) => (
                    <tr key={t.id}>
                      <td>
                        {t.visible_number} · {t.type_name}
                        <div className="helper">
                          {t.security_serial} · versión QR{" "}
                          {t.credential_version}
                        </div>
                      </td>
                      <td>
                        {details.order.channel === "web"
                          ? "Online"
                          : details.order.channel === "box_office"
                            ? "Taquilla"
                            : "Cortesía"}
                        <div className="helper">
                          {details.order.buyer_email || "Sin correo de compra"}
                        </div>
                      </td>
                      <td>
                        {t.owner_name || "Sin cuenta vinculada"}
                        <div className="helper">{t.owner_email}</div>
                        {!t.owner_user_id && (
                          <div className="helper">
                            Un correo de compra o entrega no vincula
                            automáticamente una cuenta.
                          </div>
                        )}
                        {t.pending_recipient_email && (
                          <div className="helper">
                            Remitente mientras el regalo siga pendiente.
                          </div>
                        )}
                      </td>
                      <td>
                        {t.pending_recipient_email || "Sin entrega pendiente"}
                      </td>
                      <td>
                        <Badge status={t.status} />
                        {t.used_at && <div>{when(t.used_at)}</div>}
                      </td>
                      <td>
                        <div className="buttons">
                          <button
                            className="btn small"
                            disabled={busy || loadingQr}
                            onClick={() => void showQr(t.id)}
                          >
                            Ver QR {t.visible_number}
                          </button>
                          {t.status === "valid" && (
                            <button
                              className="btn small danger"
                              disabled={busy}
                              onClick={async () => {
                                const reason = prompt(
                                  "Motivo de anulación (mínimo 5 caracteres). No devuelve dinero:",
                                );
                                if (
                                  reason &&
                                  confirm(
                                    "¿Anular esta entrada? Su QR dejará de permitir ingreso.",
                                  )
                                ) {
                                  requestVersion.current++;
                                  setQr(null);
                                  if (
                                    await run(
                                      {
                                        action: "cancel_ticket",
                                        ticket_id: t.id,
                                        reason,
                                      },
                                      "Entrada anulada",
                                    )
                                  )
                                    reload();
                                }
                              }}
                            >
                              Anular {t.visible_number}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section
            className="panel"
            style={{ marginTop: 22 }}
            aria-label="Administración de regalos"
          >
            <h2>Regalos y transferencias</h2>
            <p>
              Corrige el destinatario, cancela la entrega o reenvía el correo
              sin ser titular de la entrada. Una corrección invalida los QR
              anteriores y crea una nueva entrega de 7 días que el nuevo
              destinatario debe aceptar con su correo confirmado.
            </p>
            {!details.transfers.length && (
              <p>Esta orden no tiene regalos ni transferencias.</p>
            )}
            {details.transfers.map((r: Row) => (
              <GiftEditor key={r.id} transfer={r} onChanged={reload} />
            ))}
          </section>
          <section className="panel" style={{ marginTop: 22 }}>
            <h2>Historial de correos</h2>
            {[...details.jobs, ...details.notifications]
              .sort(
                (a, b) =>
                  new Date(b.created_at).getTime() -
                  new Date(a.created_at).getTime(),
              )
              .map((j: Row) => (
                <p key={j.id}>
                  {j.recipient_email || details.order.buyer_email} ·{" "}
                  <Badge status={j.status} /> · {j.attempts} intento(s) ·{" "}
                  {when(j.created_at)}
                  {j.last_error && ` · ${j.last_error}`}
                </p>
              ))}
            <p className="helper">
              En cola o aceptado por el proveedor no confirma recepción en la
              bandeja del destinatario.
            </p>
          </section>
          <section className="panel" style={{ marginTop: 22 }}>
            <h2>Historial de operaciones</h2>
            {details.history.map((h: Row) => (
              <p key={h.id}>
                {when(h.created_at)} · {auditOperation(h.action).label} ·{" "}
                {h.safe_metadata?.reason || h.action}
              </p>
            ))}
          </section>
        </>
      )}
      {qr && <AdminQrDialog qr={qr} onClose={() => setQr(null)} />}
    </>
  );
}

function GiftEditor({
  transfer: r,
  onChanged,
}: {
  transfer: Row;
  onChanged: () => void;
}) {
  const { run, busy, notify } = useApp();
  const [working, setWorking] = useState(false);
  return (
    <article
      className="panel"
      style={{ marginTop: 16 }}
      aria-label={`Entrega a ${r.recipient_email}`}
    >
      <h3>
        {r.kind === "gift" ? "Regalo" : "Transferencia"} · {r.recipient_email}
      </h3>
      <p>
        Remitente: {r.from_name} · {r.ticket_ids.length} entrada(s) ·{" "}
        <Badge status={r.status} />
      </p>
      <p className="helper">
        Creada {when(r.created_at)} · Vence {when(r.expires_at)}
      </p>
      {r.kind === "gift" && ["pending", "expired"].includes(r.status) && (
        <DirectGiftAssignment transfer={r} onChanged={onChanged} />
      )}
      {["pending", "accepted"].includes(r.status) && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const values = new FormData(form);
            const intent =
              (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                "data-intent",
              ) || "correct";
            if (
              ["resend", "renew"].includes(intent) &&
              String(values.get("recipient_email")).trim().toLowerCase() !==
                r.recipient_email.toLowerCase()
            ) {
              notify(
                "Para enviar a otro correo, usa Corregir destinatario.",
                true,
              );
              return;
            }
            const confirmation =
              intent === "correct"
                ? "¿Cambiar el destinatario? Se revoca esta entrega y sus QR. El nuevo destinatario tendrá que aceptar. También afecta todas las entradas de esta entrega, incluso si pertenecen a otras órdenes."
                : intent === "cancel"
                  ? "¿Cancelar toda esta entrega y devolver las entradas al remitente con QR nuevos? No se devuelve dinero."
                  : intent === "renew"
                    ? "¿Invalidar los QR anteriores y enviar los nuevos al titular que ya aceptó?"
                    : "¿Volver a poner en cola el correo para este destinatario?";
            if (!confirm(confirmation)) return;
            setWorking(true);
            try {
              const action =
                intent === "correct"
                  ? "admin_gift_correct"
                  : intent === "cancel"
                    ? "admin_gift_cancel"
                    : "admin_gift_resend";
              if (
                await run(
                  {
                    action,
                    transfer_id: r.id,
                    reason: String(values.get("reason")),
                    ...(intent === "correct"
                      ? {
                          recipient_email: String(
                            values.get("recipient_email"),
                          ),
                        }
                      : {}),
                    ...(action === "admin_gift_resend"
                      ? { renew_qr: intent === "renew" }
                      : {}),
                  },
                  intent === "correct"
                    ? "Destinatario corregido; nueva aceptación en cola"
                    : "Operación registrada; revisa el historial de correos",
                )
              )
                onChanged();
            } finally {
              setWorking(false);
            }
          }}
        >
          <div className="form-grid">
            <Field
              name="recipient_email"
              label="Correo del destinatario"
              type="email"
              value={r.recipient_email}
              maxLength={254}
            />
            <Field
              name="reason"
              label="Motivo del cambio o reenvío"
              minLength={5}
              maxLength={300}
            />
          </div>
          <p className="helper">
            {r.status === "pending"
              ? "Pendiente de aceptación: el reenvío envía el aviso para aceptar, no un QR de ingreso."
              : "Aceptada: puedes reenviar el QR actual o renovarlo e invalidar el anterior. Corregir el correo revoca el acceso del titular anterior."}
          </p>
          <div className="buttons">
            <button
              className="btn primary"
              data-intent="correct"
              disabled={busy || working}
            >
              Corregir destinatario
            </button>
            <button
              className="btn"
              data-intent="resend"
              disabled={busy || working}
            >
              {r.status === "pending"
                ? "Reenviar aviso de aceptación"
                : "Reenviar QR al titular"}
            </button>
            {r.status === "accepted" && (
              <button
                className="btn"
                data-intent="renew"
                disabled={busy || working}
              >
                Renovar QR y reenviar
              </button>
            )}
            <button
              className="btn danger"
              data-intent="cancel"
              disabled={busy || working}
            >
              Cancelar entrega y devolver al remitente
            </button>
          </div>
        </form>
      )}
    </article>
  );
}

function DirectGiftAssignment({
  transfer: r,
  onChanged,
}: {
  transfer: Row;
  onChanged: () => void;
}) {
  const { data, run, busy } = useApp();
  return (
    <section
      className="panel"
      aria-label="Asignación directa a cuenta existente"
      style={{ marginBottom: 20 }}
    >
      <h4>Asignar a un usuario existente sin aceptación</h4>
      <p>
        Las entradas quedarán disponibles directamente en Mis entradas y se
        enviarán sus nuevos QR al correo confirmado de la cuenta. Se conserva la
        compra y el pago original; no se crea otra venta ni se envía una
        invitación de regalo.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          const user = data.people.find(
            (p) => p.id === values.get("recipient_user_id"),
          );
          if (!user) return;
          if (
            !confirm(
              `¿Asignar todas las entradas de este regalo a ${user.name} (${user.email}) sin aceptación? Los QR anteriores se invalidarán. La compra y el cobro original se conservan.`,
            )
          )
            return;
          const result = await run(
            {
              action: "admin_gift_assign",
              transfer_id: r.id,
              recipient_user_id: user.id,
              admission_age_confirmed:
                values.get("admission_age_confirmed") === "on",
              reason: String(values.get("assignment_reason")),
            },
            "Entradas asignadas directamente; QR nuevos en cola de envío",
          );
          if (result) onChanged();
        }}
      >
        <div className="form-grid">
          <Field
            name="recipient_user_id"
            label="Usuario existente para asignación directa"
          >
            <select name="recipient_user_id" required defaultValue="">
              <option value="">Selecciona una cuenta existente</option>
              {data.people
                .filter((p) => p.email)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.email}
                  </option>
                ))}
            </select>
          </Field>
          <Field
            name="assignment_reason"
            label="Motivo de la asignación directa"
            minLength={5}
            maxLength={300}
          />
        </div>
        <label className="inline-check">
          <input type="checkbox" name="admission_age_confirmed" required />
          Verifiqué la cuenta destinataria y que las personas que usarán estas
          entradas cumplen la edad mínima del evento.
        </label>
        <p className="helper">
          Solo regalos no aceptados con entradas vigentes y sin usar. La cuenta
          debe estar activa y tener su correo confirmado. También se respetan
          sus límites de entradas.
        </p>
        <button className="btn primary" disabled={busy}>
          Asignar entradas y enviar QR sin aceptación
        </button>
      </form>
    </section>
  );
}

function AdminQrDialog({ qr, onClose }: { qr: Row; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={onClose}
      aria-label={`QR administrativo ${qr.visible_number}`}
      className="panel"
    >
      <h2>{qr.visible_number}</h2>
      <p>
        <Badge status={qr.status} />
        {qr.pending ? " · Pendiente de aceptación: no autoriza ingreso" : ""}
      </p>
      {qr.status !== "valid" && (
        <p className="notice">
          Este QR no autoriza un nuevo ingreso: la entrada está utilizada o
          anulada.
        </p>
      )}
      <Image
        src={qr.image}
        alt={`QR de ${qr.visible_number}`}
        width={320}
        height={320}
        unoptimized
        style={{ maxWidth: "100%", height: "auto" }}
      />
      <p className="helper">
        Vista privada y auditada. No publiques este código.
      </p>
      <button className="btn" onClick={onClose}>
        Cerrar QR
      </button>
    </dialog>
  );
}
