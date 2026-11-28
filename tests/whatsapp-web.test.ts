import { describe, it, expect } from "vitest";
import { whatsappWebUrl } from "../src/lib/whatsapp-web";
describe("compartir exclusivamente mediante WhatsApp Web", () => {
  it("prepara mensaje con acentos y enlace protegido sin alterar su fragmento", () => {
    const ticketUrl = "https://example.test/tickets/test-order#TEST-ONLY";
    const url = new URL(whatsappWebUrl("Noche & música", ticketUrl));
    expect(url.origin).toBe("https://web.whatsapp.com");
    expect(url.pathname).toBe("/send");
    expect(url.searchParams.get("text")).toContain("Noche & música");
    expect(url.searchParams.get("text")).toContain(ticketUrl);
    expect(url.searchParams.has("phone")).toBe(false);
  });
  it("no inventa acceso público si el servidor no devuelve enlace compartible", () => {
    const text = new URL(whatsappWebUrl("Evento")).searchParams.get("text");
    expect(text).toContain("Entradas de Pase Central");
    expect(text).not.toContain("/tickets/");
    expect(text).not.toContain("adjunto");
  });
});
