"use client";
import { useState } from "react";
import { copyTicketImage, downloadTicketImage } from "@/lib/ticket-image";
export function TicketImageActions({
  image,
  number,
}: {
  image: string;
  number: string;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState(false);
  return (
    <div className="no-print" style={{ padding: "12px 18px" }}>
      <div className="buttons">
        <button
          className="btn small"
          disabled={busy}
          aria-label={`Copiar imagen de boleta ${number}`}
          onClick={async () => {
            setBusy(true);
            setMessage("");
            setError(false);
            try {
              await copyTicketImage(image);
              setMessage("Imagen copiada. Pégala en WhatsApp Web con Ctrl+V.");
            } catch (reason) {
              setError(true);
              setMessage(
                reason instanceof Error
                  ? reason.message
                  : "No se pudo copiar. Usa Descargar imagen para adjuntarla en WhatsApp Web.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Copiando…" : "Copiar imagen"}
        </button>
        <button
          className="btn small"
          aria-label={`Descargar imagen de boleta ${number}`}
          onClick={() => {
            try {
              downloadTicketImage(image, number);
              setError(false);
              setMessage("Adjunta la imagen desde Descargas en WhatsApp Web.");
            } catch (reason) {
              setError(true);
              setMessage((reason as Error).message);
            }
          }}
        >
          Descargar imagen
        </button>
      </div>
      {message && (
        <p className="helper" role={error ? "alert" : "status"}>
          {message}
        </p>
      )}
    </div>
  );
}
