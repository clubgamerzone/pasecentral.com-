"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePrintSettings } from "./print-options";
const key = "pasecentral.printer-connection.v1";
const changed = "pasecentral-printer-connection";
function read() {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(changed, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(changed, callback);
  };
}
export function usePrinterConnection() {
  const stored = useSyncExternalStore(subscribe, read, () => "");
  let direct = false;
  try {
    const saved = JSON.parse(stored);
    direct =
      !!process.env.NEXT_PUBLIC_QZ_PRINTER &&
      saved.mode === "qz" &&
      saved.printer === process.env.NEXT_PUBLIC_QZ_PRINTER;
  } catch {}
  function update(direct: boolean) {
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          mode: direct ? "qz" : "browser",
          printer: direct ? process.env.NEXT_PUBLIC_QZ_PRINTER : null,
        }),
      );
      window.dispatchEvent(new Event(changed));
    } catch {
      throw new Error(
        "No se pudo recordar la impresora. Permite guardar las preferencias de este sitio y vuelve a intentarlo.",
      );
    }
  }
  return [direct, update] as const;
}
export function PrinterConnection({
  direct,
  update,
  disabled,
}: {
  direct: boolean;
  update: (direct: boolean) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const [settings] = usePrintSettings();
  const [sampleSent, setSampleSent] = useState(false);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  return (
    <section
      className="panel printer-connection no-print"
      aria-label="Impresora de este puesto"
    >
      <div>
        <h3>Impresora de este puesto</h3>
        <p className="helper">
          {direct
            ? `Impresión directa · ${process.env.NEXT_PUBLIC_QZ_PRINTER}`
            : "Modo navegador · el destino se elige en el diálogo de impresión"}
        </p>
      </div>
      <button
        className="btn"
        disabled={disabled}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        Configurar impresora
      </button>
      {open && (
        <dialog
          ref={dialog}
          className="panel capacity-dialog printer-setup-dialog"
          aria-label="Configurar impresora de taquilla"
          onCancel={() => {
            if (!pending) setOpen(false);
          }}
        >
          <h2>Configurar impresora de taquilla</h2>
          <p>
            Elige cómo imprimir desde este equipo. La configuración se recuerda
            en este navegador.
          </p>
          <section className="form-section">
            <h3>Impresión directa</h3>
            <p>
              Una vez conectado el puesto, el botón Imprimir envía las boletas a
              la impresora configurada, sin buscarla en Chrome.
            </p>
            {process.env.NEXT_PUBLIC_QZ_PRINTER ? (
              <>
                <p>
                  <strong>Impresora:</strong>{" "}
                  {process.env.NEXT_PUBLIC_QZ_PRINTER}
                </p>
                <ol>
                  <li>Enciende la impresora y conecta su cable.</li>
                  <li>Abre QZ Tray en este computador.</li>
                  <li>
                    Pulsa Conectar impresora y acepta la autorización del
                    conector si aparece.
                  </li>
                </ol>
              </>
            ) : (
              <p className="notice">
                Este puesto aún necesita la activación inicial de impresión
                directa por el administrador. Mientras tanto puedes imprimir con
                el diálogo del navegador.
              </p>
            )}
            <p className="helper">
              Conectar comprueba el conector y la cola instalada; la salida del
              papel se confirma después de imprimir.
            </p>
            <button
              className="btn primary"
              disabled={pending || !process.env.NEXT_PUBLIC_QZ_PRINTER}
              onClick={async () => {
                setPending(true);
                setError("");
                try {
                  const { connectQZPrinter } = await import("@/lib/printer");
                  await connectQZPrinter();
                  update(true);
                  setOpen(false);
                } catch (reason) {
                  setError(
                    reason instanceof Error
                      ? reason.message
                      : "No se pudo conectar la impresora.",
                  );
                } finally {
                  setPending(false);
                }
              }}
            >
              {pending ? "Buscando impresora…" : "Conectar impresora"}
            </button>
            {direct && (
              <button
                className="btn"
                disabled={pending || sampleSent}
                onClick={async () => {
                  setPending(true);
                  setError("");
                  try {
                    const { QZTrayAdapter } = await import("@/lib/printer");
                    const response = await fetch("/api/printing/sample", {
                      method: "POST",
                    });
                    const document = await response.json();
                    if (!response.ok) throw new Error(document.error);
                    // Block repeats even if the connector loses its acknowledgement.
                    setSampleSent(true);
                    await new QZTrayAdapter().print(
                      document.tickets,
                      document.event,
                      settings,
                    );
                  } catch (reason) {
                    setError(
                      reason instanceof Error
                        ? reason.message
                        : "No se pudo enviar la prueba.",
                    );
                  } finally {
                    setPending(false);
                  }
                }}
              >
                {sampleSent
                  ? "Prueba solicitada · comprueba el papel"
                  : "Imprimir una prueba sin validez"}
              </button>
            )}
          </section>
          <section className="form-section">
            <h3>Diálogo del navegador</h3>
            <p>
              Chrome controla la lista y el destino. Comprueba el nombre de la
              impresora antes de imprimir. Si falta, usa la opción de imprimir
              con el diálogo del sistema.
            </p>
            <button
              className="btn"
              disabled={pending}
              onClick={() => {
                try {
                  update(false);
                  setOpen(false);
                } catch (reason) {
                  setError((reason as Error).message);
                }
              }}
            >
              Usar diálogo del navegador
            </button>
          </section>
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button
              className="btn"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Cerrar configuración
            </button>
          </div>
        </dialog>
      )}
    </section>
  );
}
