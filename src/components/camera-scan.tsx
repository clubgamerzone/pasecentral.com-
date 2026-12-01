"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera } from "lucide-react";
import { MOBILE_CAMERA_QUERY, startCameraScanner } from "@/lib/camera-scanner";

function mobile() {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.(MOBILE_CAMERA_QUERY).matches &&
    typeof HTMLDialogElement !== "undefined" &&
    typeof HTMLDialogElement.prototype.showModal === "function"
  );
}
function subscribe(change: () => void) {
  const query = window.matchMedia?.(MOBILE_CAMERA_QUERY);
  if (query?.addEventListener) {
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }
  query?.addListener(change);
  return () => query?.removeListener(change);
}
export function CameraScanButton({
  onRead,
  purpose,
  disabled = false,
  onOpen,
}: {
  onRead: (value: string) => void;
  purpose: string;
  disabled?: boolean;
  onOpen?: () => void;
}) {
  const enabled = useSyncExternalStore(subscribe, mobile, () => false);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!enabled) {
      const timer = setTimeout(() => setOpen(false), 0);
      return () => clearTimeout(timer);
    }
  }, [enabled]);
  if (!enabled) return null;
  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className="btn camera-scan-button"
        disabled={disabled}
        onClick={() => {
          onOpen?.();
          setOpen(true);
        }}
      >
        <Camera size={19} />
        Escanear con cámara
      </button>
      {open && (
        <CameraDialog
          purpose={purpose}
          disabled={disabled}
          onClose={close}
          onRead={(value) => {
            close();
            onRead(value);
          }}
        />
      )}
    </>
  );
}

function CameraDialog({
  onRead,
  onClose,
  purpose,
  disabled,
}: {
  onRead: (value: string) => void;
  onClose: () => void;
  purpose: string;
  disabled: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    video = useRef<HTMLVideoElement>(null);
  const read = useRef(onRead),
    close = useRef(onClose);
  const [error, setError] = useState(""),
    [ready, setReady] = useState(false),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    read.current = onRead;
    close.current = onClose;
  }, [onRead, onClose]);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (disabled) {
      close.current();
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      setError("");
      setReady(false);
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError(
          "La cámara requiere HTTPS y un navegador compatible. Puedes usar el lector o el campo actual.",
        );
        return;
      }
      if (!navigator.onLine) {
        setError(
          "No tienes conexión. Conéctate a internet antes de escanear para activar o validar.",
        );
        return;
      }
      stop = startCameraScanner(
        video.current!,
        (value) => {
          if (!cancelled) read.current(value);
        },
        (message) => {
          if (!cancelled) {
            setReady(false);
            setError(message);
          }
        },
        () => {
          if (!cancelled) setReady(true);
        },
      );
    }, 0);
    let stop = () => {};
    const leave = () => {
      stop();
      close.current();
    };
    const visibility = () => {
      if (document.hidden) leave();
    };
    const offline = () => {
      stop();
      setReady(false);
      setError(
        "Se perdió la conexión. Conéctate a internet y reintenta; no se confirmó ninguna lectura nueva.",
      );
    };
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", leave);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      stop();
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", leave);
    };
  }, [attempt, disabled]);
  return (
    <dialog
      ref={dialog}
      className="panel camera-scan-dialog no-print"
      aria-labelledby="camera-scan-title"
      onCancel={onClose}
    >
      <h2 id="camera-scan-title">Escanear con cámara</h2>
      <p>{purpose}</p>
      <div className="camera-scan-preview">
        <video
          ref={video}
          muted
          playsInline
          autoPlay
          aria-label="Vista de la cámara para leer QR"
        />
      </div>
      {error ? (
        <p className="notice error" role="alert">
          {error}
        </p>
      ) : (
        <p role="status">
          {ready
            ? "Acerca el QR de la boleta. La cámara se cerrará al leerlo."
            : "Abriendo cámara… acepta el permiso del navegador."}
        </p>
      )}
      <p className="helper">
        La imagen se procesa en este dispositivo. El servidor confirma la
        activación o el ingreso; una lectura de cámara por sí sola no los
        confirma.
      </p>
      <div className="buttons">
        {error && (
          <button
            className="btn primary"
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
          >
            Reintentar cámara
          </button>
        )}
        <button className="btn" type="button" onClick={onClose}>
          Cerrar cámara
        </button>
      </div>
    </dialog>
  );
}
