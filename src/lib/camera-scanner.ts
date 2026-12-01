// QR decoding stays in the browser. No frames, photos or decoded values are logged.
export const MOBILE_CAMERA_QUERY = "(max-width: 700px) and (pointer: coarse)";
export function cameraCredential(value: string) {
  const text = value.trim();
  return /^(?:pc:)?[A-Za-z0-9_-]{43}$/.test(text) ? text : null;
}
export function cameraError(error: unknown) {
  const name = error instanceof Error ? error.name : "";
  if (
    ["NotAllowedError", "PermissionDeniedError", "SecurityError"].includes(name)
  )
    return "No se permitió usar la cámara. Revisa el permiso de cámara de este sitio en tu navegador y vuelve a intentarlo.";
  if (["NotFoundError", "DevicesNotFoundError"].includes(name))
    return "No se encontró una cámara disponible en este dispositivo.";
  if (["NotReadableError", "TrackStartError", "AbortError"].includes(name))
    return "No se pudo abrir la cámara. Cierra otras aplicaciones que la estén usando y vuelve a intentarlo.";
  return "No se pudo iniciar la lectura con cámara. Puedes reintentar o usar el campo del lector.";
}

type Controls = { stop(): void | Promise<void> };
type Reader = {
  decodeFromStream(
    stream: MediaStream,
    video: HTMLVideoElement,
    callback: (
      result: { getText(): string } | undefined,
      error?: unknown,
    ) => void,
  ): Promise<Controls>;
};
type Dependencies = {
  getMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  reader: () => Promise<Reader>;
};
// Return cleanup immediately, even while permission or the decoder is pending.
export function startCameraScanner(
  video: HTMLVideoElement,
  onRead: (value: string) => void,
  onError: (message: string) => void,
  onReady: () => void,
  dependencies: Dependencies = {
    getMedia: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
    reader: async () => {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      return new BrowserQRCodeReader(undefined, {
        delayBetweenScanAttempts: 150,
        delayBetweenScanSuccess: 300,
      });
    },
  },
) {
  let stopped = false,
    completed = false;
  let stream: MediaStream | undefined, controls: Controls | undefined;
  const stopControls = (value?: Controls) => {
    try {
      const pending = value?.stop();
      if (pending) void pending.catch(() => {});
    } catch {
      /* Release owned tracks even if decoder cleanup fails. */
    }
  };
  const stop = () => {
    stopped = true;
    stopControls(controls);
    stream?.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  };
  void (async () => {
    try {
      const reader = await dependencies.reader();
      if (stopped) return;
      stream = await dependencies.getMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      if (stopped) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const active = await reader.decodeFromStream(stream, video, (result) => {
        if (stopped || completed || !result) return;
        completed = true;
        const value = cameraCredential(result.getText());
        stop();
        if (value) onRead(value);
        else
          onError(
            "Este QR no corresponde a una boleta de Pase Central. Reintenta con el QR de la entrada.",
          );
      });
      controls = active;
      if (stopped) {
        stopControls(active);
        return;
      }
      onReady();
    } catch (error) {
      if (stopped) return;
      stop();
      onError(cameraError(error));
    }
  })();
  return stop;
}
