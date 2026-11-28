import type { Metadata } from "next";
import { database } from "@/lib/db";
import { appUrl } from "@/lib/config";
import { publicSharedEvent, sharedEventMetadata } from "@/lib/event-sharing";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ path?: string[] }>;
}): Promise<Metadata> {
  const path = (await params).path;
  if (!path || path.length !== 2 || !["events", "eventos"].includes(path[0]))
    return {};
  const event = await publicSharedEvent(await database(), path[1]);
  return event ? sharedEventMetadata(event, appUrl()) : {};
}

export default function Page() {
  return null;
}
