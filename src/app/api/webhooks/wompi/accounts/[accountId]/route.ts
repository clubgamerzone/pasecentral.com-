import { z } from "zod";
import { receiveWompi } from "@/lib/wompi-webhook";
import { errorResponse } from "@/lib/http";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ accountId: string }> },
) {
  try {
    return await receiveWompi(req, z.uuid().parse((await params).accountId));
  } catch (error) {
    return errorResponse(error);
  }
}
