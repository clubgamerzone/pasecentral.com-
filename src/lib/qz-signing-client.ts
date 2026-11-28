// QZ passes a SHA-256 digest to its signing callback, not the JSON request.
// Retain the preimage briefly so the server can authorize the actual operation.
export function qzSigningRequests() {
  const pending = new Map<string, string>();
  return {
    async hash(request: string) {
      if (!globalThis.crypto?.subtle)
        throw new Error(
          "La impresión directa requiere HTTPS en este navegador.",
        );
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(request),
      );
      const digest = Array.from(new Uint8Array(bytes), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
      if (pending.size >= 64) pending.delete(pending.keys().next().value!);
      pending.set(digest, request);
      return digest;
    },
    take(digest: string) {
      const request = pending.get(digest);
      pending.delete(digest);
      if (!request)
        throw new Error(
          "No se encontró la solicitud de impresión para firmar. Vuelve a conectar la impresora.",
        );
      return request;
    },
  };
}
