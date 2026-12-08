import type { Metadata } from "next";
import { database } from "@/lib/db";
import { appUrl } from "@/lib/config";
import { publicSharedEvent, sharedEventMetadata } from "@/lib/event-sharing";
import { publicSearchRobots } from "@/lib/search-indexing";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ path?: string[] }>;
}): Promise<Metadata> {
  const path = (await params).path;
  if (
    !path?.length ||
    (path.length === 1 && ["events", "eventos"].includes(path[0]))
  )
    return {
      title: "Eventos y venta de tiquetes | Pase Central",
      description:
        "Descubre eventos y compra tus entradas en Pase Central. Venta de tiquetes online y en taquilla, boletas digitales y control de acceso para organizadores en Colombia.",
      alternates: { canonical: new URL("/events", appUrl()).href },
      robots: publicSearchRobots(),
    };
  if (!path || path.length !== 2 || !["events", "eventos"].includes(path[0]))
    return {};
  const event = await publicSharedEvent(await database(), path[1]);
  return event ? sharedEventMetadata(event, appUrl()) : {};
}

export default function Page() {
  return null;
}
