import { beforeAll, describe, expect, it } from "vitest";
import {
  paperPreset,
  parsePrintSettings,
  DEFAULT_PRINT_SETTINGS,
  upgradeLegacyPrintSettings,
} from "../src/lib/print-settings";
import { ticketZpl } from "../src/lib/ticket-zpl";
import {
  renderTicketLayout,
  type TicketLayout,
} from "../src/lib/ticket-layout";
import sharp from "sharp";
import { ticketCounter } from "../src/lib/ticket-number";
import { createHash } from "node:crypto";
import QRCode from "qrcode";
import { ticketPdf } from "../src/lib/pdf";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import {
  BinaryBitmap,
  HybridBinarizer,
  RGBLuminanceSource,
  QRCodeReader,
} from "@zxing/library";
const ticket = {
  credential: `pc:${"a".repeat(43)}`,
  visible_number: "PC-12345678-000001",
  event_sequence: 1,
  security_serial: "ABC1234567890123",
  type_name: "General",
  phase_name: "Preventa",
  unit_price_cop: 30000,
  status: "valid",
  layout: undefined as TicketLayout | undefined,
};
const event = {
  title: "Concierto de prueba",
  starts_at: "2026-11-19T02:00:00Z",
  venue_name: "Recinto ficticio",
};
beforeAll(async () => {
  ticket.layout = await renderTicketLayout(ticket, event);
});
describe("boleta doble", () => {
  it("rotula cortesía por clasificación sin alterar QR ni el talón inferior", async () => {
    const free = { ...ticket, phase_name: "Cortesía", unit_price_cop: 0 };
    const paid = await renderTicketLayout(free, event);
    const courtesy = await renderTicketLayout(
      { ...free, complimentary: true },
      event,
    );
    expect(courtesy.halves[0].hex).not.toBe(paid.halves[0].hex);
    expect(courtesy.halves[1]).toEqual(paid.halves[1]);
    const pixels = await sharp(
      Buffer.from(courtesy.image.split(",")[1], "base64"),
    )
      .extract({ left: 352 * 4, top: 53 * 4, width: 176 * 4, height: 176 * 4 })
      .grayscale()
      .raw()
      .toBuffer();
    const bitmap = new BinaryBitmap(
      new HybridBinarizer(
        new RGBLuminanceSource(new Uint8ClampedArray(pixels), 704, 704),
      ),
    );
    expect(new QRCodeReader().decode(bitmap).getText()).toBe(ticket.credential);
  });
  it("el QR a la derecha sigue decodificando en digital y térmico aun con datos izquierdos largos", async () => {
    const layout = await renderTicketLayout(
      { ...ticket, type_name: "W".repeat(40), phase_name: "W".repeat(60) },
      { ...event, venue_name: "W".repeat(80), address: "W".repeat(100) },
    );
    const digital = await sharp(
      Buffer.from(layout.image.split(",")[1], "base64"),
    )
      .extract({ left: 352 * 4, top: 53 * 4, width: 176 * 4, height: 176 * 4 })
      .grayscale()
      .raw()
      .toBuffer();
    const thermal = Buffer.alloc(560 * 320, 255),
      bits = Buffer.from(layout.halves[0].hex, "hex");
    for (let y = 0; y < 320; y++)
      for (let x = 0; x < 560; x++)
        if (bits[y * 70 + (x >> 3)] & (128 >> (x % 8)))
          thermal[y * 560 + x] = 0;
    const crop = await sharp(thermal, {
      raw: { width: 560, height: 320, channels: 1 },
    })
      .extract({ left: 352, top: 53, width: 176, height: 176 })
      .resize(528, 528, { kernel: "nearest" })
      .grayscale()
      .raw()
      .toBuffer();
    for (const [pixels, size] of [
      [digital, 704],
      [crop, 528],
    ] as const) {
      const bitmap = new BinaryBitmap(
        new HybridBinarizer(
          new RGBLuminanceSource(new Uint8ClampedArray(pixels), size, size),
        ),
      );
      expect(new QRCodeReader().decode(bitmap).getText()).toBe(
        ticket.credential,
      );
    }
  });
  it("destaca el consecutivo persistido solo en el control sin renumerar por impresión", async () => {
    expect(ticketCounter(5)).toBe("000005");
    expect(ticketCounter(1234567)).toBe("1234567");
    expect(ticketCounter(undefined)).toBeNull();
    const next = await renderTicketLayout(
      { ...ticket, event_sequence: 5 },
      event,
    );
    const a = Buffer.from(ticket.layout!.halves[0].hex, "hex");
    const b = Buffer.from(next.halves[0].hex, "hex");
    expect(a.subarray(0, 35 * 70).equals(b.subarray(0, 35 * 70))).toBe(false);
    expect(a.subarray(35 * 70).equals(b.subarray(35 * 70))).toBe(true);
    expect(next.halves[1]).toEqual(ticket.layout!.halves[1]);
  });
  it("usa 70x40 por defecto, emite dos tramos por persona y reimprime exactamente los mismos píxeles", () => {
    expect(DEFAULT_PRINT_SETTINGS.paper).toBe("ticket70x40");
    expect(DEFAULT_PRINT_SETTINGS.darkness).toBe(26);
    const small = ticketZpl(ticket, event, paperPreset("ticket70x40")),
      large = ticketZpl(ticket, event, paperPreset("ticket70x100"));
    expect(small.match(/\^XA/g)).toHaveLength(2);
    expect(small.match(/\^LL320/g)).toHaveLength(2);
    expect(small).toContain("^LT32");
    expect(small).toContain("~SD26");
    expect(large.match(/\^XA/g)).toHaveLength(1);
    expect(large).toContain("^LL800");
    for (const output of [small, large])
      expect(output).not.toMatch(/\^JU|~JC|\^MMC/);
    for (const half of ticket.layout!.halves) expect(small).toContain(half.hex);
    expect(ticketZpl(ticket, event, paperPreset("ticket70x40"))).toBe(small);
  });
  it("actualiza el anterior ajuste 16 del papel pequeño conservando alineación y otros materiales", () => {
    const legacy = { ...paperPreset("ticket70x40"), darkness: 16, topMm: 3 };
    expect(
      JSON.parse(upgradeLegacyPrintSettings(JSON.stringify(legacy))),
    ).toEqual({ ...legacy, darkness: 26 });
    for (const settings of [
      paperPreset("ticket70x100"),
      { ...legacy, darkness: 21 },
    ])
      expect(
        JSON.parse(upgradeLegacyPrintSettings(JSON.stringify(settings))),
      ).toEqual(settings);
  });
  it("conserva exactamente el raster térmico calibrado y sus márgenes", async () => {
    const png = Buffer.from(ticket.layout!.image.split(",")[1], "base64");
    expect(await sharp(png).metadata()).toMatchObject({
      width: 2240,
      height: 2560,
    });
    const reconstructed = Buffer.alloc(560 * 640, 255);
    ticket.layout!.halves.forEach((half, part) => {
      const bits = Buffer.from(half.hex, "hex");
      for (let y = 0; y < 320; y++)
        for (let x = 0; x < 560; x++)
          if (bits[y * 70 + (x >> 3)] & (128 >> (x % 8)))
            reconstructed[(part * 320 + y) * 560 + x] = 0;
    });
    expect(
      createHash("sha256").update(ticket.layout!.halves[1].hex).digest("hex"),
    ).toBe("347030a468c5b9263530da40ce58fee78914e41556791f5d97283d02f7eeff10");
    for (const part of [0, 1])
      expect(
        reconstructed
          .subarray((part * 320 + 288) * 560, (part + 1) * 320 * 560)
          .every((v) => v === 255),
      ).toBe(true);
  });
  it("renderiza texto digital suavizado y QR a resolución nativa sin cambiar sus módulos", async () => {
    const png = Buffer.from(ticket.layout!.image.split(",")[1], "base64");
    const pixels = await sharp(png).grayscale().raw().toBuffer();
    expect(pixels.some((v) => v > 0 && v < 255)).toBe(true);
    const matrix = QRCode.create(ticket.credential, {
      errorCorrectionLevel: "M",
    }).modules;
    const scale = Math.min(4, Math.floor(176 / (matrix.size + 8)));
    const qrSize = (matrix.size + 8) * scale;
    const left = 352 + (176 - qrSize) / 2;
    const top = 53 + (176 - qrSize) / 2;
    for (let row = -4; row < matrix.size + 4; row++)
      for (let col = -4; col < matrix.size + 4; col++) {
        const x = Math.floor((left + (col + 4.5) * scale) * 4);
        const y = Math.floor((top + (row + 4.5) * scale) * 4);
        const dark =
          row >= 0 &&
          col >= 0 &&
          row < matrix.size &&
          col < matrix.size &&
          matrix.get(row, col);
        expect(pixels[y * 2240 + x]).toBe(dark ? 0 : 255);
      }
  });
  it("el PDF conserva 70x80mm e incorpora la imagen de alta resolución", async () => {
    const pdf = await PDFDocument.load(
      await ticketPdf({ tickets: [ticket], event }),
    );
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo((70 * 72) / 25.4);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo((80 * 72) / 25.4);
    const images = pdf.context
      .enumerateIndirectObjects()
      .map(([, object]) => object)
      .filter(
        (object) =>
          object instanceof PDFRawStream &&
          object.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"),
      ) as PDFRawStream[];
    expect(
      images.some(
        (image) =>
          image.dict.get(PDFName.of("Width"))?.toString() === "2240" &&
          image.dict.get(PDFName.of("Height"))?.toString() === "2560",
      ),
    ).toBe(true);
  });
  it("rechaza preferencias, datos gráficos y entradas no vigentes manipulados", async () => {
    const settings = paperPreset("ticket70x40");
    for (const invalid of [
      { ...settings, paper: "__proto__" },
      { ...settings, topMm: 200 },
      { ...settings, darkness: 30 },
      { ...settings, tracking: "^XZ" },
    ])
      expect(() => parsePrintSettings(invalid)).toThrow();
    expect(() =>
      ticketZpl({ ...ticket, credential: "" }, event, settings),
    ).toThrow();
    expect(() =>
      ticketZpl({ ...ticket, status: "cancelled" }, event, settings),
    ).toThrow();
    expect(() =>
      ticketZpl(
        {
          ...ticket,
          layout: {
            ...ticket.layout!,
            halves: [
              { ...ticket.layout!.halves[0], hex: "^XZ~JA" },
              ticket.layout!.halves[1],
            ],
          },
        },
        event,
        settings,
      ),
    ).toThrow();
    await expect(
      renderTicketLayout({ ...ticket, credential: "x".repeat(200) }, event),
    ).rejects.toThrow("papel más grande");
  });
  it("texto hostil solo cambia los píxeles, nunca crea comandos ZPL", async () => {
    const hostile = { ...ticket, type_name: "VIP ^XZ~JA_" },
      e = { ...event, venue_name: "José ^XA^JUS" };
    hostile.layout = await renderTicketLayout(hostile, e);
    const output = ticketZpl(hostile, e, paperPreset("ticket70x40"));
    expect(output.match(/\^XA/g)).toHaveLength(2);
    expect(output.match(/\^XZ/g)).toHaveLength(2);
    expect(output).not.toContain("~JA");
    expect(output).not.toContain("^JUS");
  });
});
