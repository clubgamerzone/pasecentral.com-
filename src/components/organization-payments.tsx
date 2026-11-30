"use client";
import { useEffect, useState } from "react";
import { useApp } from "./app";
import type { Row } from "@/lib/db";
function Merchant({ organization }: { organization: Row }) {
  const [data, setData] = useState<Row | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const url = `/api/organizations/${organization.id}/wompi`;
  useEffect(() => {
    let active = true;
    fetch(url)
      .then(async (response) => {
        const value = await response.json();
        if (!response.ok) throw new Error(value.error);
        if (active) setData(value);
      })
      .catch((error) => {
        if (active) setMessage(error.message);
      });
    return () => {
      active = false;
    };
  }, [url]);
  async function send(input: Row, form?: HTMLFormElement) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error);
      form?.reset();
      const refreshed = await fetch(url);
      const latest = await refreshed.json();
      if (!refreshed.ok) throw new Error(latest.error);
      setData(latest);
      setMessage(
        input.action === "save"
          ? "Llaves guardadas. Configura el webhook antes de activar."
          : input.action === "enable"
            ? "Pagos online activados para esta organización."
            : "Nuevas ventas online pausadas. Los pagos pendientes conservan su comercio.",
      );
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="panel section-stack"
      aria-labelledby={`merchant-${organization.id}`}
    >
      <h2 id={`merchant-${organization.id}`}>{organization.name}</h2>
      {!data ? (
        <p role="status">{message || "Cargando configuración…"}</p>
      ) : (
        <>
          <p className="notice">
            {data.environment === "prod"
              ? "Producción · pagos reales"
              : "Sandbox · pagos de prueba"}{" "}
            ·{" "}
            {data.mode === "account"
              ? `Activo: ${data.display_name}`
              : data.mode === "platform"
                ? "Comercio de Pase Central (configuración anterior)"
                : "Nuevas ventas online deshabilitadas"}
          </p>
          <p>
            Los eventos de esta organización usarán este comercio. El destino de
            una compra ya iniciada no cambia al actualizar las llaves.
          </p>
          <details>
            <summary>
              {data.account_id
                ? "Cambiar llaves del comercio"
                : "Conectar Wompi de esta organización"}
            </summary>
            <form
              className="section-stack"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                if (
                  confirm(
                    "Guardar pausará las nuevas ventas online hasta configurar el nuevo webhook y activar. Los pagos ya iniciados conservan su comercio. ¿Continuar?",
                  )
                )
                  void send(
                    {
                      action: "save",
                      ...Object.fromEntries(new FormData(form)),
                    },
                    form,
                  );
              }}
            >
              <label>
                Nombre del comercio
                <input
                  name="display_name"
                  required
                  maxLength={100}
                  placeholder="Ej. Carnavaleando en el Hipódromo"
                />
              </label>
              {[
                ["publicKey", "Llave pública"],
                ["privateKey", "Llave privada"],
                ["integritySecret", "Secreto de integridad"],
                ["eventsSecret", "Secreto de eventos"],
              ].map(([name, label]) => (
                <label key={name}>
                  {label}
                  <input
                    type="password"
                    name={name}
                    required
                    autoComplete="off"
                    minLength={12}
                    maxLength={250}
                    spellCheck={false}
                  />
                </label>
              ))}
              <p className="helper">
                Usa las cuatro llaves del mismo ambiente. Se cifran en el
                servidor y no se vuelven a mostrar. No compartas contraseñas de
                Wompi.
              </p>
              <button className="btn primary" disabled={busy}>
                Guardar llaves y preparar webhook
              </button>
            </form>
          </details>
          {data.webhook && (
            <section className="form-section section-stack">
              <h3>Webhook del comercio guardado</h3>
              <label>
                URL de eventos
                <input
                  readOnly
                  value={data.webhook}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
              <p className="helper">
                Copia esta URL en Wompi → Programadores → URL de eventos, en el
                ambiente indicado. Esta URL es fija para la organización. No
                regeneres llaves en Wompi mientras haya pagos pendientes;
                coordina ese cambio con el administrador de la plataforma.
                Verifica que las cuatro llaves pertenecen a este mismo comercio
                antes de activar.
              </p>
              {data.mode !== "account" && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (
                      confirm(
                        `¿Activar pagos nuevos con ${data.display_name} para ${organization.name}?`,
                      )
                    )
                      void send({
                        action: "enable",
                        account_id: data.account_id,
                        webhook_configured: true,
                      });
                  }}
                >
                  <label>
                    <input type="checkbox" required /> Confirmé el comercio y
                    guardé su webhook en Wompi
                  </label>
                  <button className="btn primary" disabled={busy}>
                    Activar este comercio
                  </button>
                </form>
              )}
            </section>
          )}
          {data.mode !== "disabled" && (
            <button
              className="btn"
              disabled={busy}
              onClick={() => {
                if (
                  confirm("¿Pausar nuevas ventas online de esta organización?")
                )
                  void send({ action: "pause" });
              }}
            >
              Pausar nuevas ventas online
            </button>
          )}
          {message && (
            <p className="notice" role="status">
              {message}
            </p>
          )}
        </>
      )}
    </section>
  );
}
export function OrganizationPayments() {
  const { data } = useApp();
  return (
    <div className="section-stack">
      <header>
        <h1>Pagos por organización</h1>
        <p>Cada organización recibe sus ventas en su propio comercio Wompi.</p>
      </header>
      {data.organizations.map((organization) => (
        <Merchant key={organization.id} organization={organization} />
      ))}
    </div>
  );
}
