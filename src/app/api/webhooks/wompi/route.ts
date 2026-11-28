import { receiveWompi } from "@/lib/wompi-webhook";
export async function POST(req: Request) {
  return receiveWompi(req);
}
