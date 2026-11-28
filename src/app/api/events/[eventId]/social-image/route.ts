import sharp from "sharp";
import { z } from "zod";
import { database } from "@/lib/db";
import { publicSharedEvent } from "@/lib/event-sharing";
import { readEventImage } from "@/lib/event-images";
import { errorResponse } from "@/lib/http";
import { ticketTextPath } from "@/lib/ticket-font";
export const runtime = "nodejs";
export async function GET(
  _req: Request,
  {
    params,
  }: {
    params: Promise<{ eventId: string }>;
  },
) {
  try {
    const id = z.uuid().parse((await params).eventId);
    const event = await publicSharedEvent(await database(), id, true);
    if (!event) return new Response(null, { status: 404 });
    let input: Buffer;
    if (event.image_path) input = await readEventImage(event.image_path);
    else
      input = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#073b36"/><g fill="white">${ticketTextPath("PASE CENTRAL", 600, 240, 46, true, "middle")}${ticketTextPath(String(event.title).slice(0, 38), 600, 345, 42, true, "middle")}${ticketTextPath("VIVE EL MOMENTO", 600, 420, 24, false, "middle")}</g></svg>`,
      );
    const bytes = await sharp(input)
      .rotate()
      .resize(1200, 630, {
        fit: "contain",
        background: "#073b36",
      })
      .flatten({ background: "#073b36" })
      .jpeg({ quality: 90 })
      .toBuffer();
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
