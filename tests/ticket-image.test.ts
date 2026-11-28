import { afterEach, describe, expect, it, vi } from "vitest";
import { copyTicketImage, ticketPngBlob } from "../src/lib/ticket-image";
const header = "data:image/png;base64,iVBORw0KGgo=";
afterEach(() => vi.unstubAllGlobals());
describe("imagen PNG de boleta", () => {
  it("prepara blob PNG y rechaza otros formatos/URLs", async () => {
    const blob = ticketPngBlob(header);
    expect(blob.type).toBe("image/png");
    expect(blob.size).toBe(8);
    expect(() => ticketPngBlob("https://example.test/image.png")).toThrow(
      "no está disponible",
    );
    expect(() => ticketPngBlob("data:image/png;base64,aGVsbG8=")).toThrow(
      "no es válida",
    );
  });
  it("sin HTTPS no promete copia ni escribe otro contenido", async () => {
    vi.stubGlobal("window", { isSecureContext: false });
    await expect(copyTicketImage(header)).rejects.toThrow("Descargar imagen");
  });
  it("solo confirma una escritura PNG y traduce permiso denegado", async () => {
    const write = vi.fn(async (items: { data: Record<string, Blob> }[]) => {
      void items;
    });
    vi.stubGlobal("window", { isSecureContext: true });
    vi.stubGlobal("navigator", { clipboard: { write } });
    vi.stubGlobal(
      "ClipboardItem",
      class {
        constructor(public data: Record<string, Blob>) {}
      },
    );
    await copyTicketImage(header);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0][0].data["image/png"].type).toBe("image/png");
    write.mockRejectedValueOnce(new Error("Denied"));
    await expect(copyTicketImage(header)).rejects.toThrow("No se pudo copiar");
  });
});
