import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "opentype.js";
import sharp from "sharp";
import {
  BRAND_COLORS,
  BRAND_MARK_PATH,
  BRAND_NAME,
  COMPANY,
} from "../src/lib/brand";

const root = process.cwd();
const directory = join(root, "public/brand");
await mkdir(directory, { recursive: true });
const bytes = await readFile(join(root, "assets/fonts/NotoSans-Bold.ttf"));
const font = parse(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
);
const { forest, lime } = BRAND_COLORS;
function label(
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  tracking = 0,
) {
  let d = "";
  for (const letter of value) {
    d += font.getPath(letter, x, y, size).toPathData(2);
    x += font.getAdvanceWidth(letter, size) + tracking;
  }
  return `<path fill="${color}" d="${d}"/>`;
}
const mark = (x: number, y: number, size: number, color: string) =>
  `<g transform="translate(${x} ${y}) scale(${size / 96})"><path fill="${color}" fill-rule="evenodd" d="${BRAND_MARK_PATH}"/></g>`;
const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${BRAND_NAME}">${body}</svg>\n`;
const icon = svg(
  96,
  96,
  `<rect width="96" height="96" rx="21" fill="${lime}"/>${mark(9, 9, 78, forest)}`,
);
await writeFile(join(root, "src/app/icon.svg"), icon);
await writeFile(
  join(directory, "pase-central-symbol.svg"),
  svg(96, 96, mark(0, 0, 96, forest)),
);
for (const [name, foreground] of [
  ["dark", forest],
  ["light", "#ffffff"],
]) {
  const logo = svg(
    340,
    84,
    mark(9, 14, 56, name === "light" ? lime : forest) +
      label(BRAND_NAME, 77, 48, 34, foreground, -0.9) +
      label("VIVE EL MOMENTO", 79, 68, 7.4, foreground, 2.1),
  );
  await writeFile(join(directory, `pase-central-logo-${name}.svg`), logo);
}
const images = await Promise.all(
  [16, 32, 48].map((size) =>
    sharp(Buffer.from(icon)).resize(size, size).png().toBuffer(),
  ),
);
const header = Buffer.alloc(6 + 16 * images.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = header.length;
for (const [i, image] of images.entries()) {
  const size = [16, 32, 48][i],
    entry = 6 + 16 * i;
  header[entry] = size;
  header[entry + 1] = size;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(image.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += image.length;
}
await writeFile(
  join(root, "src/app/favicon.ico"),
  Buffer.concat([header, ...images]),
);
const apple = svg(
  180,
  180,
  `<rect width="180" height="180" fill="${lime}"/>${mark(24, 24, 132, forest)}`,
);
await sharp(Buffer.from(apple))
  .png()
  .toFile(join(root, "src/app/apple-icon.png"));
const social = svg(
  1200,
  630,
  `<rect width="1200" height="630" fill="${forest}"/>${mark(75, 130, 180, lime)}${label(BRAND_NAME, 285, 260, 78, "#ffffff", -1.8)}${label("VIVE EL MOMENTO", 292, 321, 17, lime, 4)}${label(`Un producto de ${COMPANY.name}`, 85, 475, 24, "#ffffff")}${label("Tiquetes físicos y digitales · Eventos y accesos", 85, 525, 24, lime)}`,
);
await sharp(Buffer.from(social))
  .png()
  .toFile(join(directory, "pase-central-social.png"));
console.log("Marca Pulso exportada: iconos, logos y vista social.");
