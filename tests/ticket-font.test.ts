import { expect, it } from "vitest";
import sharp from "sharp";
import { ticketTextPath } from "../src/lib/ticket-font";

it("acota textos anchos al espacio de datos sin invadir el QR", async () => {
  const path = ticketTextPath("W".repeat(100), 10, 32, 22, true, "start", 100);
  const { data, info } = await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="50"><rect width="200" height="50" fill="white"/>${path}</svg>`,
    ),
  )
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let black = 0;
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++)
      if (data[y * info.width + x] < 128) {
        black++;
        expect(x).toBeLessThanOrEqual(111);
      }
  expect(black).toBeGreaterThan(100);
});

it("dibuja letras españolas y números como contornos sin fuentes del sistema", async () => {
  const text = "José · N.º 42 · $ 45.000 · Bogotá · Ñ";
  const regular = ticketTextPath(text, 10, 32, 22);
  const bold = ticketTextPath(text, 10, 32, 22, true);
  expect(regular).toMatch(/^<path d="M/);
  expect(regular).not.toMatch(/<text|font-family|José/);
  expect(bold).not.toBe(regular);
  expect(ticketTextPath("A", 10, 32, 22)).not.toBe(
    ticketTextPath("B", 10, 32, 22),
  );
  const pixels = await sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="550" height="50"><rect width="550" height="50" fill="white"/>${bold}</svg>`,
    ),
  )
    .grayscale()
    .raw()
    .toBuffer();
  expect(pixels.filter((value) => value < 128).length).toBeGreaterThan(500);
  expect(ticketTextPath('<script>&"', 10, 32, 22)).not.toContain("script");
});
