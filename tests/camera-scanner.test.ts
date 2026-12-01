import { it, expect, vi } from "vitest";
import {
  cameraCredential,
  cameraError,
  startCameraScanner,
} from "../src/lib/camera-scanner";
const credential = `pc:${"a".repeat(43)}`;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
function media() {
  const stop = vi.fn();
  return {
    stop,
    stream: { getTracks: () => [{ stop }] } as unknown as MediaStream,
  };
}
function video() {
  return { srcObject: null } as HTMLVideoElement;
}
it("solo acepta credenciales de boleta; no interpreta enlaces o contenido externo", () => {
  expect(cameraCredential(` ${credential}\n`)).toBe(credential);
  expect(cameraCredential("a".repeat(43))).toBe("a".repeat(43));
  for (const value of [
    "https://example.test/ticket",
    "javascript:alert(1)",
    "pc:short",
    "",
    "a".repeat(1001),
  ])
    expect(cameraCredential(value)).toBeNull();
  expect(
    cameraError(new DOMException("private detail", "NotAllowedError")),
  ).toContain("No se permitió");
});
it("libera la cámara si el permiso llega después de cerrar y nunca inicia decodificación", async () => {
  const m = media(),
    decode = vi.fn(),
    onRead = vi.fn();
  let grant!: (stream: MediaStream) => void;
  const stop = startCameraScanner(video(), onRead, vi.fn(), vi.fn(), {
    reader: async () => ({ decodeFromStream: decode }),
    getMedia: () =>
      new Promise((resolve) => {
        grant = resolve;
      }),
  });
  await tick();
  stop();
  grant(m.stream);
  await tick();
  expect(m.stop).toHaveBeenCalled();
  expect(decode).not.toHaveBeenCalled();
  expect(onRead).not.toHaveBeenCalled();
});
it("varios fotogramas del mismo QR producen una sola lectura y apagan el vídeo", async () => {
  const m = media(),
    onRead = vi.fn(),
    error = vi.fn(),
    decoderStop = vi.fn(),
    preview = video();
  startCameraScanner(preview, onRead, error, vi.fn(), {
    getMedia: async (constraints) => {
      expect(constraints.audio).toBe(false);
      return m.stream;
    },
    reader: async () => ({
      decodeFromStream: async (_stream, _video, callback) => {
        callback({ getText: () => credential });
        callback({ getText: () => credential });
        return { stop: decoderStop };
      },
    }),
  });
  await tick();
  expect(onRead).toHaveBeenCalledExactlyOnceWith(credential);
  expect(error).not.toHaveBeenCalled();
  expect(m.stop).toHaveBeenCalled();
  expect(decoderStop).toHaveBeenCalled();
  expect(preview.srcObject).toBeNull();
});
it("cierra también el decodificador que termina de iniciarse después del cierre", async () => {
  const m = media(),
    decoderStop = vi.fn(),
    ready = vi.fn(),
    onRead = vi.fn();
  let done!: (controls: { stop(): void }) => void;
  const stop = startCameraScanner(video(), onRead, vi.fn(), ready, {
    getMedia: async () => m.stream,
    reader: async () => ({
      decodeFromStream: () =>
        new Promise((resolve) => {
          done = resolve;
        }),
    }),
  });
  await tick();
  stop();
  done({ stop: decoderStop });
  await tick();
  expect(m.stop).toHaveBeenCalled();
  expect(decoderStop).toHaveBeenCalled();
  expect(ready).not.toHaveBeenCalled();
  expect(onRead).not.toHaveBeenCalled();
});
it("un QR ajeno no se entrega al flujo de venta/acceso y detiene la cámara", async () => {
  const m = media(),
    onRead = vi.fn(),
    error = vi.fn();
  startCameraScanner(video(), onRead, error, vi.fn(), {
    getMedia: async () => m.stream,
    reader: async () => ({
      decodeFromStream: async (_stream, _video, callback) => {
        callback({ getText: () => "https://example.test/" });
        return { stop() {} };
      },
    }),
  });
  await tick();
  expect(onRead).not.toHaveBeenCalled();
  expect(error).toHaveBeenCalledWith(expect.stringContaining("no corresponde"));
  expect(m.stop).toHaveBeenCalled();
});
it("permiso denegado o cámara ocupada muestran un mensaje sin confirmar lectura", async () => {
  for (const name of ["NotAllowedError", "NotReadableError", "NotFoundError"]) {
    const onRead = vi.fn(),
      error = vi.fn();
    startCameraScanner(video(), onRead, error, vi.fn(), {
      getMedia: async () => {
        throw new DOMException("private", name);
      },
      reader: async () => ({ decodeFromStream: vi.fn() }),
    });
    await tick();
    expect(onRead).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][0]).not.toContain("private");
  }
});
