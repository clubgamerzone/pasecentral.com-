import type { Row } from "./db";
import {
  DEFAULT_PRINT_SETTINGS,
  parsePrintSettings,
  type PrintSettings,
} from "./print-settings";
import { ticketZpl, assertTicketLayout } from "./ticket-zpl";
import { qzSigningRequests } from "./qz-signing-client";
import {
  qzSigningQueue,
  QzPrintInterrupted,
  type PrintProgress,
} from "./qz-signing-queue";
const signingRequests = qzSigningRequests();
const signingQueue = qzSigningQueue();
export interface PrinterAdapter {
  print(tickets: Row[], event: Row, settings?: PrintSettings): Promise<void>;
}
export class BrowserPrintAdapter implements PrinterAdapter {
  async print() {
    window.print();
  }
}
export async function connectQZPrinter() {
  const printer = process.env.NEXT_PUBLIC_QZ_PRINTER;
  if (!printer)
    throw new Error(
      "La impresión directa todavía no está activada para este puesto. Puedes usar el diálogo del navegador mientras se configura.",
    );
  const qz = (await import("qz-tray")).default;
  // QZ's declaration types this callback incorrectly; the SDK accepts a
  // string => string | Promise<string> SHA-256 hasher (see setSha256Type).
  qz.api.setSha256Type(
    signingRequests.hash as unknown as Parameters<
      typeof qz.api.setSha256Type
    >[0],
  );
  qz.security.setCertificatePromise(
    (resolve, reject) => {
      // A normal executor is required here: QZ calls async functions without
      // resolve/reject arguments. Never fall back to an anonymous connection.
      fetch("/api/printing/certificate")
        .then(async (res) => {
          if (!res.ok) throw new Error("Certificado QZ no configurado");
          return res.text();
        })
        .then(resolve)
        .catch((e) => reject(e instanceof Error ? e.message : String(e)));
    },
    { rejectOnFailure: true },
  );
  qz.security.setSignatureAlgorithm("SHA512");
  qz.security.setSignaturePromise((data) => async (resolve, reject) => {
    try {
      const request = signingRequests.take(data);
      resolve(await signingQueue.sign(request));
    } catch (e) {
      reject(e instanceof Error ? e.message : String(e));
    }
  });
  if (!qz.websocket.isActive()) {
    try {
      await qz.websocket.connect();
    } catch {
      throw new Error(
        "No se pudo conectar con el conector de impresión. Abre QZ Tray en este equipo y vuelve a intentarlo.",
      );
    }
  }
  const found = await qz.printers.find(printer);
  if (!(Array.isArray(found) ? found : [found]).includes(printer))
    throw new Error(
      "La impresora configurada no aparece en este equipo. Comprueba su instalación y conexión.",
    );
  return { qz, printer };
}
export class QZTrayAdapter implements PrinterAdapter {
  async print(
    tickets: Row[],
    event: Row,
    input = DEFAULT_PRINT_SETTINGS,
    onProgress?: (progress: PrintProgress) => void,
  ) {
    const settings = parsePrintSettings(input);
    for (const ticket of tickets) {
      if (
        !ticket.credential ||
        (ticket.status !== "valid" &&
          !(ticket.preprinted && ticket.status === "stock")) ||
        !ticket.visible_number ||
        !ticket.security_serial
      )
        throw new Error(
          "Solo se imprimen entradas vigentes con identificadores completos",
        );
      if (ticket.layout) assertTicketLayout(ticket.layout);
    }
    // Prepare the whole order before submitting anything to the printer.
    const labels =
      settings.paper === "receipt80"
        ? null
        : tickets.map((t) =>
            ticketZpl(
              {
                credential: t.credential,
                visible_number: t.visible_number,
                security_serial: t.security_serial,
                type_name: t.type_name,
                status: t.status,
                preprinted: t.preprinted,
                layout: t.layout,
              },
              {
                title: event.title,
                starts_at: event.starts_at,
                venue_name: event.venue_name,
                address: event.address,
              },
              settings,
            ),
          );
    const { qz, printer } = await connectQZPrinter();
    const config = qz.configs.create(printer);
    onProgress?.({ submitted: 0, total: tickets.length });
    for (const [index, t] of tickets.entries()) {
      const qr = t.credential;
      const n = qr.length + 3;
      const text = `PASE CENTRAL\n${event.title}\n${t.type_name}\n${t.visible_number}\nSerial: ${t.security_serial}\n`;
      const raw =
        labels?.[index] ??
        (t.layout
          ? "\x1b@\x1ba\x01\x1dv0\x00" +
            String.fromCharCode(70, 0, 128, 2) +
            t.layout.halves
              .map((h: Row) =>
                h.hex
                  .match(/../g)
                  .map((v: string) => String.fromCharCode(parseInt(v, 16)))
                  .join(""),
              )
              .join("") +
            "\n\n\n\x1dV\x00"
          : "\x1b@\x1ba\x01" +
            text +
            "\n\x1d(k\x04\x001A2\x00" +
            "\x1d(k\x03\x001C\x06" +
            "\x1d(k\x03\x001E0" +
            `\x1d(k${String.fromCharCode(n % 256)}${String.fromCharCode(Math.floor(n / 256))}1P0${qr}` +
            "\x1d(k\x03\x001Q0" +
            "\nUn ingreso por entrada\n\n\n\x1dV\x00");
      const bytes =
        settings.paper === "receipt80" && t.layout
          ? Uint8Array.from(raw, (c: string) => c.charCodeAt(0))
          : new TextEncoder().encode(raw);
      let binary = "";
      for (const b of bytes) binary += String.fromCharCode(b);
      try {
        await qz.print(config, [
          {
            type: "raw",
            format: "command",
            flavor: "base64",
            data: btoa(binary),
          },
        ]);
      } catch {
        throw new QzPrintInterrupted(index);
      }
      onProgress?.({ submitted: index + 1, total: tickets.length });
    }
  }
}
