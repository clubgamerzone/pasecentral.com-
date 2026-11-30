"use client";
import { useState } from "react";
import type { Row } from "@/lib/db";
import { Field } from "./app";
function LimitField({
  name,
  label,
  value,
}: {
  name: string;
  label: string;
  value?: number | null;
}) {
  const [enabled, setEnabled] = useState(value != null);
  return (
    <div className="field">
      <label className="event-option">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        {label}
      </label>
      {enabled ? (
        <Field
          name={name}
          label={
            name === "max_tickets_per_order"
              ? "Máximo por compra"
              : "Máximo de boletas activas por usuario"
          }
          type="number"
          min={1}
          max={1000000}
          required
          defaultValue={value ?? 5}
        />
      ) : (
        <>
          <input type="hidden" name={name} value="" />
          <small>Sin límite configurado</small>
        </>
      )}
    </div>
  );
}
export function PurchaseLimitFields({ event }: { event?: Row }) {
  return (
    <fieldset className="form-section full">
      <legend>Límites de compra de este evento</legend>
      <div className="form-grid">
        <LimitField
          name="max_tickets_per_order"
          label="Limitar boletas por compra"
          value={event?.max_tickets_per_order}
        />
        <LimitField
          name="max_active_tickets_per_user"
          label="Limitar boletas activas por usuario"
          value={event?.max_active_tickets_per_user}
        />
      </div>
      <p className="helper">
        El límite por compra suma todas las localidades y aplica online, en
        taquilla y a cortesías. El máximo por usuario cuenta boletas vigentes
        sin usar y reservas pendientes de pago de este evento, incluidos regalos
        aún no aceptados. También se verifica al aceptar regalos o
        transferencias.
      </p>
      <p className="helper">
        Las ventas anónimas de taquilla no se vinculan a una cuenta solo por
        escribir un correo. Cambiar estos límites no anula boletas existentes;
        los pagos pendientes se revisan de nuevo al confirmarse.
      </p>
    </fieldset>
  );
}
