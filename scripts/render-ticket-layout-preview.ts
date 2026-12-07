import { renderTicketLayout } from "../src/lib/ticket-layout";
import { normalizeTicketArt } from "../src/lib/ticket-art";
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { ticketTextPath } from "../src/lib/ticket-font";
const art = await normalizeTicketArt(
  await readFile("docs/design/retrofest-composicion-bw-v1.png"),
);
const sample = {
  credential: "pc:muestra-sin-validez-0123456789abcdef0123456789",
  event_sequence: 42,
  visible_number: "PC-DEMO-000042",
  security_serial: "DEMO-AB12-CD34",
  type_name: "General",
  phase_name: "Preventa",
  unit_price_cop: 30000,
  status: "valid",
};
const layout = await renderTicketLayout(sample, {
  title: "Retrofest · MUESTRA",
  starts_at: "2026-12-20T01:00:00Z",
  venue_name: "Recinto de muestra",
  address: "Calle 00 # 00-00 · Ciudad",
  ticket_art_data_url: `data:image/png;base64,${art.toString("base64")}`,
  ticket_art_caption: "MUESTRA SIN VALIDEZ",
});
const paper = Buffer.from(layout.image.split(",")[1], "base64");
await writeFile("docs/design/boleta-datos-izquierda-qr-derecha.png", paper);
const image = await sharp(paper).resize({ width: 672 }).png().toBuffer();
const header = Buffer.from(
  `<svg width="800" height="930" xmlns="http://www.w3.org/2000/svg"><rect width="800" height="930" fill="#ecf2ef"/><g fill="#12372e">${ticketTextPath("Datos a la izquierda · QR a la derecha", 400, 42, 25, true, "middle")}${ticketTextPath("VISTA PREVIA · DATOS FICTICIOS · SIN VALIDEZ", 400, 69, 13, false, "middle")}</g><rect x="63" y="91" width="674" height="770" rx="3" fill="white" stroke="#bdcec6"/><path d="M64 476H736" stroke="#9dada5" stroke-dasharray="7 6"/><g fill="#456057">${ticketTextPath("70 × 80 mm · Dos tramos de 70 × 40 mm", 400, 899, 16, false, "middle")}</g></svg>`,
);
// Native renderer preview only: no real credential, purchase, cloud write or printer request.
await sharp(header)
  .composite([{ input: image, left: 64, top: 92 }])
  .png()
  .toFile("docs/design/boleta-datos-izquierda-qr-derecha-preview.png");
console.log("Preview saved with fictitious ticket and invalid sample QR");
