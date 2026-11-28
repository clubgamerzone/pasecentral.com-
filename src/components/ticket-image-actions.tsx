"use client";
import { useRef, useState } from "react";
import { copyTicketImage } from "@/lib/ticket-image";
import type { Row } from "@/lib/db";

export function TicketImagesDialog({ tickets }: { tickets: Row[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const available = tickets.filter(
    (t) => !t.preprinted && t.status === "valid" && t.layout?.image,
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  return (
    <>
      <button
        className="btn"
        disabled={!available.length}
        onClick={() => {
          setSelected(available.map((t) => t.id));
          setMessage("");
          setError(false);
          dialog.current?.showModal();
        }}
      >
        Copiar boletas como imagen
      </button>
      <dialog
        ref={dialog}
        className="panel no-print"
        aria-label="Copiar boletas como imagen"
        style={{
          width: "min(680px, calc(100vw - 32px))",
          maxHeight: "85dvh",
          overflowY: "auto",
          boxSizing: "border-box",
        }}
      >
        <div
          className="buttons"
          style={{
            justifyContent: "space-between",
            position: "sticky",
            top: -1,
            background: "white",
            zIndex: 2,
            paddingBottom: 12,
          }}
        >
          <h3>Copiar boletas como imagen</h3>
          <button className="btn" onClick={() => dialog.current?.close()}>
            Cerrar
          </button>
        </div>
        <p>
          Selecciona las boletas que quieres copiar. Pega cada imagen
          manualmente en el chat que corresponda.
        </p>
        <p className="helper">
          Copia y pega una por una: cada copia reemplaza la imagen anterior del
          portapapeles. No se envían mensajes ni enlaces.
        </p>
        {message && <p role={error ? "alert" : "status"}>{message}</p>}
        {!available.length && <p>No hay boletas vigentes para copiar.</p>}
        {available.map((t) => (
          <section
            key={t.id}
            style={{ borderTop: "1px solid #d9e3e0", padding: "16px 0" }}
          >
            <label style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <input
                type="checkbox"
                style={{ width: 20, height: 20, flexShrink: 0, margin: 0 }}
                checked={selected.includes(t.id)}
                disabled={busy !== null}
                onChange={(e) =>
                  setSelected((ids) =>
                    e.target.checked
                      ? [...ids, t.id]
                      : ids.filter((id) => id !== t.id),
                  )
                }
              />
              Boleta {t.visible_number}
            </label>
            {selected.includes(t.id) && (
              <>
                <img
                  src={t.layout.image}
                  alt={`Vista previa de boleta ${t.visible_number}`}
                  style={{
                    display: "block",
                    width: "100%",
                    maxWidth: 320,
                    height: "auto",
                    margin: "16px auto",
                  }}
                />
                <button
                  className="btn primary"
                  disabled={busy !== null}
                  aria-label={`Copiar imagen de boleta ${t.visible_number}`}
                  onClick={async () => {
                    setBusy(t.id);
                    setMessage("");
                    setError(false);
                    try {
                      await copyTicketImage(t.layout.image);
                      setMessage(
                        `Boleta ${t.visible_number} copiada. Pégala en el chat antes de copiar otra.`,
                      );
                    } catch (reason) {
                      setError(true);
                      setMessage(
                        reason instanceof Error
                          ? reason.message
                          : "No se pudo copiar la imagen.",
                      );
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  {busy === t.id ? "Copiando…" : "Copiar imagen"}
                </button>
              </>
            )}
          </section>
        ))}
      </dialog>
    </>
  );
}
export function TicketImageActions({
  image,
  number,
}: {
  image: string;
  number: string;
}) {
  return (
    <div className="no-print" style={{ padding: "12px 18px" }}>
      <TicketImagesDialog
        tickets={[
          {
            id: number,
            visible_number: number,
            status: "valid",
            layout: { image },
          },
        ]}
      />
    </div>
  );
}
