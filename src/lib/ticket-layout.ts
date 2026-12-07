import sharp from "sharp";
import QRCode from "qrcode";
import type { Row } from "./db";
import { ticketCounter } from "./ticket-number";
import { ticketTextPath } from "./ticket-font";

function clipped(value: unknown, length: number) {
  const clean = String(value ?? "").replace(/[\r\n\t]/g, " ");
  return clean.length > length ? `${clean.slice(0, length - 1)}…` : clean;
}
export type TicketBitmap = { width: 560; height: 320; hex: string };
export type TicketLayout = {
  image: string;
  halves: [TicketBitmap, TicketBitmap];
};

// One design, rendered separately for digital documents and calibrated 203dpi ZPL.
export async function renderTicketLayout(
  ticket: Row,
  event: Row,
): Promise<TicketLayout> {
  const matrix = QRCode.create(ticket.credential, {
    errorCorrectionLevel: "M",
  }).modules;
  const modules = matrix.size;
  const scale = Math.min(4, Math.floor(176 / (modules + 8)));
  if (scale < 3) throw new Error("El QR requiere un papel más grande");
  const qr = await QRCode.toBuffer(ticket.credential, {
    scale,
    margin: 4,
    errorCorrectionLevel: "M",
  });
  const qrSize = (modules + 8) * scale;
  const qrX = 352 + (176 - qrSize) / 2;
  const qrY = 53 + (176 - qrSize) / 2;
  const qrImage = `<image x="${qrX}" y="${qrY}" width="${qrSize}" height="${qrSize}" href="data:image/png;base64,${qr.toString("base64")}"/>`;
  // Native module geometry avoids magnifying the small thermal QR bitmap.
  const qrPaths: string[] = [];
  for (let row = 0; row < modules; row++)
    for (let col = 0; col < modules; col++)
      if (matrix.get(row, col))
        qrPaths.push(
          `M${qrX + (col + 4) * scale} ${qrY + (row + 4) * scale}h${scale}v${scale}h-${scale}z`,
        );
  const digitalQr = `<path fill="black" d="${qrPaths.join("")}"/>`;
  const date = new Date(event.starts_at);
  const day = date.toLocaleDateString("es-CO", {
    timeZone: "America/Bogota",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const hour = date.toLocaleTimeString("es-CO", {
    timeZone: "America/Bogota",
    hour: "2-digit",
    minute: "2-digit",
  });
  const courtesy = ticket.complimentary === true && ticket.unit_price_cop === 0;
  const price = Number(ticket.unit_price_cop ?? 0).toLocaleString("es-CO");
  const text = (
    x: number,
    y: number,
    size: number,
    value: unknown,
    bold = false,
    anchor = "start",
    max = 70,
    maxWidth?: number,
  ) => ticketTextPath(clipped(value, max), x, y, size, bold, anchor, maxWidth);
  const line = (y: number) =>
    `<path d="M56 ${y}H536" stroke="black" stroke-width="1.5"/>`;
  const id = (y: number) =>
    text(56, y, 17, ticket.visible_number, true, "start", 32) +
    text(
      56,
      y + 20,
      13,
      `Serial: ${ticket.security_serial}`,
      false,
      "start",
      38,
    );
  const art = event.ticket_art_data_url;
  const counter = ticketCounter(ticket.event_sequence);
  if (art && !/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(art))
    throw new Error("Arte de boleta inválido");
  const status =
    ticket.status === "valid" ||
    (ticket.preprinted === true && ticket.status === "stock")
      ? ""
      : `<rect x="56" y="103" width="480" height="31" fill="white"/>${text(296, 126, 18, ticket.status === "used" ? "ENTRADA UTILIZADA" : "ENTRADA ANULADA", true, "middle")}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="640" viewBox="0 0 560 640"><rect width="560" height="640" fill="white"/><g fill="black">
 ${text(56, 24, 17, "PASE CENTRAL", true)}${counter ? text(536, 11, 9, "CONTROL DE INGRESO", true, "end") + text(536, 30, 19, `BOLETA N.º ${counter}`, true, "end") : text(536, 24, 12, "CONTROL DE INGRESO", true, "end")}${line(35)}
 ${qrImage}
 ${text(56, 65, 21, String(ticket.type_name).toUpperCase(), true, "start", 22, 270)}
 ${text(56, 87, 13, String(ticket.phase_name ?? "").toUpperCase(), false, "start", 30, 270)}
 ${text(56, 135, courtesy ? 29 : 35, courtesy ? "CORTESÍA" : `$ ${price}`, true)}${text(56, 163, 11, "LUGAR", true)}
 ${text(56, 185, 16, event.venue_name, true, "start", 30, 270)}${text(56, 206, 13, event.address, false, "start", 38, 270)}
 ${line(232)}${id(255)}${text(536, 269, 12, ticket.preprinted ? (courtesy ? "ACTIVAR ANTES DE INGRESAR" : "ACTIVAR AL VENDER") : "UN SOLO INGRESO", true, "end")}${status}
 ${art ? `<image x="56" y="330" width="480" height="112" preserveAspectRatio="xMidYMid meet" href="${art}"/>` : text(296, 391, 26, event.title, true, "middle", 34)}
 ${text(296, 451, 10, "ENTRADA DE ACCESO · NO ES DOCUMENTO FISCAL", false, "middle")}
 ${text(56, 465, 11, "FECHA", true)}${text(56, 487, 18, day, true)}${text(356, 465, 11, "INICIO", true)}${text(356, 487, 18, hour, true)}
 ${line(500)}${text(56, 523, 18, event.venue_name, true, "start", 45)}${text(56, 546, 15, event.address, false, "start", 52)}
 ${line(557)}${id(580)}${text(536, 596, 12, event.ticket_art_caption ?? "VIVE EL MOMENTO", true, "end")}
 </g></svg>`;
  const { data, info } = await sharp(Buffer.from(svg))
    .flatten({ background: "white" })
    .grayscale()
    .threshold(170)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const stride = info.width * info.channels;
  const halves = [0, 320].map((top) => {
    const bytes = Buffer.alloc(70 * 320);
    for (let y = 0; y < 320; y++)
      for (let x = 0; x < 560; x++)
        if (data[(top + y) * stride + x * info.channels] < 128)
          bytes[y * 70 + (x >> 3)] |= 128 >> (x % 8);
    return {
      width: 560 as const,
      height: 320 as const,
      hex: bytes.toString("hex").toUpperCase(),
    };
  }) as [TicketBitmap, TicketBitmap];
  // 2240x2560 (~813dpi at 70x80mm), generated from glyph outlines, not upscaled
  // from the thresholded thermal image. Preserve antialiasing for small text.
  const png = await sharp(Buffer.from(svg.replace(qrImage, digitalQr)), {
    density: 288,
  })
    .flatten({ background: "white" })
    .grayscale()
    .png({ palette: true, colours: 16, dither: 0, effort: 3 })
    .toBuffer();
  return { image: `data:image/png;base64,${png.toString("base64")}`, halves };
}
