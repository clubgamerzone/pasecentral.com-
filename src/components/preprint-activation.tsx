"use client";
import { useEffect, useRef, useState } from "react";
import { useApp, money, Field } from "./app";
import { preprintOrderSize } from "@/lib/preprint-sale";
import { browserId } from "@/lib/browser-id";
import { OpenCashDialog } from "./cash-opening";
export type ActivationTarget = {
  eventId: string;
  batchId: string;
  ticketIds: string[];
  name: string;
  unitPrice: number;
  selection?: boolean;
  complimentary?: boolean;
};
export function PreprintActivationDialog({
  target,
  onClose,
  onDone,
}: {
  target: ActivationTarget;
  onClose: () => void;
  onDone: () => void;
}) {
  const { data, run, busy } = useApp();
  const dialog = useRef<HTMLDialogElement>(null);
  const [key] = useState(browserId),
    [method, setMethod] = useState("cash"),
    [error, setError] = useState(""),
    [cash, setCash] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const session = data.sessions.find(
    (s) =>
      s.event_id === target.eventId &&
      s.operator_id === data.actor?.id &&
      !s.closed_at,
  );
  const orderSize = preprintOrderSize(
    data.events.find((e) => e.id === target.eventId)?.max_tickets_per_order,
    target.unitPrice,
  );
  return (
    <dialog
      ref={dialog}
      className="panel capacity-dialog no-print"
      aria-labelledby="preprint-activation-title"
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else onClose();
      }}
    >
      <h2 id="preprint-activation-title">
        {target.selection
          ? "Activar boletas seleccionadas"
          : target.ticketIds.length === 1
            ? "Activar boleta"
            : "Activar lote"}
      </h2>
      <p>
        <strong>{target.name}</strong>
      </p>
      <p>
        {target.complimentary ? (
          <>
            {target.ticketIds.length} boletas de <strong>Cortesía</strong> · sin
            cobro
          </>
        ) : (
          <>
            {target.ticketIds.length} boletas × {money(target.unitPrice)} ={" "}
            <strong>{money(target.unitPrice * target.ticketIds.length)}</strong>
          </>
        )}
      </p>
      <p className="notice">
        {target.complimentary
          ? "Esta acción registra cortesías sin cobro ni movimiento de caja."
          : "Esta acción registra las ventas y su cobro."}{" "}
        Conserva los números, seriales y QR impresos y habilita un ingreso por
        boleta. Imprimir no activa boletas.
      </p>
      <p>
        Se registrarán {Math.ceil(target.ticketIds.length / orderSize)} órdenes
        de hasta {orderSize} boletas, respetando el límite del evento. El
        {target.complimentary
          ? "valor de las órdenes será cero."
          : "importe total se registra una sola vez, distribuido entre esas órdenes."}
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          const values = new FormData(e.currentTarget);
          const result = await run(
            {
              action: "preprint_activate_selection",
              event_id: target.eventId,
              batch_id: target.batchId,
              ticket_ids: target.ticketIds,
              method: target.complimentary ? "complimentary" : method,
              reference: String(values.get("reference") ?? ""),
              verified:
                method === "transfer" && values.get("verified") === "on",
              confirmed: true,
              idempotency_key: key,
            },
            target.complimentary
              ? "Cortesías activadas sin cobro"
              : "Venta registrada y boletas activadas",
            setError,
          );
          if (result) onDone();
        }}
      >
        {!target.complimentary && (
          <Field name="activation_method" label="Medio del cobro">
            <select
              value={method}
              disabled={busy}
              onChange={(e) => setMethod(e.target.value)}
            >
              <option value="cash">Efectivo</option>
              <option value="transfer">Transferencia verificada</option>
            </select>
          </Field>
        )}
        {!target.complimentary && method === "transfer" && (
          <>
            <Field
              name="reference"
              label="Referencia de la transferencia"
              maxLength={300}
            />
            <label className="inline-check">
              <input name="verified" type="checkbox" required disabled={busy} />
              Verifiqué la transferencia por el importe total
            </label>
          </>
        )}
        {!target.complimentary && method === "cash" && !session && (
          <div className="notice">
            Abre tu caja de este evento antes de registrar efectivo.{" "}
            <button
              type="button"
              className="btn"
              onClick={() => setCash(true)}
              disabled={busy}
            >
              Abrir caja
            </button>
          </div>
        )}
        <label className="inline-check">
          <input type="checkbox" required disabled={busy} />
          {target.complimentary
            ? "Confirmo la entrega sin cobro y activación de"
            : "Confirmo el cobro total y la activación de"}{" "}
          {target.ticketIds.length} boletas
        </label>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <div className="buttons">
          <button
            className="btn primary"
            disabled={
              busy || (!target.complimentary && method === "cash" && !session)
            }
          >
            {busy
              ? "Registrando…"
              : target.complimentary
                ? "Activar cortesías sin cobro"
                : "Confirmar cobro y activar"}
          </button>
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            Cancelar
          </button>
        </div>
      </form>
      {cash && (
        <OpenCashDialog
          event={data.events.find((e) => e.id === target.eventId)!}
          onClose={() => setCash(false)}
        />
      )}
    </dialog>
  );
}
