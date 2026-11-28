import { z } from "zod";
import { receiveWompi } from "@/lib/wompi-webhook";
import { errorResponse } from "@/lib/http";
export async function POST(
  req: Request,
  { params }: { params: Promise<{ organizationId: string }> },
) {
  try {
    return await receiveWompi(
      req,
      undefined,
      z.uuid().parse((await params).organizationId),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
