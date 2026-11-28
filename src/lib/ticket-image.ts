export function ticketPngBlob(image: string) {
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image))
    throw new Error("La imagen de esta boleta no está disponible.");
  const raw = atob(image.slice(image.indexOf(",") + 1));
  const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  if (
    bytes.length < 8 ||
    ![137, 80, 78, 71, 13, 10, 26, 10].every(
      (value, index) => bytes[index] === value,
    )
  )
    throw new Error("La imagen de esta boleta no es válida.");
  return new Blob([bytes], { type: "image/png" });
}
export function copyTicketImage(image: string) {
  if (
    !window.isSecureContext ||
    !navigator.clipboard?.write ||
    typeof ClipboardItem === "undefined"
  )
    return Promise.reject(
      new Error(
        "Este navegador no permite copiar imágenes aquí. Usa Descargar imagen o abre Pase Central con HTTPS.",
      ),
    );
  // Keep write in the user gesture; do not fetch or await before clipboard.write.
  return navigator.clipboard
    .write([new ClipboardItem({ "image/png": ticketPngBlob(image) })])
    .catch(() => {
      throw new Error(
        "No se pudo copiar la imagen. Permite el acceso al portapapeles o usa Descargar imagen para adjuntarla en WhatsApp Web.",
      );
    });
}
export function downloadTicketImage(image: string, number: string) {
  const url = URL.createObjectURL(ticketPngBlob(image));
  const link = document.createElement("a");
  link.href = url;
  link.download = `boleta-${number.replace(/[^A-Za-z0-9_-]/g, "-")}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
